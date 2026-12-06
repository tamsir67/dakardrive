import type pg from 'pg';
import type { Db } from '../db/pool.ts';
import { pool, tx } from '../db/pool.ts';
import { nextStatus, type BookingStatus } from '../domain/bookingStatus.ts';
import { loadSettings } from '../domain/settings.ts';
import type { CurrentUser } from './auth.ts';
import { AppError, forbidden, notFound } from './errors.ts';
import { audit, notify, type RequestMeta } from './support.ts';

export const BOOKING_SELECT = `
  SELECT b.*, v.brand || ' ' || v.model AS vehicle_title, v.image_url AS vehicle_image_url, v.plate_number,
         r.full_name AS renter_name, r.phone_e164 AS renter_phone, o.full_name AS owner_name, o.phone_e164 AS owner_phone,
         EXISTS (SELECT 1 FROM reviews rv WHERE rv.booking_id = b.id) AS has_review
  FROM bookings b
  JOIN vehicles v ON v.id = b.vehicle_id
  JOIN users r ON r.id = b.renter_id
  JOIN users o ON o.id = b.owner_id`;

export interface BookingRow {
  id: string; reference: string; vehicle_id: string; renter_id: string; owner_id: string; status: BookingStatus;
  start_date: string; end_date: string; days: number; total_fcfa: number; due_now_fcfa: number; paid_fcfa: number;
  deposit_fcfa: number; deposit_status: string; payment_method: string; payment_plan: string; check_out_at: Date | null;
  renter_phone: string | null; owner_phone: string | null; vehicle_title: string; with_driver: boolean;
}

/** Charge une réservation (verrou FOR UPDATE si transaction) et vérifie que l'utilisateur y participe. */
export async function loadBooking(db: Db, id: string, viewer: CurrentUser, opts: { forUpdate?: boolean } = {}): Promise<BookingRow> {
  const row = (await db.query(
    opts.forUpdate
      ? `${BOOKING_SELECT} WHERE b.id = $1 FOR UPDATE OF b`
      : `${BOOKING_SELECT} WHERE b.id = $1`,
    [id],
  )).rows[0] as BookingRow | undefined;
  if (!row) throw notFound('Réservation');
  const participant = row.renter_id === viewer.id || row.owner_id === viewer.id;
  // Les agents de livraison voient les réservations confirmées pour organiser la remise des clés.
  const staff = viewer.role === 'admin' || (viewer.role === 'delivery_agent' && ['confirmed', 'active'].includes(row.status));
  if (!participant && !staff) throw notFound('Réservation'); // 404 plutôt que 403 : ne révèle pas l'existence
  return row;
}

/** Change le statut en respectant la machine à états ; extra = colonnes supplémentaires (noms fixés par le code). */
export async function setStatus(
  c: Db, bookingId: string, from: BookingStatus, event: Parameters<typeof nextStatus>[1], extra: Record<string, unknown> = {},
) {
  const to = nextStatus(from, event);
  const cols = Object.keys(extra);
  const sets = cols.map((col, i) => `, ${col} = $${i + 3}`).join('');
  await c.query(`UPDATE bookings SET status = $1, updated_at = now()${sets} WHERE id = $2`, [to, bookingId, ...cols.map((k) => extra[k])]);
  return to;
}

/** Applique un paiement confirmé (idempotent : un webhook rejoué ne crédite jamais deux fois). */
export async function applyPaymentSuccess(c: pg.PoolClient, paymentId: string): Promise<{ applied: boolean; bookingId: string }> {
  const p = (await c.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId])).rows[0];
  if (!p) throw notFound('Paiement');
  if (p.status === 'succeeded') return { applied: false, bookingId: p.booking_id };
  // « expired » accepté : l'opérateur peut confirmer un paiement validé par le client juste après l'échéance
  // de 15 minutes (correctif : l'argent était débité mais jamais crédité sur la réservation).
  if (!['pending', 'expired'].includes(p.status)) throw new AppError('PAYMENT_NOT_PENDING', 'Ce paiement n\'est plus en attente', 409);
  const b = (await c.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [p.booking_id])).rows[0];
  // Correctif : un paiement ne peut plus être crédité sur une réservation annulée ni dépasser le total
  // (deux demandes en parallèle, Wave puis Orange Money, ou notification tardive après annulation).
  if (!['pending_payment', 'confirmed', 'active'].includes(b.status) || b.paid_fcfa + p.amount_fcfa > b.total_fcfa) {
    throw new AppError('PAYMENT_NOT_APPLICABLE', 'Ce paiement ne correspond plus au montant dû : il sera remboursé par DakarDrive', 409);
  }
  await c.query("UPDATE payments SET status = 'succeeded', confirmed_at = now() WHERE id = $1", [paymentId]);
  await c.query('UPDATE bookings SET paid_fcfa = paid_fcfa + $1, updated_at = now() WHERE id = $2', [p.amount_fcfa, b.id]);
  if (b.status === 'pending_payment') {
    await setStatus(c, b.id, 'pending_payment', 'payment_succeeded', { deposit_status: 'held' });
  }
  const renter = (await c.query('SELECT phone_e164 FROM users WHERE id = $1', [b.renter_id])).rows[0];
  if (renter?.phone_e164) {
    await notify(c, {
      userId: b.renter_id, channel: 'SMS', recipient: renter.phone_e164, category: 'payment',
      message: `DakarDrive : paiement de ${p.amount_fcfa.toLocaleString('fr-FR')} FCFA reçu pour la réservation ${b.reference}. Merci !`,
    });
  }
  return { applied: true, bookingId: b.id };
}

