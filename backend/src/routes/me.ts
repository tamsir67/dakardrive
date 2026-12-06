import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import { pool, tx } from '../db/pool.ts';
import { activeUser, currentUser, SELF_SERVICE_ROLES } from '../lib/auth.ts';
import { AppError, forbidden } from '../lib/errors.ts';
import { toUser } from '../lib/mappers.ts';
import { hashPassword, verifyPassword } from '../lib/password.ts';
import { audit, notify } from '../lib/support.ts';
import { PasswordInput, SENEGAL_CITIES, Text } from '../lib/validation.ts';
import { REFRESH_COOKIE, SESSION_HINT_COOKIE } from './auth.ts';

const ProfilePatch = z.object({
  fullName: Text(120, 2).optional(),
  email: z.email('Adresse e-mail invalide').max(160).nullable().optional(),
  city: z.enum(SENEGAL_CITIES).optional(),
  segment: z.enum(['Résident', 'Diaspora', 'Touriste', 'Entreprise']).optional(),
  preferredLang: z.enum(['fr', 'en', 'wo']).optional(),
  role: z.enum(SELF_SERVICE_ROLES).optional(),
  idDocumentNo: Text(64, 5).optional(),
  driverLicenseNo: Text(64, 5).optional(),
  /** Acceptation de la politique de confidentialité (loi n° 2008-12 sur les données personnelles). */
  acceptPrivacyPolicy: z.literal(true).optional(),
  password: PasswordInput.optional(),
  /** Obligatoire pour changer un mot de passe existant (une session volée ne suffit pas à prendre le compte). */
  currentPassword: z.string().max(200).optional(),
}).strict();

export default async function meRoutes(app: FastifyInstance) {
  app.get('/me', async (req) => {
    const u = await currentUser(req);
    const row = (await pool.query('SELECT * FROM users WHERE id = $1', [u.id])).rows[0];
    return { ...toUser(row, { full: true }), profileComplete: Boolean(row.full_name && row.consent_at), privacyPolicyVersion: config.privacyPolicyVersion };
  });

  app.patch('/me', async (req) => {
    const u = await activeUser(req);
    const p = ProfilePatch.parse(req.body);
    const current = (await pool.query('SELECT * FROM users WHERE id = $1', [u.id])).rows[0];
    if (p.role && !(SELF_SERVICE_ROLES as readonly string[]).includes(current.role)) {
      throw forbidden('Votre profil est attribué par l\'administration et ne peut pas être modifié ici');
    }
    if (!current.consent_at && !p.acceptPrivacyPolicy) {
      throw new AppError('CONSENT_REQUIRED', 'Vous devez accepter la politique de confidentialité pour créer votre compte', 400);
    }

    const sets: string[] = [];
    const values: unknown[] = [];
    const set = (col: string, v: unknown) => { values.push(v); sets.push(`${col} = $${values.length}`); };
    if (p.fullName !== undefined) set('full_name', p.fullName);
    if (p.email !== undefined) set('email', p.email?.toLowerCase() ?? null);
    if (p.city) set('city', p.city);
    if (p.segment) set('segment', p.segment);
    if (p.preferredLang) set('preferred_lang', p.preferredLang);
    if (p.role) set('role', p.role);
    const kycChanged = (p.idDocumentNo !== undefined && p.idDocumentNo !== current.id_document_no)
      || (p.driverLicenseNo !== undefined && p.driverLicenseNo !== current.driver_license_no);
    if (p.idDocumentNo !== undefined) set('id_document_no', p.idDocumentNo);
    if (p.driverLicenseNo !== undefined) set('driver_license_no', p.driverLicenseNo);
    // Toute modification des pièces d'identité relance la vérification KYC, y compris après un refus
    // (correctif : un utilisateur refusé qui renvoyait des pièces corrigées restait bloqué en « refusé »).
    if (kycChanged) set('kyc_status', 'in_review');
    if (p.acceptPrivacyPolicy) { set('consent_version', config.privacyPolicyVersion); sets.push('consent_at = now()'); }
    if (p.password) {
      if (current.password_hash && !(await verifyPassword(p.currentPassword ?? '', current.password_hash))) {
        throw new AppError('INVALID_CURRENT_PASSWORD', 'Mot de passe actuel incorrect', 403);
      }
      set('password_hash', await hashPassword(p.password));
    }
    if (!sets.length) throw new AppError('NOTHING_TO_UPDATE', 'Aucune modification', 400);

    const row = (await pool.query(`UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length + 1} RETURNING *`, [...values, u.id])).rows[0];
    if (kycChanged) {
      await notify(pool, { channel: 'Push', recipient: 'Équipe conformité', category: 'kyc', message: `Pièces d'identité à vérifier : ${row.full_name}` });
    }
    return { ...toUser(row, { full: true }), profileComplete: Boolean(row.full_name && row.consent_at), privacyPolicyVersion: config.privacyPolicyVersion };
  });

  /** Droit d'accès (art. 62 loi 2008-12) : export de toutes les données personnelles du compte. */
  app.get('/me/export', async (req, reply) => {
    const u = await currentUser(req);
    const [user, vehicles, bookings, reviews, disputes] = await Promise.all([
      pool.query('SELECT * FROM users WHERE id = $1', [u.id]),
      pool.query('SELECT id, brand, model, year, plate_number, city, created_at FROM vehicles WHERE owner_id = $1', [u.id]),
      pool.query('SELECT id, reference, vehicle_id, start_date, end_date, total_fcfa, status, created_at FROM bookings WHERE renter_id = $1 OR owner_id = $1', [u.id]),
      pool.query('SELECT id, vehicle_id, rating, comment, created_at FROM reviews WHERE author_id = $1', [u.id]),
      pool.query('SELECT id, booking_id, category, description, status, created_at FROM disputes WHERE opened_by = $1', [u.id]),
    ]);
    reply.header('Content-Disposition', 'attachment; filename="mes-donnees-dakardrive.json"');
    return {
      exportedAt: new Date().toISOString(),
      profile: toUser(user.rows[0], { full: true }),
      vehicles: vehicles.rows,
      bookings: bookings.rows,
      reviews: reviews.rows,
      disputes: disputes.rows,
    };
  });

  /** Droit à l'effacement : anonymisation (les pièces comptables liées aux réservations sont conservées). */
  app.delete('/me', async (req, reply) => {
    const u = await currentUser(req);
    await tx(async (c) => {
      const open = (await c.query(
        "SELECT count(*)::int AS n FROM bookings WHERE (renter_id = $1 OR owner_id = $1) AND status IN ('pending_approval','pending_payment','confirmed','active','checked_out','disputed')",
        [u.id],
      )).rows[0].n;
      if (open > 0) throw new AppError('ACTIVE_BOOKINGS', 'Impossible de supprimer le compte tant qu\'une réservation est en cours', 409);
      await c.query(
        `UPDATE users SET phone_e164 = NULL, email = NULL, password_hash = NULL, full_name = 'Compte supprimé',
           id_document_no = NULL, driver_license_no = NULL, deleted_at = now(), updated_at = now() WHERE id = $1`,
        [u.id],
      );
      await c.query('UPDATE vehicles SET deleted_at = now() WHERE owner_id = $1 AND deleted_at IS NULL', [u.id]);
      await c.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1', [u.id]);
      await audit(c, req, u.id, 'account.deleted', 'user', u.id);
    });
    reply.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    reply.clearCookie(SESSION_HINT_COOKIE, { path: '/' });
    return reply.status(204).send();
  });
}
