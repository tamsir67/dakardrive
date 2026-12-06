import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { assertTrustedOrigin } from '../app.ts';
import { config } from '../config.ts';
import type { PoolClient } from 'pg';
import { pool, tx } from '../db/pool.ts';
import { activeUser, SELF_SERVICE_ROLES } from '../lib/auth.ts';
import { AppError, conflict, notFound } from '../lib/errors.ts';
import { signJwt } from '../lib/jwt.ts';
import { hashPassword, verifyPassword } from '../lib/password.ts';
import { normalizePhone } from '../lib/phone.ts';
import { notify } from '../lib/support.ts';
import { PasswordInput, PhoneInput, SENEGAL_CITIES, Text } from '../lib/validation.ts';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const REFRESH_COOKIE = 'dd_refresh';
/** Indicateur sans valeur secrète, lisible par le site : évite une tentative de renouvellement inutile (et une erreur 401) pour les visiteurs non connectés. */
export const SESSION_HINT_COOKIE = 'dd_session';
const COOKIE_PATH = '/api/v1/auth';

/** Limites strictes sur les routes d'authentification (anti force brute et anti « SMS pumping »). */
const strict = { config: { rateLimit: { max: config.isTest ? 1000 : 10, timeWindow: '15 minutes' } } };

async function openSession(userId: string, req: FastifyRequest, reply: FastifyReply) {
  const user = (await pool.query('SELECT role FROM users WHERE id = $1', [userId])).rows[0];
  const refresh = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (user_id, refresh_token_hash, user_agent, ip, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(days => $5))`,
    [userId, sha256(refresh), String(req.headers['user-agent'] ?? '').slice(0, 300), req.ip, config.refreshTokenTtlDays],
  );
  await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
  // Jeton de renouvellement : cookie httpOnly, jamais accessible au JavaScript du navigateur.
  reply.setCookie(REFRESH_COOKIE, refresh, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'strict',
    path: COOKIE_PATH,
    maxAge: config.refreshTokenTtlDays * 86400,
  });
  reply.setCookie(SESSION_HINT_COOKIE, '1', { httpOnly: false, secure: config.isProd, sameSite: 'strict', path: '/', maxAge: config.refreshTokenTtlDays * 86400 });
  return { accessToken: signJwt({ sub: userId, role: user.role }, config.jwtSecret, config.accessTokenTtlSec), expiresIn: config.accessTokenTtlSec };
}

const OtpPurpose = z.enum(['login', 'register', 'reset']);
type OtpPurpose = z.infer<typeof OtpPurpose>;
const OtpCode = z.string().regex(/^\d{6}$/, 'Code à 6 chiffres');

const OTP_MESSAGE: Record<OtpPurpose, (code: string) => string> = {
  login: (code) => `DakarDrive : votre code de connexion est ${code}. Il expire dans 5 minutes. Ne le communiquez à personne.`,
  register: (code) => `DakarDrive : votre code de création de compte est ${code}. Il expire dans 5 minutes. Ne le communiquez à personne.`,
  reset: (code) => `DakarDrive : votre code pour choisir un nouveau mot de passe est ${code}. Il expire dans 5 minutes. Si vous n'avez rien demandé, ignorez ce message.`,
};

/** Verrouillage du compte après MAX_FAILED_LOGINS mots de passe erronés consécutifs. */
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
/** Empreinte factice : même coût de calcul que le compte existe ou non (pas d'énumération par le temps de réponse). */
const DUMMY_HASH = 'scrypt$131072$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/**
 * Vérifie et consomme le dernier code SMS valide pour ce numéro et cet usage.
 * Renvoie l'erreur au lieu de la lever : le compteur de tentatives doit être enregistré (COMMIT) même en cas d'échec.
 */
