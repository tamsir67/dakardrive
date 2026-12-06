import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import { pool, tx } from '../db/pool.ts';
import { loadSettings } from '../domain/settings.ts';
import { activeUser, currentUser, requireRole } from '../lib/auth.ts';
import { loadBooking, setStatus } from '../lib/bookingService.ts';
import { AppError, forbidden, notFound } from '../lib/errors.ts';
import { toDispute, toInspection, toReview, toVehicle } from '../lib/mappers.ts';
import { VEHICLE_SELECT } from './catalog.ts';
import { audit, notify } from '../lib/support.ts';
import { Text, Uuid } from '../lib/validation.ts';

/** Contrôle mécanique en 12 points (référentiel DakarDrive). */
export const CHECKLIST_ITEMS = [
  'Freinage (plaquettes, disques, liquide)',
  'Pneumatiques & roue de secours',
  'Suspension & train avant/arrière',
  'Moteur, courroies & niveaux',
  'Climatisation',
  'Éclairage & signalisation',
  'Pare-brise, essuie-glaces & rétroviseurs',
  'Boîte de vitesses & transmission',
  'Batterie & alternateur',
  'Carrosserie & châssis',
  'Triangle, gilet & extincteur',
  'Boîtier GPS & coupure moteur',
] as const;

const InspectionBody = z.object({
  vehicleId: Uuid,
  type: z.enum(['pre_publication', 'pre_rental', 'post_rental', 'post_incident']),
  mileageKm: z.number().int().min(0).max(2_000_000),
  fuelLevelPct: z.number().int().min(0).max(100).default(100),
  defectsSummary: Text(1000).optional(),
  estimatedRepairFcfa: z.number().int().min(0).max(50_000_000).default(0),
  aptitude: z.enum(['APTE', 'APTE_AVEC_RESERVES', 'INAPTE_IMMOBILISE']),
  checklist: z.partialRecord(z.enum(CHECKLIST_ITEMS), z.boolean()),
  photoUrls: z.array(z.string().regex(/^\/uploads\/[\w\-.]+$/)).max(12).default([]),
}).strict();

const INSPECTION_SELECT = `
  SELECT i.*, v.brand || ' ' || v.model AS vehicle_title, u.full_name AS inspector_name
  FROM inspections i JOIN vehicles v ON v.id = i.vehicle_id JOIN users u ON u.id = i.inspector_id`;

const DISPUTE_SELECT = `
  SELECT d.*, b.reference AS booking_reference, b.deposit_fcfa, v.brand || ' ' || v.model AS vehicle_title, u.full_name AS opened_by_name
  FROM disputes d JOIN bookings b ON b.id = d.booking_id JOIN vehicles v ON v.id = b.vehicle_id JOIN users u ON u.id = d.opened_by`;

// Signatures binaires des formats d'image acceptés : on ne fait pas confiance au type déclaré par le navigateur.
const MAGIC: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: 'jpg', mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', mime: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'webp', mime: 'image/webp', test: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
];

