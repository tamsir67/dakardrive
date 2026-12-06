import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { pool, tx } from '../db/pool.ts';
import { BOOKING_STATUSES } from '../domain/bookingStatus.ts';
import { loadSettings, saveSettings } from '../domain/settings.ts';
import { activeUser, requireRole, ROLES } from '../lib/auth.ts';
import { BOOKING_SELECT, runScheduledJobs, settleDeposit } from '../lib/bookingService.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { toBooking, toDispute, toUser, toVehicle } from '../lib/mappers.ts';
import { audit, notify } from '../lib/support.ts';
import { IdParams, Paging, Text } from '../lib/validation.ts';
import { VEHICLE_SELECT } from './catalog.ts';

async function admin(req: FastifyRequest) {
  const u = await activeUser(req);
  requireRole(u, 'admin');
  return u;
}

const SettingsPatch = z.object({
  commissionRatePct: z.number().min(15, 'Commission minimale : 15 %').max(20, 'Commission maximale : 20 %'),
  insuranceDailyFcfa: z.number().int().min(0).max(200_000),
  driverDailyFcfa: z.number().int().min(0).max(200_000),
  deliveryAibdFcfa: z.number().int().min(0).max(200_000),
  deliveryDakarFcfa: z.number().int().min(0).max(200_000),
  deliverySalyFcfa: z.number().int().min(0).max(200_000),
  advancePct: z.number().int().min(10).max(100),
  balanceDueHoursBeforeStart: z.number().int().min(0).max(240),
  cashPaymentCapFcfa: z.number().int().min(0).max(5_000_000),
  depositHoldHoursAfterCheckout: z.number().int().min(0).max(720),
  disputeWindowHours: z.number().int().min(1).max(720),
  borderAlertRadiusKm: z.number().int().min(1).max(200),
  overspeedKmh: z.number().int().min(50).max(200),
  maxRentalDays: z.number().int().min(1).max(365),
  requireKycForBooking: z.boolean(),
}).partial().strict();

const DISPUTE_SELECT = `
  SELECT d.*, b.reference AS booking_reference, b.deposit_fcfa, v.brand || ' ' || v.model AS vehicle_title, u.full_name AS opened_by_name
  FROM disputes d JOIN bookings b ON b.id = d.booking_id JOIN vehicles v ON v.id = b.vehicle_id JOIN users u ON u.id = d.opened_by`;

