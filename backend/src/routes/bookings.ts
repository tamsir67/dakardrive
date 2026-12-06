import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, tx } from '../db/pool.ts';
import { BOOKING_STATUSES } from '../domain/bookingStatus.ts';
import { computeQuote, DELIVERY_MODES, INSURANCE_TIERS } from '../domain/pricing.ts';
import { loadSettings } from '../domain/settings.ts';
import { activeUser, currentUser } from '../lib/auth.ts';
import { assertParticipant, BOOKING_SELECT, loadBooking, setStatus } from '../lib/bookingService.ts';
import { AppError, forbidden, notFound } from '../lib/errors.ts';
import { toBooking } from '../lib/mappers.ts';
import { audit, notify, shortReference, todayDakar } from '../lib/support.ts';
import { IdParams, IsoDate, PAYMENT_METHODS, Paging, Text, Uuid } from '../lib/validation.ts';

const QuoteBody = z.object({
  vehicleId: Uuid,
  startDate: IsoDate,
  endDate: IsoDate,
  deliveryMode: z.enum(DELIVERY_MODES).default('Agence'),
  withDriver: z.boolean().default(false),
  insuranceTier: z.enum(INSURANCE_TIERS).default('Tous Risques DakarDrive'),
  paymentPlan: z.enum(['advance', 'full']).default('advance'),
  /** Facultatif pour le devis : les espèces imposent le paiement intégral. */
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
});

const BookingBody = QuoteBody.extend({ paymentMethod: z.enum(PAYMENT_METHODS) }).strict();

/**
 * Espèces : un seul encaissement, du montant total, à la remise des clés (plafonné).
 * Correctif : avec un acompte en espèces, le solde n'était jamais exigé ni enregistré avant la remise des clés.
 */
const effectivePlan = (method: string | undefined, plan: 'advance' | 'full') => (method === 'cash' ? 'full' : plan);

/** Photos d'état des lieux (6 angles) + signature manuscrite + position : preuve opposable en cas de litige. */
const HandoverBody = z.object({
  mileageKm: z.number().int().min(0).max(2_000_000),
  fuelLevelPct: z.number().int().min(0).max(100),
  photoUrls: z.array(z.string().regex(/^\/uploads\/[\w\-.]+$/)).min(4, 'Au moins 4 photos du véhicule').max(12),
  signatureData: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Signature invalide').max(300_000),
  notes: Text(1000).optional(),
  geoLat: z.number().min(-90).max(90).optional(),
  geoLng: z.number().min(-180).max(180).optional(),
}).strict();

const ListQuery = Paging.extend({
  role: z.enum(['renter', 'owner', 'all']).default('all'),
  status: z.enum(BOOKING_STATUSES).optional(),
});

async function loadVehicleForQuote(vehicleId: string) {
  const v = (await pool.query(
    `SELECT v.*, o.is_blacklisted AS owner_blacklisted FROM vehicles v JOIN users o ON o.id = v.owner_id
     WHERE v.id = $1 AND v.deleted_at IS NULL`,
    [vehicleId],
  )).rows[0];
  if (!v || !['approved', 'conditional'].includes(v.inspection_status) || v.owner_blacklisted) throw notFound('Véhicule');
  return v;
}