export default async function operationsRoutes(app: FastifyInstance) {
  fs.mkdirSync(config.uploadDir, { recursive: true });

  // ─── Inspections mécaniques ──────────────────────────────────────────────
  app.post('/inspections', async (req, reply) => {
    const u = await activeUser(req);
    requireRole(u, 'mechanic', 'admin');
    const body = InspectionBody.parse(req.body);
    const created = await tx(async (c) => {
      const v = (await c.query('SELECT id, owner_id, brand, model FROM vehicles WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [body.vehicleId])).rows[0];
      if (!v) throw notFound('Véhicule');
      const failed = Object.entries(body.checklist).filter(([, ok]) => !ok).map(([k]) => k);
      if (body.aptitude === 'APTE' && failed.length > 0) {
        throw new AppError('CHECKLIST_INCONSISTENT', `Un véhicule « APTE » ne peut pas avoir de point non conforme (${failed.join(', ')})`, 400);
      }
      // Correctif : « APTE » était accepté avec une grille vide ou incomplète. Les 12 points sont désormais obligatoires.
      const missing = CHECKLIST_ITEMS.filter((k) => body.checklist[k] === undefined);
      if (body.aptitude === 'APTE' && missing.length > 0) {
        throw new AppError('CHECKLIST_INCOMPLETE', `Grille incomplète : ${missing.length} point(s) non renseigné(s) (${missing.join(', ')})`, 400);
      }
      const row = (await c.query(
        `INSERT INTO inspections (vehicle_id, inspector_id, type, mileage_km, fuel_level_pct, defects_summary, estimated_repair_fcfa, aptitude, checklist, photo_urls)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [v.id, u.id, body.type, body.mileageKm, body.fuelLevelPct, body.defectsSummary ?? null, body.estimatedRepairFcfa, body.aptitude,
          JSON.stringify(body.checklist), body.photoUrls],
      )).rows[0];
      const status = body.aptitude === 'APTE' ? 'approved' : body.aptitude === 'APTE_AVEC_RESERVES' ? 'conditional' : 'suspended';
      await c.query('UPDATE vehicles SET inspection_status = $1, updated_at = now() WHERE id = $2', [status, v.id]);
      await audit(c, req, u.id, 'inspection.created', 'vehicle', v.id, { aptitude: body.aptitude, type: body.type });
      const owner = (await c.query('SELECT phone_e164 FROM users WHERE id = $1', [v.owner_id])).rows[0];
      if (owner?.phone_e164) {
        await notify(c, { userId: v.owner_id, channel: 'WhatsApp', recipient: owner.phone_e164, category: 'kyc',
          message: `DakarDrive : contrôle mécanique de votre ${v.brand} ${v.model} : ${body.aptitude.replaceAll('_', ' ')}.` });
      }
      return row.id as string;
    });
    return reply.status(201).send(toInspection((await pool.query(`${INSPECTION_SELECT} WHERE i.id = $1`, [created])).rows[0]));
  });

  /** File de travail du mécanicien : véhicules à inspecter en premier (en attente, sous réserve, suspendus). */
  app.get('/inspections/queue', async (req) => {
    const u = await activeUser(req);
    requireRole(u, 'mechanic', 'admin');
    const rows = (await pool.query(
      `${VEHICLE_SELECT} WHERE v.deleted_at IS NULL
       ORDER BY CASE v.inspection_status WHEN 'pending' THEN 0 WHEN 'suspended' THEN 1 WHEN 'conditional' THEN 2 ELSE 3 END, v.updated_at DESC LIMIT 200`,
    )).rows;
    return { items: rows.map((r) => toVehicle(r, { includePrivate: true })), checklistItems: CHECKLIST_ITEMS };
  });

  app.get('/inspections', async (req) => {
    const u = await currentUser(req);
    const { vehicleId, bookingId } = z.object({ vehicleId: Uuid.optional(), bookingId: Uuid.optional() }).parse(req.query);
    const values: unknown[] = [];
    const where: string[] = [];
    if (u.role !== 'admin') {
      values.push(u.id);
      // Mécanicien : ses rapports ; propriétaire : ses véhicules ; locataire : les PV de ses locations.
      where.push(`(i.inspector_id = $1 OR v.owner_id = $1 OR i.booking_id IN (SELECT id FROM bookings WHERE renter_id = $1))`);
    }
    if (vehicleId) { values.push(vehicleId); where.push(`i.vehicle_id = $${values.length}`); }
    if (bookingId) { values.push(bookingId); where.push(`i.booking_id = $${values.length}`); }
    const rows = (await pool.query(
      `${INSPECTION_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.created_at DESC LIMIT 100`,
      values,
    )).rows;
    return { items: rows.map(toInspection), checklistItems: CHECKLIST_ITEMS };
  });

  // ─── Litiges ─────────────────────────────────────────────────────────────
  app.post('/disputes', async (req, reply) => {
    const u = await activeUser(req);
    const body = z.object({
      bookingId: Uuid,
      category: z.enum(['Dégradation carrosserie', 'Choc mécanique', 'Sortie de zone / Frontière', 'Carburant / Kilométrage', 'Retard non déclaré', 'Autre']),
      description: Text(2000, 10),
      claimedAmountFcfa: z.number().int().min(0).max(50_000_000),
    }).strict().parse(req.body);
    const s = await loadSettings(pool);
    const id = await tx(async (c) => {
      const b = await loadBooking(c, body.bookingId, u, { forUpdate: true });
      if (b.renter_id !== u.id && b.owner_id !== u.id) throw forbidden();
      if (!['active', 'checked_out'].includes(b.status)) {
        throw new AppError('DISPUTE_NOT_ALLOWED', 'Un litige peut être ouvert pendant la location ou après la restitution, avant la libération de la caution', 409);
      }
      if (b.status === 'checked_out' && b.check_out_at && Date.now() - b.check_out_at.getTime() > s.disputeWindowHours * 3_600_000) {
        throw new AppError('DISPUTE_WINDOW_CLOSED', `Le délai de ${s.disputeWindowHours} h après la restitution est dépassé`, 409);
      }
      if (body.claimedAmountFcfa > b.deposit_fcfa) {
        throw new AppError('CLAIM_ABOVE_DEPOSIT', `Le montant réclamé ne peut pas dépasser la caution (${b.deposit_fcfa.toLocaleString('fr-FR')} FCFA)`, 400);
      }
      const row = (await c.query(
        'INSERT INTO disputes (booking_id, opened_by, category, description, claimed_amount_fcfa) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [b.id, u.id, body.category, body.description, body.claimedAmountFcfa],
      )).rows[0];
      await setStatus(c, b.id, b.status, 'dispute_opened');
      await notify(c, { channel: 'Email', recipient: 'arbitrage@dakardrive.sn', category: 'dispute', message: `Litige ouvert sur ${b.reference} : ${body.category}.` });
      return row.id as string;
    });
    return reply.status(201).send(toDispute((await pool.query(`${DISPUTE_SELECT} WHERE d.id = $1`, [id])).rows[0]));
  });

  app.get('/disputes', async (req) => {
    const u = await currentUser(req);
    const rows = (await pool.query(
      `${DISPUTE_SELECT} WHERE b.renter_id = $1 OR b.owner_id = $1 ORDER BY d.created_at DESC LIMIT 100`,
      [u.id],
    )).rows;
    return { items: rows.map(toDispute) };
  });

  // ─── Avis (uniquement après une location réelle) ─────────────────────────
  app.post('/reviews', async (req, reply) => {
    const u = await activeUser(req);
    const body = z.object({ bookingId: Uuid, rating: z.number().int().min(1).max(5), comment: Text(1000, 3) }).strict().parse(req.body);
    const id = await tx(async (c) => {
      const b = await loadBooking(c, body.bookingId, u);
      if (b.renter_id !== u.id) throw forbidden('Seul le locataire peut évaluer cette location');
      if (!['checked_out', 'completed'].includes(b.status)) throw new AppError('REVIEW_TOO_EARLY', 'Vous pourrez laisser un avis après la restitution du véhicule', 409);
      const row = (await c.query(
        'INSERT INTO reviews (booking_id, vehicle_id, author_id, rating, comment) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [b.id, b.vehicle_id, u.id, body.rating, body.comment],
      )).rows[0];
      await c.query('UPDATE vehicles SET rating = (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE vehicle_id = $1) WHERE id = $1', [b.vehicle_id]);
      return row.id as string;
    });
    const row = (await pool.query(
      'SELECT r.*, u.full_name AS author_name, u.segment AS author_segment FROM reviews r JOIN users u ON u.id = r.author_id WHERE r.id = $1', [id],
    )).rows[0];
    return reply.status(201).send(toReview(row));
  });

  // ─── Téléversement des photos (états des lieux, annonces, pièces KYC) ────
  app.post('/uploads', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    await activeUser(req);
    const file = await req.file();
    if (!file) throw new AppError('NO_FILE', 'Aucun fichier reçu', 400);
    const buf = await file.toBuffer();
    if (file.file.truncated) throw new AppError('FILE_TOO_LARGE', 'Image trop lourde (5 Mo maximum)', 413);
    const kind = MAGIC.find((m) => m.test(buf));
    if (!kind) throw new AppError('UNSUPPORTED_FILE', 'Formats acceptés : JPEG, PNG ou WebP', 415);
    const name = `${randomBytes(16).toString('hex')}.${kind.ext}`;
    await fs.promises.writeFile(path.join(config.uploadDir, name), buf, { mode: 0o640 });
    return reply.status(201).send({ url: `/uploads/${name}`, size: buf.length, mimeType: kind.mime });
  });
}

/** Les fichiers téléversés sont servis hors du préfixe /api/v1 (noms aléatoires de 128 bits, non devinables). */
export async function uploadsStatic(app: FastifyInstance) {
  app.get('/uploads/:name', async (req, reply) => {
    const { name } = z.object({ name: z.string().regex(/^[a-f0-9]{32}\.(jpg|png|webp)$/) }).parse(req.params);
    const file = path.join(config.uploadDir, name);
    if (!fs.existsSync(file)) throw notFound('Fichier');
    const mime = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    return reply.type(mime).header('Cache-Control', 'private, max-age=86400').send(fs.createReadStream(file));
  });
}