export default async function adminRoutes(app: FastifyInstance) {
  app.get('/admin/dashboard', async (req) => {
    await admin(req);
    const [kpi, fleet, users] = await Promise.all([
      pool.query(`SELECT
          coalesce(sum(total_fcfa) FILTER (WHERE status IN ('confirmed','active','checked_out','completed','disputed')), 0)::bigint AS gmv_fcfa,
          coalesce(sum(commission_fcfa) FILTER (WHERE status IN ('confirmed','active','checked_out','completed','disputed')), 0)::bigint AS commission_fcfa,
          coalesce(sum(deposit_fcfa) FILTER (WHERE deposit_status = 'held'), 0)::bigint AS deposits_held_fcfa,
          count(*) FILTER (WHERE status = 'active')::int AS active_rentals,
          count(*) FILTER (WHERE status = 'pending_approval')::int AS pending_requests,
          count(*) FILTER (WHERE status = 'disputed')::int AS open_disputes,
          count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled
        FROM bookings`),
      pool.query(`SELECT count(*)::int AS total,
          count(*) FILTER (WHERE inspection_status = 'pending')::int AS pending_inspection,
          count(*) FILTER (WHERE inspection_status = 'suspended')::int AS suspended,
          count(*) FILTER (WHERE immobilized)::int AS immobilized
        FROM vehicles WHERE deleted_at IS NULL`),
      pool.query(`SELECT count(*)::int AS total,
          count(*) FILTER (WHERE kyc_status IN ('pending','in_review'))::int AS kyc_to_review,
          count(*) FILTER (WHERE is_blacklisted)::int AS blacklisted
        FROM users WHERE deleted_at IS NULL`),
    ]);
    const k = kpi.rows[0];
    const alerts = (await pool.query('SELECT count(*)::int AS n FROM gps_alerts WHERE NOT resolved')).rows[0].n;
    return {
      gmvFcfa: Number(k.gmv_fcfa), commissionFcfa: Number(k.commission_fcfa), depositsHeldFcfa: Number(k.deposits_held_fcfa),
      activeRentals: k.active_rentals, pendingRequests: k.pending_requests, openDisputes: k.open_disputes, cancelledBookings: k.cancelled,
      fleet: fleet.rows[0], users: { total: users.rows[0].total, kycToReview: users.rows[0].kyc_to_review, blacklisted: users.rows[0].blacklisted },
      openGpsAlerts: alerts,
    };
  });

  app.get('/admin/users', async (req) => {
    await admin(req);
    const f = Paging.extend({
      q: Text(80).optional(),
      kycStatus: z.enum(['pending', 'in_review', 'verified', 'rejected']).optional(),
      role: z.enum(ROLES).optional(),
    }).parse(req.query);
    const where = ['deleted_at IS NULL'];
    const values: unknown[] = [];
    if (f.q) { values.push(`%${f.q.replace(/[%_\\]/g, '\\$&')}%`); where.push(`(full_name ILIKE $${values.length} OR phone_e164 ILIKE $${values.length} OR email ILIKE $${values.length})`); }
    if (f.kycStatus) { values.push(f.kycStatus); where.push(`kyc_status = $${values.length}`); }
    if (f.role) { values.push(f.role); where.push(`role = $${values.length}`); }
    values.push(f.limit, f.offset);
    const rows = (await pool.query(
      `SELECT * FROM users WHERE ${where.join(' AND ')} ORDER BY (kyc_status = 'in_review') DESC, created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    )).rows;
    return { items: rows.map((r) => toUser(r, { full: true })) };
  });

  app.patch('/admin/users/:id', async (req) => {
    const me = await admin(req);
    const { id } = IdParams.parse(req.params);
    const body = z.object({
      kycStatus: z.enum(['pending', 'in_review', 'verified', 'rejected']).optional(),
      isBlacklisted: z.boolean().optional(),
      role: z.enum(ROLES).optional(),
      note: Text(300).optional(),
    }).strict().parse(req.body);
    if (id === me.id && (body.role || body.isBlacklisted)) throw new AppError('SELF_CHANGE', 'Vous ne pouvez pas modifier votre propre rôle ou vous suspendre', 400);
    const row = await tx(async (c) => {
      const before = (await c.query('SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id])).rows[0];
      if (!before) throw notFound('Utilisateur');
      const r = (await c.query(
        `UPDATE users SET kyc_status = coalesce($1, kyc_status), is_blacklisted = coalesce($2, is_blacklisted), role = coalesce($3, role), updated_at = now()
         WHERE id = $4 RETURNING *`,
        [body.kycStatus ?? null, body.isBlacklisted ?? null, body.role ?? null, id],
      )).rows[0];
      // Une suspension révoque immédiatement toutes les sessions.
      if (body.isBlacklisted) await c.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
      await audit(c, req, me.id, 'user.updated', 'user', id, { before: { kyc: before.kyc_status, blacklisted: before.is_blacklisted, role: before.role }, after: body });
      if (body.kycStatus && body.kycStatus !== before.kyc_status && r.phone_e164) {
        await notify(c, { userId: id, channel: 'SMS', recipient: r.phone_e164, category: 'kyc',
          message: body.kycStatus === 'verified'
            ? 'DakarDrive : votre identité est vérifiée. Vous pouvez réserver ou publier un véhicule.'
            : body.kycStatus === 'rejected'
              ? 'DakarDrive : vos documents n\'ont pas pu être validés. Consultez votre espace pour les renvoyer.'
              : 'DakarDrive : vos documents sont en cours de vérification.' });
      }
      return r;
    });
    return toUser(row, { full: true });
  });

  app.get('/admin/vehicles', async (req) => {
    await admin(req);
    const rows = (await pool.query(`${VEHICLE_SELECT} WHERE v.deleted_at IS NULL ORDER BY (v.inspection_status = 'pending') DESC, v.created_at DESC LIMIT 500`)).rows;
    return { items: rows.map((r) => toVehicle(r, { includePrivate: true })) };
  });

  app.patch('/admin/vehicles/:id/status', async (req) => {
    const me = await admin(req);
    const { id } = IdParams.parse(req.params);
    const { inspectionStatus } = z.object({ inspectionStatus: z.enum(['pending', 'approved', 'conditional', 'suspended']) }).parse(req.body);
    const r = await pool.query('UPDATE vehicles SET inspection_status = $1, updated_at = now() WHERE id = $2 AND deleted_at IS NULL', [inspectionStatus, id]);
    if (!r.rowCount) throw notFound('Véhicule');
    await audit(pool, req, me.id, 'vehicle.status', 'vehicle', id, { inspectionStatus });
    return toVehicle((await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1`, [id])).rows[0], { includePrivate: true });
  });

  /** Retrait d'une annonce (suppression logique : l'historique des réservations est conservé). */
  app.delete('/admin/vehicles/:id', async (req, reply) => {
    const me = await admin(req);
    const { id } = IdParams.parse(req.params);
    const active = (await pool.query(
      "SELECT count(*)::int AS n FROM bookings WHERE vehicle_id = $1 AND status IN ('pending_approval','pending_payment','confirmed','active','checked_out','disputed')",
      [id],
    )).rows[0].n;
    if (active) throw new AppError('VEHICLE_HAS_BOOKINGS', 'Ce véhicule a des réservations en cours : suspendez-le plutôt que de le supprimer', 409);
    const r = await pool.query('UPDATE vehicles SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (!r.rowCount) throw notFound('Véhicule');
    await audit(pool, req, me.id, 'vehicle.deleted', 'vehicle', id);
    return reply.status(204).send();
  });

  app.get('/admin/bookings', async (req) => {
    const me = await admin(req);
    const f = Paging.extend({ status: z.enum(BOOKING_STATUSES).optional() }).parse(req.query);
    const values: unknown[] = [];
    let where = '';
    if (f.status) { values.push(f.status); where = 'WHERE b.status = $1'; }
    values.push(f.limit, f.offset);
    const rows = (await pool.query(`${BOOKING_SELECT} ${where} ORDER BY b.created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values)).rows;
    return { items: rows.map((r) => toBooking(r, { id: me.id, isAdmin: true })) };
  });

  app.post('/admin/bookings/:id/deposit', async (req) => {
    const me = await admin(req);
    const { id } = IdParams.parse(req.params);
    const body = z.object({ action: z.enum(['release', 'deduct', 'forfeit']), amountFcfa: z.number().int().min(1).optional(), note: Text(600).optional() }).strict().parse(req.body);
    const out = await tx(async (c) => {
      const open = (await c.query("SELECT 1 FROM disputes WHERE booking_id = $1 AND status IN ('open','mechanic_review')", [id])).rowCount;
      if (open) throw new AppError('DISPUTE_OPEN', 'Un litige est en cours : tranchez-le depuis l\'onglet Litiges', 409);
      return settleDeposit(c, req, me.id, id, body);
    });
    const row = (await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [id])).rows[0];
    return { booking: toBooking(row, { id: me.id, isAdmin: true }), ...out };
  });

  app.get('/admin/disputes', async (req) => {
    await admin(req);
    const rows = (await pool.query(`${DISPUTE_SELECT} ORDER BY d.status IN ('open','mechanic_review') DESC, d.created_at DESC LIMIT 200`)).rows;
    return { items: rows.map(toDispute) };
  });

  /** Arbitrage : la décision fixe la retenue sur caution et clôt la réservation. */
  app.patch('/admin/disputes/:id', async (req) => {
    const me = await admin(req);
    const { id } = IdParams.parse(req.params);
    const body = z.object({
      status: z.enum(['mechanic_review', 'resolved_deducted', 'resolved_refunded', 'closed']),
      approvedDeductionFcfa: z.number().int().min(0).default(0),
      note: Text(1000, 5),
    }).strict().parse(req.body);
    await tx(async (c) => {
      const d = (await c.query('SELECT * FROM disputes WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!d) throw notFound('Litige');
      if (!['open', 'mechanic_review'].includes(d.status)) throw new AppError('DISPUTE_CLOSED', 'Ce litige est déjà tranché', 409);
      const resolving = body.status !== 'mechanic_review';
      if (body.status === 'resolved_deducted' && body.approvedDeductionFcfa <= 0) throw new AppError('INVALID_AMOUNT', 'Indiquez le montant retenu', 400);
      await c.query(
        `UPDATE disputes SET status = $1, approved_deduction_fcfa = $2, admin_decision_note = $3, resolved_at = CASE WHEN $4 THEN now() ELSE NULL END, updated_at = now()
         WHERE id = $5`,
        [body.status, body.status === 'resolved_deducted' ? body.approvedDeductionFcfa : 0, body.note, resolving, id],
      );
      if (resolving) {
        const b = (await c.query('SELECT status FROM bookings WHERE id = $1', [d.booking_id])).rows[0];
        if (b.status === 'disputed') {
          await settleDeposit(c, req, me.id, d.booking_id, body.status === 'resolved_deducted'
            ? { action: 'deduct', amountFcfa: body.approvedDeductionFcfa, note: body.note }
            : { action: 'release', note: body.note });
        }
      }
      await audit(c, req, me.id, 'dispute.decision', 'dispute', id, body);
    });
    return toDispute((await pool.query(`${DISPUTE_SELECT} WHERE d.id = $1`, [id])).rows[0]);
  });

  app.get('/admin/settings', async (req) => {
    await admin(req);
    return loadSettings(pool);
  });

  app.patch('/admin/settings', async (req) => {
    const me = await admin(req);
    const patch = SettingsPatch.parse(req.body);
    const before = await loadSettings(pool);
    const after = await saveSettings(pool, patch);
    await audit(pool, req, me.id, 'settings.updated', 'platform_settings', '1', { before, patch });
    return after;
  });

  app.get('/admin/notifications', async (req) => {
    await admin(req);
    const rows = (await pool.query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100')).rows;
    return {
      items: rows.map((n) => ({
        id: String(n.id), channel: n.channel, recipient: n.recipient, category: n.category, message: n.message, status: n.status, createdAt: n.created_at,
      })),
    };
  });

  app.get('/admin/audit-logs', async (req) => {
    await admin(req);
    const rows = (await pool.query(
      'SELECT a.*, u.full_name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 200',
    )).rows;
    return {
      items: rows.map((a) => ({
        id: String(a.id), actorName: a.actor_name ?? 'Système', action: a.action, entityType: a.entity_type, entityId: a.entity_id, details: a.details, createdAt: a.created_at,
      })),
    };
  });

  /** Tâches planifiées (aussi lancées toutes les 15 minutes par le serveur) : expirations et libération des cautions. */
  app.post('/admin/jobs/release-deposits', async (req) => {
    await admin(req);
    return runScheduledJobs(req);
  });
}
