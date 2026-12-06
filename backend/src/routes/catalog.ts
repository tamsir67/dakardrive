import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import { pool } from '../db/pool.ts';
import { AUTHORIZED_ZONES, BORDER_CHECKPOINTS } from '../domain/geofence.ts';
import { loadSettings } from '../domain/settings.ts';
import { activeUser, FLEET_ROLES, isAdmin, optionalUser, requireRole } from '../lib/auth.ts';
import { AppError, forbidden, notFound } from '../lib/errors.ts';
import { toReview, toVehicle } from '../lib/mappers.ts';
import { notify } from '../lib/support.ts';
import { IdParams, IsoDate, Paging, SENEGAL_CITIES, Text, VEHICLE_CATEGORIES } from '../lib/validation.ts';

export const VEHICLE_SELECT = `
  SELECT v.*, o.full_name AS owner_name
  FROM vehicles v JOIN users o ON o.id = v.owner_id`;

const CITY_COORDS: Record<string, [number, number]> = {
  Dakar: [14.7167, -17.4677], AIBD: [14.6708, -17.0731], Saly: [14.4439, -16.9886],
  'Petite Côte': [14.4, -16.95], 'Thiès': [14.791, -16.9256], 'Saint-Louis': [16.0179, -16.4896],
};

// Champs d'une annonce, sans valeurs par défaut : réutilisés tels quels pour la modification partielle (PATCH).
const VehicleFields = z.object({
  brand: Text(40, 1),
  model: Text(60, 1),
  year: z.number().int().min(1990).max(new Date().getFullYear() + 1),
  // Immatriculation sénégalaise : 2 lettres de région, 4 chiffres, 1 ou 2 lettres (ex. DK-4513-AH, TH-1234-A)
  plateNumber: z.string().trim().toUpperCase().regex(/^[A-Z]{2}-?\d{3,4}-?[A-Z]{1,2}$/, 'Format attendu : DK-1234-AB'),
  category: z.enum(VEHICLE_CATEGORIES),
  city: z.enum(SENEGAL_CITIES),
  zone: Text(80).optional(),
  dailyRateFcfa: z.number().int().min(5000).max(2_000_000),
  depositFcfa: z.number().int().min(0).max(5_000_000),
  transmission: z.enum(['Automatique', 'Manuelle']),
  fuel: z.enum(['Diesel', 'Essence', 'Hybride', 'Électrique']),
  seats: z.number().int().min(2).max(30),
  dailyKmLimit: z.number().int().min(50).max(2000),
  instantBook: z.boolean(),
  driverAvailable: z.boolean(),
  aibdDelivery: z.boolean(),
  allowedZones: Text(200).optional(),
  rules: Text(600).optional(),
  imageUrl: z.string().max(300).regex(/^\/(images|uploads)\/[\w\-./]+$/, 'Image invalide').optional(),
}).strict();

/** Création : valeurs par défaut appliquées. */
const VehicleInput = VehicleFields.extend({
  dailyKmLimit: VehicleFields.shape.dailyKmLimit.default(200),
  instantBook: VehicleFields.shape.instantBook.default(false),
  driverAvailable: VehicleFields.shape.driverAvailable.default(false),
  aibdDelivery: VehicleFields.shape.aibdDelivery.default(false),
});
/**
 * Modification : aucune valeur par défaut. (Correctif : avec Zod 4, `.partial()` sur VehicleInput
 * réappliquait les défauts et remettait à zéro réservation instantanée, chauffeur, AIBD et km inclus.)
 */
const VehiclePatch = VehicleFields.omit({ plateNumber: true }).partial();

const SearchQuery = Paging.extend({
  q: Text(80).optional(),
  city: z.enum(SENEGAL_CITIES).optional(),
  category: z.enum(VEHICLE_CATEGORIES).optional(),
  transmission: z.enum(['Automatique', 'Manuelle']).optional(),
  fuel: z.enum(['Diesel', 'Essence', 'Hybride', 'Électrique']).optional(),
  minSeats: z.coerce.number().int().min(1).max(30).optional(),
  maxDailyRate: z.coerce.number().int().min(0).optional(),
  instantBook: z.stringbool().optional(),
  aibdDelivery: z.stringbool().optional(),
  driverAvailable: z.stringbool().optional(),
  startDate: IsoDate.optional(),
  endDate: IsoDate.optional(),
  sort: z.enum(['recommended', 'price_asc', 'price_desc', 'rating']).default('recommended'),
});