/** Règlement de la caution après restitution : libération totale, retenue partielle ou totale. */
export async function settleDeposit(
  c: pg.PoolClient, req: RequestMeta, actorId: string | null, bookingId: string,
  decision: { action: 'release' | 'deduct' | 'forfeit'; amountFcfa?: number; note?: string },
) {
  const b = (await c.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId])).rows[0];
  if (!b) throw notFound('Réservation');
  if (!['checked_out', 'disputed'].includes(b.status)) {
    throw new AppError('DEPOSIT_NOT_SETTLEABLE', 'La caution ne peut être réglée qu\'après la restitution du véhicule', 409);
  }
  let deducted = 0;
  let depositStatus = 'released';
  if (decision.action === 'deduct') {
    deducted = decision.amountFcfa ?? 0;
    if (deducted <= 0 || deducted > b.deposit_fcfa) throw new AppError('INVALID_AMOUNT', 'La retenue doit être comprise entre 1 FCFA et le montant de la caution', 400);
    depositStatus = deducted === b.deposit_fcfa ? 'forfeited' : 'partial_deduction';
  } else if (decision.action === 'forfeit') {
    deducted = b.deposit_fcfa;
    depositStatus = 'forfeited';
  }
  const event = b.status === 'disputed' ? 'dispute_resolved' : 'deposit_settled';
  await setStatus(c, b.id, b.status, event, { deposit_status: depositStatus, deposit_deducted_fcfa: deducted });
  await audit(c, req, actorId, `deposit.${decision.action}`, 'booking', b.id, { deducted, note: decision.note });
  const renter = (await c.query('SELECT phone_e164 FROM users WHERE id = $1', [b.renter_id])).rows[0];
  if (renter?.phone_e164) {
    await notify(c, {
      userId: b.renter_id, channel: 'SMS', recipient: renter.phone_e164, category: 'payment',
      message: deducted === 0
        ? `DakarDrive : votre caution de ${b.deposit_fcfa.toLocaleString('fr-FR')} FCFA (réservation ${b.reference}) est libérée.`
        : `DakarDrive : retenue de ${deducted.toLocaleString('fr-FR')} FCFA sur votre caution (réservation ${b.reference}). Détail dans votre espace.`,
    });
  }
  return { depositStatus, deductedFcfa: deducted };
}

/** Libère automatiquement les cautions des locations restituées depuis plus de N heures sans litige. */
export async function releaseDueDeposits(req: RequestMeta): Promise<number> {
  const s = await loadSettings(pool);
  const due = (await pool.query(
    `SELECT b.id FROM bookings b
     WHERE b.status = 'checked_out' AND b.check_out_at < now() - make_interval(hours => $1)
       AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.booking_id = b.id AND d.status IN ('open', 'mechanic_review'))`,
    [s.depositHoldHoursAfterCheckout],
  )).rows;
  for (const { id } of due) await tx((c) => settleDeposit(c, req, null, id, { action: 'release', note: 'Libération automatique' }));
  return due.length;
}

export function assertParticipant(b: BookingRow, u: CurrentUser, side: 'renter' | 'owner' | 'any') {
  const ok = u.role === 'admin'
    || (side !== 'owner' && b.renter_id === u.id)
    || (side !== 'renter' && b.owner_id === u.id);
  if (!ok) throw forbidden();
}

/** Délai de réponse du propriétaire à une demande (annoncé dans le SMS) et délai de paiement après acceptation. */
export const OWNER_RESPONSE_HOURS = 12;
export const PAYMENT_WINDOW_HOURS = 24;

/**
 * Annule les demandes restées sans réponse et les réservations jamais payées.
 * Correctif : elles bloquaient indéfiniment les dates du véhicule (contrainte anti-chevauchement).
 */
export async function expireStaleBookings(req: RequestMeta): Promise<number> {
  const stale = (await pool.query(
    `SELECT id, status FROM bookings
     WHERE (status = 'pending_approval' AND (created_at < now() - make_interval(hours => $1) OR start_date < current_date))
        OR (status = 'pending_payment' AND paid_fcfa = 0 AND (updated_at < now() - make_interval(hours => $2) OR start_date < current_date))`,
    [OWNER_RESPONSE_HOURS, PAYMENT_WINDOW_HOURS],
  )).rows as { id: string; status: BookingStatus }[];
  for (const { id } of stale) {
    await tx(async (c) => {
      const b = (await c.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!b || !['pending_approval', 'pending_payment'].includes(b.status) || b.paid_fcfa > 0) return;
      const reason = b.status === 'pending_approval' ? `Sans réponse du propriétaire sous ${OWNER_RESPONSE_HOURS} h` : 'Acompte non réglé dans les délais';
      await setStatus(c, b.id, b.status, 'cancel', { cancelled_at: new Date(), cancel_reason: reason });
      await c.query("UPDATE payments SET status = 'expired' WHERE booking_id = $1 AND status = 'pending'", [b.id]);
      await audit(c, req, null, 'booking.expired', 'booking', b.id, { reason });
      const renter = (await c.query('SELECT phone_e164 FROM users WHERE id = $1', [b.renter_id])).rows[0];
      if (renter?.phone_e164) {
        await notify(c, { userId: b.renter_id, channel: 'SMS', recipient: renter.phone_e164, category: 'booking',
          message: `DakarDrive : la réservation ${b.reference} a expiré (${reason.toLowerCase()}). Aucun montant n'a été débité.` });
      }
    });
  }
  return stale.length;
}

/** Tâches planifiées : expiration des demandes et paiements, libération des cautions. */
export async function runScheduledJobs(req: RequestMeta) {
  await pool.query("UPDATE payments SET status = 'expired' WHERE status = 'pending' AND expires_at < now()");
  const expired = await expireStaleBookings(req);
  const released = await releaseDueDeposits(req);
  return { expired, released };
}