async function consumeOtp(c: PoolClient, phone: string, code: string, purpose: OtpPurpose): Promise<AppError | null> {
  const otp = (await c.query(
    `SELECT id, code_hash, attempts FROM otp_codes
     WHERE target = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
    [phone, purpose],
  )).rows[0];
  if (!otp) return new AppError('OTP_EXPIRED', 'Code expiré. Demandez un nouveau code.', 401);
  if (otp.attempts >= 5) return new AppError('OTP_LOCKED', 'Trop de tentatives. Demandez un nouveau code.', 429);
  if (otp.code_hash !== sha256(`${phone}:${code}`)) {
    await c.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [otp.id]);
    return new AppError('OTP_INVALID', 'Code incorrect', 401);
  }
  await c.query('UPDATE otp_codes SET consumed_at = now() WHERE id = $1', [otp.id]);
  return null;
}

const RegisterBody = z.object({
  fullName: Text(120, 2),
  phone: PhoneInput,
  code: OtpCode,
  email: z.email('Adresse e-mail invalide').max(160).optional(),
  password: PasswordInput,
  /** Seuls les profils grand public peuvent être choisis ; administrateur, mécanicien et livreur sont attribués par DakarDrive. */
  role: z.enum(SELF_SERVICE_ROLES, { message: 'Profil non disponible à l\'inscription' }).default('renter'),
  city: z.enum(SENEGAL_CITIES).default('Dakar'),
  segment: z.enum(['Résident', 'Diaspora', 'Touriste', 'Entreprise']).default('Résident'),
  acceptPrivacyPolicy: z.literal(true, { message: 'Vous devez accepter la politique de confidentialité pour créer votre compte' }),
}).strict();

export default async function authRoutes(app: FastifyInstance) {
  app.post('/auth/otp/request', strict, async (req, reply) => {
    const { phone, purpose } = z.object({ phone: PhoneInput, purpose: OtpPurpose.default('login') }).parse(req.body);
    const recent = await pool.query(
      "SELECT count(*)::int AS n FROM otp_codes WHERE target = $1 AND created_at > now() - interval '15 minutes'",
      [phone],
    );
    if (recent.rows[0].n >= 3) throw new AppError('OTP_RATE_LIMIT', 'Trop de demandes de code. Réessayez dans 15 minutes.', 429);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await pool.query(
      "INSERT INTO otp_codes (target, code_hash, expires_at, ip, purpose) VALUES ($1, $2, now() + interval '5 minutes', $3, $4)",
      [phone, sha256(`${phone}:${code}`), req.ip, purpose],
    );
    await notify(pool, { channel: 'SMS', recipient: phone, category: 'auth', message: OTP_MESSAGE[purpose](code) });
    return reply.status(202).send({ expiresIn: 300, ...(config.otpDevMode ? { devCode: code } : {}) });
  });

  app.post('/auth/otp/verify', strict, async (req, reply) => {
    const { phone, code } = z.object({ phone: PhoneInput, code: OtpCode }).parse(req.body);
    const result = await tx(async (c) => {
      const error = await consumeOtp(c, phone, code, 'login');
      if (error) return { error };
      const existing = (await c.query('SELECT id, deleted_at FROM users WHERE phone_e164 = $1', [phone])).rows[0];
      if (existing) {
        await c.query('UPDATE users SET phone_verified_at = coalesce(phone_verified_at, now()), failed_login_count = 0, locked_until = NULL WHERE id = $1', [existing.id]);
        return { userId: existing.id as string, isNew: false };
      }
      const created = (await c.query('INSERT INTO users (phone_e164, phone_verified_at) VALUES ($1, now()) RETURNING id', [phone])).rows[0];
      return { userId: created.id as string, isNew: true };
    });
    // Le compteur de tentatives doit être enregistré même en cas d'échec : l'erreur est levée après COMMIT.
    if ('error' in result) throw result.error;
    const tokens = await openSession(result.userId, req, reply);
    return { ...tokens, isNewUser: result.isNew };
  });

  /**
   * Inscription libre : le numéro est confirmé par un code SMS (usage « register »), le mot de passe est choisi tout de suite.
   * Le profil administrateur (et mécanicien, livreur) ne peut pas être choisi ici.
   */
  app.post('/auth/register', strict, async (req, reply) => {
    const b = RegisterBody.parse(req.body);
    const passwordHash = await hashPassword(b.password);
    const email = b.email?.toLowerCase() ?? null;
    const result = await tx(async (c) => {
      const error = await consumeOtp(c, b.phone, b.code, 'register');
      if (error) return { error };
      if ((await c.query('SELECT 1 FROM users WHERE phone_e164 = $1', [b.phone])).rowCount) {
        return { error: conflict('PHONE_TAKEN', 'Un compte existe déjà avec ce numéro. Connectez-vous ou utilisez « Mot de passe oublié ».') };
      }
      if (email && (await c.query('SELECT 1 FROM users WHERE lower(email) = $1', [email])).rowCount) {
        return { error: conflict('EMAIL_TAKEN', 'Cette adresse e-mail est déjà utilisée par un autre compte.') };
      }
      const created = (await c.query(
        `INSERT INTO users (phone_e164, phone_verified_at, email, password_hash, full_name, role, city, segment, consent_version, consent_at)
         VALUES ($1, now(), $2, $3, $4, $5, $6, $7, $8, now()) RETURNING id`,
        [b.phone, email, passwordHash, b.fullName, b.role, b.city, b.segment, config.privacyPolicyVersion],
      )).rows[0];
      return { userId: created.id as string };
    });
    if ('error' in result) throw result.error;
    const tokens = await openSession(result.userId, req, reply);
    return reply.status(201).send({ ...tokens, isNewUser: true });
  });

  /**
   * Connexion par identifiant + mot de passe, pour tous les profils (locataire, propriétaire, agence, mécanicien, administrateur…).
   * L'identifiant est le numéro de téléphone (77 123 45 67, +221…) ou l'adresse e-mail. `email` reste accepté (anciens clients).
   */
  app.post('/auth/login', strict, async (req, reply) => {
    const body = z.object({
      identifier: z.string().trim().min(3).max(160).optional(),
      email: z.string().trim().max(160).optional(),
      password: z.string().min(1).max(200),
    }).strict().parse(req.body);
    const identifier = body.identifier ?? body.email;
    if (!identifier) throw new AppError('VALIDATION', 'Saisissez votre numéro de téléphone ou votre e-mail', 400);
    const phone = identifier.includes('@') ? null : normalizePhone(identifier);
    const u = identifier.includes('@')
      ? (await pool.query('SELECT id, password_hash, locked_until FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL', [identifier])).rows[0]
      : phone ? (await pool.query('SELECT id, password_hash, locked_until FROM users WHERE phone_e164 = $1 AND deleted_at IS NULL', [phone])).rows[0] : undefined;
    if (u?.locked_until && new Date(u.locked_until) > new Date()) {
      throw new AppError('ACCOUNT_LOCKED', `Trop de tentatives. Réessayez dans ${LOCK_MINUTES} minutes ou connectez-vous par code SMS.`, 429);
    }
    // Même message et même coût de calcul que le compte existe ou non (pas d'énumération de comptes).
    const ok = await verifyPassword(body.password, u?.password_hash ?? DUMMY_HASH);
    if (!u || !u.password_hash || !ok) {
      if (u) {
        await pool.query(
          `UPDATE users SET
             locked_until = CASE WHEN failed_login_count + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END,
             failed_login_count = CASE WHEN failed_login_count + 1 >= $2 THEN 0 ELSE failed_login_count + 1 END
           WHERE id = $1`,
          [u.id, MAX_FAILED_LOGINS, LOCK_MINUTES],
        );
      }
      throw new AppError('INVALID_CREDENTIALS', 'Identifiant ou mot de passe incorrect', 401);
    }
    await pool.query('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1', [u.id]);
    return { ...(await openSession(u.id, req, reply)), isNewUser: false };
  });

  /** Mot de passe oublié : code SMS (usage « reset ») + nouveau mot de passe. Toutes les autres sessions sont fermées. */
  app.post('/auth/password/reset', strict, async (req, reply) => {
    const b = z.object({ phone: PhoneInput, code: OtpCode, password: PasswordInput }).strict().parse(req.body);
    const passwordHash = await hashPassword(b.password);
    const result = await tx(async (c) => {
      const error = await consumeOtp(c, b.phone, b.code, 'reset');
      if (error) return { error };
      const u = (await c.query('SELECT id FROM users WHERE phone_e164 = $1 AND deleted_at IS NULL', [b.phone])).rows[0];
      if (!u) return { error: notFound('Compte') };
      await c.query(
        'UPDATE users SET password_hash = $1, failed_login_count = 0, locked_until = NULL, phone_verified_at = coalesce(phone_verified_at, now()), updated_at = now() WHERE id = $2',
        [passwordHash, u.id],
      );
      await c.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
      return { userId: u.id as string };
    });
    if ('error' in result) throw result.error;
    return { ...(await openSession(result.userId, req, reply)), isNewUser: false };
  });

  app.post('/auth/refresh', async (req, reply) => {
    assertTrustedOrigin(req.headers.origin);
    const token = req.cookies[REFRESH_COOKIE];
    if (!token) {
      reply.clearCookie(SESSION_HINT_COOKIE, { path: '/' });
      throw new AppError('UNAUTHENTICATED', 'Session expirée', 401);
    }
    const s = (await pool.query(
      `SELECT s.id, s.user_id FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.refresh_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.deleted_at IS NULL`,
      [sha256(token)],
    )).rows[0];
    if (!s) {
      reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
      reply.clearCookie(SESSION_HINT_COOKIE, { path: '/' });
      throw new AppError('UNAUTHENTICATED', 'Session expirée', 401);
    }
    // Rotation : l'ancien jeton est révoqué à chaque renouvellement.
    await pool.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [s.id]);
    return openSession(s.user_id, req, reply);
  });

  app.post('/auth/logout', async (req, reply) => {
    assertTrustedOrigin(req.headers.origin);
    const token = req.cookies[REFRESH_COOKIE];
    if (token) await pool.query('UPDATE sessions SET revoked_at = now() WHERE refresh_token_hash = $1', [sha256(token)]);
    reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    reply.clearCookie(SESSION_HINT_COOKIE, { path: '/' });
    return reply.status(204).send();
  });

  /** Déconnexion de tous les appareils (téléphone perdu, compte compromis). */
  app.post('/auth/logout-all', async (req, reply) => {
    const u = await activeUser(req);
    await pool.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
    reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    reply.clearCookie(SESSION_HINT_COOKIE, { path: '/' });
    return reply.status(204).send();
  });
}