export default async function catalogRoutes(app: FastifyInstance) {
  /** Configuration publique : tarifs, moyens de paiement, villes. Remplace les constantes codées en dur côté client. */
  app.get('/config', async () => {
    const s = await loadSettings(pool);
    return {
      currency: 'XOF',
      locale: 'fr-SN',
      timezone: 'Africa/Dakar',
      cities: SENEGAL_CITIES,
      categories: VEHICLE_CATEGORIES,
      paymentMethods: [
        { id: 'wave', label: 'Wave', recommended: true },
        { id: 'orange_money', label: 'Orange Money' },
        { id: 'card', label: 'Carte bancaire (Visa, Mastercard)' },
        { id: 'bank_transfer', label: 'Virement bancaire (entreprises)' },
        { id: 'cash', label: 'Espèces à la remise des clés', capFcfa: s.cashPaymentCapFcfa },
      ],
      deliveryOptions: [
        { id: 'Agence', label: 'Retrait chez le propriétaire', feeFcfa: 0 },
        { id: 'Dakar Domicile/Hôtel', label: 'Livraison domicile ou hôtel à Dakar', feeFcfa: s.deliveryDakarFcfa },
        { id: 'AIBD Terminal', label: 'Aéroport AIBD (terminal)', feeFcfa: s.deliveryAibdFcfa },
        { id: 'Saly Petite Côte', label: 'Saly / Petite Côte', feeFcfa: s.deliverySalyFcfa },
      ],
      settings: {
        commissionRatePct: s.commissionRatePct,
        insuranceDailyFcfa: s.insuranceDailyFcfa,
        driverDailyFcfa: s.driverDailyFcfa,
        advancePct: s.advancePct,
        balanceDueHoursBeforeStart: s.balanceDueHoursBeforeStart,
        cashPaymentCapFcfa: s.cashPaymentCapFcfa,
        depositHoldHoursAfterCheckout: s.depositHoldHoursAfterCheckout,
        disputeWindowHours: s.disputeWindowHours,
        borderAlertRadiusKm: s.borderAlertRadiusKm,
        maxRentalDays: s.maxRentalDays,
      },
      features: { paymentsSandbox: config.paymentsSandbox, otpDevMode: config.otpDevMode, demoTools: config.demoTools },
      privacyPolicyVersion: config.privacyPolicyVersion,
    };
  });

  app.get('/geo/zones', async () => ({ zones: AUTHORIZED_ZONES, borders: BORDER_CHECKPOINTS }));

  app.get('/vehicles', async (req) => {
    const f = SearchQuery.parse(req.query);
    const where = ["v.deleted_at IS NULL", "v.inspection_status IN ('approved', 'conditional')", 'NOT o.is_blacklisted', 'o.deleted_at IS NULL'];
    const values: unknown[] = [];
    const add = (sql: string, v: unknown) => { values.push(v); where.push(sql.replace('?', `$${values.length}`)); };
    if (f.city) add('v.city = ?', f.city);
    if (f.category) add('v.category = ?', f.category);
    if (f.transmission) add('v.transmission = ?', f.transmission);
    if (f.fuel) add('v.fuel = ?', f.fuel);
    if (f.minSeats) add('v.seats >= ?', f.minSeats);
    if (f.maxDailyRate) add('v.daily_rate_fcfa <= ?', f.maxDailyRate);
    if (f.instantBook) where.push('v.instant_book');
    if (f.aibdDelivery) where.push('v.aibd_delivery');
    if (f.driverAvailable) where.push('v.driver_available');
    if (f.q) {
      const like = `%${f.q.replace(/[%_\\]/g, '\\$&')}%`;
      add("(v.brand || ' ' || v.model || ' ' || v.city || ' ' || coalesce(v.zone, '') || ' ' || v.category) ILIKE ?", like);
    }
    if (f.startDate && f.endDate) {
      if (f.endDate <= f.startDate) throw new AppError('INVALID_PERIOD', 'La date de retour doit être postérieure à la date de départ', 400);
      values.push(f.startDate, f.endDate);
      where.push(`NOT EXISTS (SELECT 1 FROM bookings b WHERE b.vehicle_id = v.id
        AND b.status IN ('pending_approval','pending_payment','confirmed','active','disputed')
        AND daterange(b.start_date, b.end_date, '[)') && daterange($${values.length - 1}::date, $${values.length}::date, '[)'))`);
    }
    const order = {
      recommended: 'v.inspection_status = \'approved\' DESC, v.rating DESC NULLS LAST, v.trips_count DESC',
      price_asc: 'v.daily_rate_fcfa ASC',
      price_desc: 'v.daily_rate_fcfa DESC',
      rating: 'v.rating DESC NULLS LAST',
    }[f.sort];
    const total = (await pool.query(`SELECT count(*)::int AS n FROM vehicles v JOIN users o ON o.id = v.owner_id WHERE ${where.join(' AND ')}`, values)).rows[0].n;
    values.push(f.limit, f.offset);
    const rows = (await pool.query(
      `${VEHICLE_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order}, v.id LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    )).rows;
    return { items: rows.map((r) => toVehicle(r, { includePrivate: false })), total };
  });

  app.get('/vehicles/:id', async (req) => {
    const { id } = IdParams.parse(req.params);
    const viewer = await optionalUser(req);
    const r = (await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1 AND v.deleted_at IS NULL`, [id])).rows[0];
    if (!r) throw notFound('Véhicule');
    const isOwner = viewer?.id === r.owner_id || isAdmin(viewer);
    if (!isOwner && !['approved', 'conditional'].includes(r.inspection_status)) throw notFound('Véhicule');
    return toVehicle(r, { includePrivate: isOwner });
  });

  app.get('/vehicles/:id/reviews', async (req) => {
    const { id } = IdParams.parse(req.params);
    const rows = (await pool.query(
      `SELECT r.*, u.full_name AS author_name, u.segment AS author_segment FROM reviews r JOIN users u ON u.id = r.author_id
       WHERE r.vehicle_id = $1 ORDER BY r.created_at DESC LIMIT 50`,
      [id],
    )).rows;
    return { items: rows.map(toReview) };
  });

  app.get('/reviews', async (req) => {
    const { limit } = Paging.parse(req.query);
    const rows = (await pool.query(
      `SELECT r.*, u.full_name AS author_name, u.segment AS author_segment FROM reviews r JOIN users u ON u.id = r.author_id
       ORDER BY r.created_at DESC LIMIT $1`,
      [Math.min(limit, 12)],
    )).rows;
    return { items: rows.map(toReview) };
  });

  app.get('/me/vehicles', async (req) => {
    const u = await activeUser(req);
    const rows = (await pool.query(`${VEHICLE_SELECT} WHERE v.owner_id = $1 AND v.deleted_at IS NULL ORDER BY v.created_at DESC`, [u.id])).rows;
    return { items: rows.map((r) => toVehicle(r, { includePrivate: true })) };
  });

  app.post('/vehicles', async (req, reply) => {
    const u = await activeUser(req);
    requireRole(u, ...FLEET_ROLES, 'admin');
    if (u.kycStatus !== 'verified') throw new AppError('KYC_REQUIRED', 'Votre identité doit être vérifiée avant de publier un véhicule', 403);
    const v = VehicleInput.parse(req.body);
    const [lat, lng] = CITY_COORDS[v.city] ?? [14.7167, -17.4677];
    const plate = v.plateNumber.replace(/^([A-Z]{2})-?(\d{3,4})-?([A-Z]{1,2})$/, '$1-$2-$3');
    const r = (await pool.query(
      `INSERT INTO vehicles (owner_id, brand, model, year, plate_number, category, city, zone, daily_rate_fcfa, deposit_fcfa, transmission, fuel, seats,
         daily_km_limit, instant_book, driver_available, aibd_delivery, allowed_zones, rules, image_url, lat, lng)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
      [u.id, v.brand, v.model, v.year, plate, v.category, v.city, v.zone ?? null, v.dailyRateFcfa, v.depositFcfa, v.transmission, v.fuel, v.seats,
        v.dailyKmLimit, v.instantBook, v.driverAvailable, v.aibdDelivery, v.allowedZones ?? null, v.rules ?? null, v.imageUrl ?? null, lat, lng],
    )).rows[0];
    await notify(pool, { channel: 'Push', recipient: 'Réseau mécaniciens agréés', category: 'kyc', message: `Inspection avant publication requise : ${v.brand} ${v.model} (${plate}), ${v.city}.` });
    const created = (await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1`, [r.id])).rows[0];
    return reply.status(201).send(toVehicle(created, { includePrivate: true }));
  });

  /** Mise à jour d'une annonce par son propriétaire (le statut d'inspection n'est jamais modifiable ici). */
  app.patch('/vehicles/:id', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const patch = VehiclePatch.parse(req.body);
    const v = (await pool.query('SELECT owner_id FROM vehicles WHERE id = $1 AND deleted_at IS NULL', [id])).rows[0];
    if (!v) throw notFound('Véhicule');
    if (v.owner_id !== u.id && !isAdmin(u)) throw forbidden();
    const cols: Record<string, string> = {
      brand: 'brand', model: 'model', year: 'year', category: 'category', city: 'city', zone: 'zone', dailyRateFcfa: 'daily_rate_fcfa',
      depositFcfa: 'deposit_fcfa', transmission: 'transmission', fuel: 'fuel', seats: 'seats', dailyKmLimit: 'daily_km_limit',
      instantBook: 'instant_book', driverAvailable: 'driver_available', aibdDelivery: 'aibd_delivery', allowedZones: 'allowed_zones',
      rules: 'rules', imageUrl: 'image_url',
    };
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [k, val] of Object.entries(patch)) {
      if (val === undefined || !cols[k]) continue;
      values.push(val);
      sets.push(`${cols[k]} = $${values.length}`);
    }
    if (!sets.length) throw new AppError('NOTHING_TO_UPDATE', 'Aucune modification', 400);
    values.push(id);
    await pool.query(`UPDATE vehicles SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length}`, values);
    return toVehicle((await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1`, [id])).rows[0], { includePrivate: true });
  });
}
