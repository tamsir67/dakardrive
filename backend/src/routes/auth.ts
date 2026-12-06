import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { assertTrustedOrigin } from '../app.ts';
import { config } from '../config.ts';
import { pool, tx } from '../db/pool.ts';
import { activeUser } from '../lib/auth.ts';
import { AppError } from '../lib/errors.ts';
import { signJwt } from '../lib/jwt.ts';
import { verifyPassword } from '../lib/password.ts';
import { notify } from '../lib/support.ts';
import { PhoneInput } from '../lib/validation.ts';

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

export default async function authRoutes(app: FastifyInstance) {
  app.post('/auth/otp/request', strict, async (req, reply) => {
    const { phone } = z.object({ phone: PhoneInput }).parse(req.body);
    const recent = await pool.query(
      "SELECT count(*)::int AS n FROM otp_codes WHERE target = $1 AND created_at > now() - interval '15 minutes'",
      [phone],
    );
    if (recent.rows[0].n >= 3) throw new AppError('OTP_RATE_LIMIT', 'Trop de demandes de code. Réessayez dans 15 minutes.', 429);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await pool.query(
      "INSERT INTO otp_codes (target, code_hash, expires_at, ip) VALUES ($1, $2, now() + interval '5 minutes', $3)",
      [phone, sha256(`${phone}:${code}`), req.ip],
    );
    await notify(pool, { channel: 'SMS', recipient: phone, category: 'auth', message: `DakarDrive : votre code de connexion est ${code}. Il expire dans 5 minutes. Ne le communiquez à personne.` });
    return reply.status(202).send({ expiresIn: 300, ...(config.otpDevMode ? { devCode: code } : {}) });
  });

  app.post('/auth/otp/verify', strict, async (req, reply) => {
    const { phone, code } = z.object({ phone: PhoneInput, code: z.string().regex(/^\d{6}$/, 'Code à 6 chiffres') }).parse(req.body);
    const result = await tx(async (c) => {
      const otp = (await c.query(
        `SELECT id, code_hash, attempts FROM otp_codes
         WHERE target = $1 AND consumed_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [phone],
      )).rows[0];
      if (!otp) return { error: new AppError('OTP_EXPIRED', 'Code expiré. Demandez un nouveau code.', 401) };
      if (otp.attempts >= 5) return { error: new AppError('OTP_LOCKED', 'Trop de tentatives. Demandez un nouveau code.', 429) };
      if (otp.code_hash !== sha256(`${phone}:${code}`)) {
        await c.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [otp.id]);
        return { error: new AppError('OTP_INVALID', 'Code incorrect', 401) };
      }
      await c.query('UPDATE otp_codes SET consumed_at = now() WHERE id = $1', [otp.id]);
      const existing = (await c.query('SELECT id, deleted_at FROM users WHERE phone_e164 = $1', [phone])).rows[0];
      if (existing) {
        await c.query('UPDATE users SET phone_verified_at = coalesce(phone_verified_at, now()) WHERE id = $1', [existing.id]);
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

  app.post('/auth/login', strict, async (req, reply) => {
    const { email, password } = z.object({ email: z.email().max(160), password: z.string().min(1).max(200) }).parse(req.body);
    const u = (await pool.query('SELECT id, password_hash FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL', [email])).rows[0];
    // Même message et même coût de calcul que le compte existe ou non (pas d'énumération de comptes).
    const ok = await verifyPassword(password, u?.password_hash ?? 'scrypt$131072$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    if (!u || !ok) throw new AppError('INVALID_CREDENTIALS', 'E-mail ou mot de passe incorrect', 401);
    return { ...(await openSession(u.id, req, reply)), isNewUser: false };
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