export default async function bookingRoutes(app: FastifyInstance) {
  /** Devis : public, recalculé à chaque changement d'option dans le tunnel de réservation. */
  app.post('/bookings/quote', async (req) => {
    const q = QuoteBody.parse(req.body);
    const v = await loadVehicleForQuote(q.vehicleId);
    if (q.deliveryMode === 'AIBD Terminal' && !v.aibd_delivery) throw new AppError('DELIVERY_UNAVAILABLE', 'Livraison AIBD non proposée pour ce véhicule', 400);
    const s = await loadSettings(pool);
    return computeQuote({
      dailyRateFcfa: v.daily_rate_fcfa, depositFcfa: v.deposit_fcfa, driverAvailable: v.driver_available, ...q,
      paymentPlan: effectivePlan(q.paymentMethod, q.paymentPlan),
    }, s, todayDakar());
  });

  app.post('/bookings', async (req, reply) => {
    const u = await activeUser(req);
    const body = BookingBody.parse(req.body);
    const v = await loadVehicleForQuote(body.vehicleId);
    if (v.owner_id === u.id) throw new AppError('OWN_VEHICLE', 'Vous ne pouvez pas réserver votre propre véhicule', 400);
    if (v.immobilized) throw new AppError('VEHICLE_IMMOBILIZED', 'Ce véhicule est temporairement indisponible', 409);
    if (body.deliveryMode === 'AIBD Terminal' && !v.aibd_delivery) throw new AppError('DELIVERY_UNAVAILABLE', 'Livraison AIBD non proposée pour ce véhicule', 400);

    const s = await loadSettings(pool);
    const me = (await pool.query('SELECT kyc_status, driver_license_no, full_name, consent_at FROM users WHERE id = $1', [u.id])).rows[0];
    if (!me.full_name || !me.consent_at) throw new AppError('PROFILE_INCOMPLETE', 'Complétez votre profil avant de réserver', 400);
    if (s.requireKycForBooking && me.kyc_status !== 'verified') {
      throw new AppError('KYC_REQUIRED', 'Votre identité doit être vérifiée avant de réserver (pièce d\'identité et permis)', 403);
    }
    if (!body.withDriver && !me.driver_license_no) {
      throw new AppError('LICENSE_REQUIRED', 'Un permis de conduire est requis pour louer sans chauffeur', 400);
    }

    const quote = computeQuote({
      dailyRateFcfa: v.daily_rate_fcfa, depositFcfa: v.deposit_fcfa, driverAvailable: v.driver_available, ...body,
      paymentPlan: effectivePlan(body.paymentMethod, body.paymentPlan),
    }, s, todayDakar());
    if (body.paymentMethod === 'cash' && quote.dueNowFcfa > s.cashPaymentCapFcfa) {
      throw new AppError('CASH_CAP_EXCEEDED', `Le paiement en espèces est plafonné à ${s.cashPaymentCapFcfa.toLocaleString('fr-FR')} FCFA. Choisissez Wave ou Orange Money.`, 400);
    }
    const status = v.instant_book ? 'pending_payment' : 'pending_approval';
    const reference = shortReference('DD');
    const row = (await pool.query(
      `INSERT INTO bookings (reference, vehicle_id, renter_id, owner_id, start_date, end_date, days, delivery_mode, with_driver, insurance_tier,
         payment_method, payment_plan, rental_subtotal_fcfa, driver_fee_fcfa, delivery_fee_fcfa, insurance_fee_fcfa, total_fcfa, due_now_fcfa,
         commission_rate_pct, commission_fcfa, owner_payout_fcfa, deposit_fcfa, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
      [reference, v.id, u.id, v.owner_id, body.startDate, body.endDate, quote.days, body.deliveryMode, body.withDriver, body.insuranceTier,
        body.paymentMethod, quote.fullPaymentRequired ? 'full' : effectivePlan(body.paymentMethod, body.paymentPlan), quote.rentalSubtotalFcfa, quote.driverFeeFcfa, quote.deliveryFeeFcfa,
        quote.insuranceFeeFcfa, quote.totalFcfa, quote.dueNowFcfa, quote.commissionRatePct, quote.commissionFcfa, quote.ownerPayoutFcfa,
        quote.depositFcfa, status],
    )).rows[0];

    const owner = (await pool.query('SELECT phone_e164 FROM users WHERE id = $1', [v.owner_id])).rows[0];
    if (owner?.phone_e164) {
      await notify(pool, {
        userId: v.owner_id, channel: 'WhatsApp', recipient: owner.phone_e164, category: 'booking',
        message: status === 'pending_approval'
          ? `DakarDrive : nouvelle demande ${reference} pour votre ${v.brand} ${v.model} du ${body.startDate} au ${body.endDate}. Répondez sous 12 h.`
          : `DakarDrive : réservation instantanée ${reference} pour votre ${v.brand} ${v.model} du ${body.startDate} au ${body.endDate}.`,
      });
    }
    const created = (await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [row.id])).rows[0];
    return reply.status(201).send({ booking: toBooking(created, { id: u.id, isAdmin: false }), quote });
  });

  app.get('/bookings', async (req) => {
    const u = await currentUser(req);
    const f = ListQuery.parse(req.query);
    const values: unknown[] = [u.id];
    const where = [f.role === 'renter' ? 'b.renter_id = $1' : f.role === 'owner' ? 'b.owner_id = $1' : '(b.renter_id = $1 OR b.owner_id = $1)'];
    if (f.status) { values.push(f.status); where.push(`b.status = $${values.length}`); }
    values.push(f.limit, f.offset);
    const rows = (await pool.query(
      `${BOOKING_SELECT} WHERE ${where.join(' AND ')} ORDER BY b.start_date DESC, b.created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    )).rows;
    return { items: rows.map((r) => toBooking(r, { id: u.id, isAdmin: false })) };
  });

  app.get('/bookings/:id', async (req) => {
    const u = await currentUser(req);
    const { id } = IdParams.parse(req.params);
    return toBooking(await loadBooking(pool, id, u) as unknown as Record<string, unknown>, { id: u.id, isAdmin: u.role === 'admin' });
  });

  app.post('/bookings/:id/accept', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    await tx(async (c) => {
      const b = await loadBooking(c, id, u, { forUpdate: true });
      assertParticipant(b, u, 'owner');
      await setStatus(c, b.id, b.status, 'owner_accept');
      if (b.renter_phone) {
        await notify(c, { userId: b.renter_id, channel: 'SMS', recipient: b.renter_phone, category: 'booking',
          message: `DakarDrive : votre demande ${b.reference} (${b.vehicle_title}) est acceptée. Réglez l'acompte de ${b.due_now_fcfa.toLocaleString('fr-FR')} FCFA pour confirmer.` });
      }
    });
    return toBooking((await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [id])).rows[0], { id: u.id, isAdmin: u.role === 'admin' });
  });

  app.post('/bookings/:id/decline', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const { reason } = z.object({ reason: Text(300).optional() }).parse(req.body ?? {});
    await tx(async (c) => {
      const b = await loadBooking(c, id, u, { forUpdate: true });
      assertParticipant(b, u, 'owner');
      await setStatus(c, b.id, b.status, 'owner_decline', { cancelled_at: new Date(), cancel_reason: reason ?? 'Refusée par le propriétaire' });
      if (b.renter_phone) {
        await notify(c, { userId: b.renter_id, channel: 'SMS', recipient: b.renter_phone, category: 'booking',
          message: `DakarDrive : le propriétaire n'a pas pu accepter votre demande ${b.reference}. Découvrez d'autres véhicules disponibles sur DakarDrive.` });
      }
    });
    return toBooking((await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [id])).rows[0], { id: u.id, isAdmin: u.role === 'admin' });
  });

  /**
   * Annulation : gratuite jusqu'à 48 h avant le départ ; ensuite 50 % des sommes versées sont retenues.
   * Annulation par le propriétaire : remboursement intégral du locataire.
   */
  app.post('/bookings/:id/cancel', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const { reason } = z.object({ reason: Text(300).optional() }).parse(req.body ?? {});
    const out = await tx(async (c) => {
      const b = await loadBooking(c, id, u, { forUpdate: true });
      assertParticipant(b, u, 'any');
      const hoursBefore = (Date.parse(`${b.start_date}T00:00:00Z`) - Date.now()) / 3_600_000;
      const byRenter = b.renter_id === u.id;
      const refundFcfa = !byRenter || hoursBefore >= 48 ? b.paid_fcfa : Math.round(b.paid_fcfa / 2);
      await setStatus(c, b.id, b.status, 'cancel', {
        cancelled_at: new Date(), cancel_reason: reason ?? (byRenter ? 'Annulée par le locataire' : 'Annulée par le propriétaire'),
        deposit_status: 'none',
      });
      await audit(c, req, u.id, 'booking.cancelled', 'booking', b.id, { refundFcfa, byRenter });
      const other = byRenter ? b.owner_phone : b.renter_phone;
      if (other) {
        await notify(c, { userId: byRenter ? b.owner_id : b.renter_id, channel: 'SMS', recipient: other, category: 'booking',
          message: `DakarDrive : la réservation ${b.reference} (${b.vehicle_title}) a été annulée.` });
      }
      return { refundFcfa };
    });
    const row = (await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [id])).rows[0];
    return { booking: toBooking(row, { id: u.id, isAdmin: u.role === 'admin' }), refundFcfa: out.refundFcfa };
  });

  /** État des lieux de départ (PV signé) : remise des clés. */
  app.post('/bookings/:id/check-in', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const pv = HandoverBody.parse(req.body);
    await tx(async (c) => {
      const b = await loadBooking(c, id, u, { forUpdate: true });
      if (b.status !== 'confirmed') throw new AppError('INVALID_TRANSITION', 'La réservation doit être confirmée (acompte payé) avant la remise des clés', 409);
      const daysToStart = (Date.parse(`${b.start_date}T00:00:00Z`) - Date.parse(`${todayDakar()}T00:00:00Z`)) / 86_400_000;
      if (daysToStart > 1) throw new AppError('TOO_EARLY', `La remise des clés est possible à partir de la veille du départ (${b.start_date})`, 409);
      // Correctif : le contrôle du solde ne s'appliquait pas aux réservations en espèces.
      if (b.paid_fcfa < b.total_fcfa) {
        throw new AppError('BALANCE_DUE', `Le solde de ${(b.total_fcfa - b.paid_fcfa).toLocaleString('fr-FR')} FCFA doit être réglé avant la remise des clés`, 409);
      }
      await c.query(
        `INSERT INTO inspections (vehicle_id, booking_id, inspector_id, type, mileage_km, fuel_level_pct, defects_summary, aptitude, photo_urls, signature_data, geo_lat, geo_lng)
         VALUES ($1, $2, $3, 'check_in', $4, $5, $6, 'APTE', $7, $8, $9, $10)`,
        [b.vehicle_id, b.id, u.id, pv.mileageKm, pv.fuelLevelPct, pv.notes ?? null, pv.photoUrls, pv.signatureData, pv.geoLat ?? null, pv.geoLng ?? null],
      );
      await setStatus(c, b.id, b.status, 'check_in', { check_in_at: new Date() });
    });
    return toBooking((await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [id])).rows[0], { id: u.id, isAdmin: u.role === 'admin' });
  });

  /** État des lieux de retour : compare kilométrage et carburant avec le départ. */
  app.post('/bookings/:id/check-out', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const pv = HandoverBody.parse(req.body);
    const summary = await tx(async (c) => {
      const b = await loadBooking(c, id, u, { forUpdate: true });
      if (b.status !== 'active') throw new AppError('INVALID_TRANSITION', 'Aucune location en cours pour cette réservation', 409);
      const start = (await c.query("SELECT mileage_km, fuel_level_pct FROM inspections WHERE booking_id = $1 AND type = 'check_in'", [b.id])).rows[0];
      if (start && pv.mileageKm < start.mileage_km) throw new AppError('INVALID_MILEAGE', `Le kilométrage ne peut pas être inférieur à celui du départ (${start.mileage_km} km)`, 400);
      const v = (await c.query('SELECT daily_km_limit FROM vehicles WHERE id = $1', [b.vehicle_id])).rows[0];
      await c.query(
        `INSERT INTO inspections (vehicle_id, booking_id, inspector_id, type, mileage_km, fuel_level_pct, defects_summary, aptitude, photo_urls, signature_data, geo_lat, geo_lng)
         VALUES ($1, $2, $3, 'check_out', $4, $5, $6, 'APTE', $7, $8, $9, $10)`,
        [b.vehicle_id, b.id, u.id, pv.mileageKm, pv.fuelLevelPct, pv.notes ?? null, pv.photoUrls, pv.signatureData, pv.geoLat ?? null, pv.geoLng ?? null],
      );
      await setStatus(c, b.id, b.status, 'check_out', { check_out_at: new Date() });
      await c.query('UPDATE vehicles SET trips_count = trips_count + 1, updated_at = now() WHERE id = $1', [b.vehicle_id]);
      const drivenKm = start ? pv.mileageKm - start.mileage_km : null;
      const allowedKm = v.daily_km_limit * b.days;
      if (b.renter_phone) {
        await notify(c, { userId: b.renter_id, channel: 'SMS', recipient: b.renter_phone, category: 'booking',
          message: `DakarDrive : véhicule restitué (${b.reference}). Votre caution sera libérée sous 72 h en l'absence de litige. Pensez à laisser un avis !` });
      }
      return {
        drivenKm,
        allowedKm,
        extraKm: drivenKm === null ? 0 : Math.max(0, drivenKm - allowedKm),
        fuelDifferencePct: start ? pv.fuelLevelPct - start.fuel_level_pct : 0,
      };
    });
    const row = (await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [id])).rows[0];
    return { booking: toBooking(row, { id: u.id, isAdmin: u.role === 'admin' }), summary };
  });

  /** Garde-fou : un utilisateur ne peut pas lire les paiements d'une réservation à laquelle il ne participe pas. */
  app.get('/bookings/:id/payments', async (req) => {
    const u = await currentUser(req);
    const { id } = IdParams.parse(req.params);
    const b = await loadBooking(pool, id, u);
    if (b.renter_id !== u.id && b.owner_id !== u.id && u.role !== 'admin') throw forbidden();
    const rows = (await pool.query(
      'SELECT id, provider, provider_reference, amount_fcfa, purpose, status, created_at, confirmed_at FROM payments WHERE booking_id = $1 ORDER BY created_at DESC',
      [id],
    )).rows;
    return {
      items: rows.map((p) => ({
        id: p.id, provider: p.provider, reference: p.provider_reference, amountFcfa: p.amount_fcfa, purpose: p.purpose,
        status: p.status, createdAt: p.created_at, confirmedAt: p.confirmed_at,
      })),
    };
  });
}
