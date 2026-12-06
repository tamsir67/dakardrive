import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import type { Db } from '../db/pool.ts';
import { pool, tx } from '../db/pool.ts';
import { evaluatePosition } from '../domain/geofence.ts';
import { loadSettings } from '../domain/settings.ts';
import { activeUser, currentUser, FLEET_ROLES, requireRole } from '../lib/auth.ts';
import { AppError, forbidden, notFound } from '../lib/errors.ts';
import { toAlert, toVehicle } from '../lib/mappers.ts';
import { audit, notify } from '../lib/support.ts';
import { IdParams, Text, Uuid } from '../lib/validation.ts';
import { VEHICLE_SELECT } from './catalog.ts';

const ALERT_SELECT = `
  SELECT a.*, v.brand || ' ' || v.model || ' (' || v.plate_number || ')' AS vehicle_title, v.owner_id
  FROM gps_alerts a JOIN vehicles v ON v.id = a.vehicle_id`;

const Position = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/**
 * Traite une position GPS : mise à jour du véhicule, évaluation du géorepérage, création d'alertes
 * (une seule alerte ouverte par type et par véhicule, pour éviter le spam de SMS).
 */
export async function processPosition(c: Db, vehicleId: string, lat: number, lng: number, speedKmh: number) {
  const s = await loadSettings(c);
  const v = (await c.query(
    `UPDATE vehicles SET lat = $1, lng = $2, speed_kmh = $3, last_seen_at = now(), updated_at = now()
     WHERE id = $4 RETURNING id, owner_id, brand, model, plate_number`,
    [lat, lng, Math.round(speedKmh), vehicleId],
  )).rows[0];
  if (!v) throw notFound('Véhicule');
  const geo = evaluatePosition(lat, lng, s.borderAlertRadiusKm);
  const raised: string[] = [];
  const raise = async (type: string, severity: string, zoneName: string | null) => {
    const open = (await c.query('SELECT 1 FROM gps_alerts WHERE vehicle_id = $1 AND alert_type = $2 AND NOT resolved', [v.id, type])).rowCount;
    if (open) return;
    await c.query('INSERT INTO gps_alerts (vehicle_id, alert_type, severity, zone_name, lat, lng) VALUES ($1,$2,$3,$4,$5,$6)', [v.id, type, severity, zoneName, lat, lng]);
    raised.push(type);
    const owner = (await c.query('SELECT phone_e164 FROM users WHERE id = $1', [v.owner_id])).rows[0];
    if (owner?.phone_e164) {
      await notify(c, { userId: v.owner_id, channel: 'WhatsApp', recipient: owner.phone_e164, category: 'gps',
        message: `DakarDrive ALERTE ${severity === 'critical' ? 'CRITIQUE' : ''} : ${v.brand} ${v.model} (${v.plate_number}) — ${type === 'BORDER_PROXIMITY' ? `à ${geo.nearestBorder.distanceKm} km de ${geo.nearestBorder.name}` : type === 'ZONE_EXIT' ? 'sortie de la zone autorisée' : `vitesse ${Math.round(speedKmh)} km/h`}.` });
    }
  };
  if (geo.borderWarning) await raise('BORDER_PROXIMITY', 'critical', `${geo.nearestBorder.name} (${geo.nearestBorder.distanceKm} km)`);
  else if (!geo.inAuthorizedZone) await raise('ZONE_EXIT', 'warning', 'Hors zone autorisée');
  if (speedKmh > s.overspeedKmh) await raise('OVERSPEED', 'warning', `${Math.round(speedKmh)} km/h (limite ${s.overspeedKmh})`);
  return { geofence: geo, alertsRaised: raised };
}

async function loadOwnedVehicle(id: string, userId: string, admin: boolean) {
  const v = (await pool.query('SELECT * FROM vehicles WHERE id = $1 AND deleted_at IS NULL', [id])).rows[0];
  if (!v) throw notFound('Véhicule');
  if (!admin && v.owner_id !== userId) throw forbidden();
  return v;
}

export default async function gpsRoutes(app: FastifyInstance) {
  app.get('/gps/vehicles', async (req) => {
    const u = await currentUser(req);
    requireRole(u, ...FLEET_ROLES, 'admin');
    const rows = u.role === 'admin'
      ? (await pool.query(`${VEHICLE_SELECT} WHERE v.deleted_at IS NULL AND v.gps_active ORDER BY v.brand`)).rows
      : (await pool.query(`${VEHICLE_SELECT} WHERE v.deleted_at IS NULL AND v.owner_id = $1 ORDER BY v.brand`, [u.id])).rows;
    return { items: rows.map((r) => toVehicle(r, { includePrivate: true })) };
  });

  app.get('/gps/alerts', async (req) => {
    const u = await currentUser(req);
    const { includeResolved } = z.object({ includeResolved: z.stringbool().default(false) }).parse(req.query);
    const where: string[] = [];
    const values: unknown[] = [];
    if (u.role !== 'admin') { values.push(u.id); where.push('v.owner_id = $1'); }
    if (!includeResolved) where.push('NOT a.resolved');
    const rows = (await pool.query(
      `${ALERT_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY a.resolved, a.created_at DESC LIMIT 200`,
      values,
    )).rows;
    return { items: rows.map(toAlert) };
  });

  app.post('/gps/alerts/:id/resolve', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const a = (await pool.query(`${ALERT_SELECT} WHERE a.id = $1`, [id])).rows[0];
    if (!a) throw notFound('Alerte');
    if (u.role !== 'admin' && a.owner_id !== u.id) throw forbidden();
    await pool.query('UPDATE gps_alerts SET resolved = true, resolved_by = $1, resolved_at = now() WHERE id = $2', [u.id, id]);
    await audit(pool, req, u.id, 'gps_alert.resolved', 'gps_alert', id);
    return toAlert({ ...a, resolved: true });
  });

  app.post('/gps/geofence-check', async (req) => {
    await currentUser(req);
    const p = Position.parse(req.body);
    const s = await loadSettings(pool);
    return evaluatePosition(p.lat, p.lng, s.borderAlertRadiusKm);
  });

  /**
   * Immobilisation à distance. Par sécurité routière, la coupure moteur n'est autorisée qu'à l'arrêt
   * (vitesse ≤ 5 km/h) : on ne coupe jamais le moteur d'un véhicule en mouvement.
   */
  app.post('/vehicles/:id/immobilization', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const body = z.object({ immobilized: z.boolean(), reason: Text(300).optional() }).strict().parse(req.body);
    const v = await loadOwnedVehicle(id, u.id, u.role === 'admin');
    if (u.role !== 'admin') requireRole(u, ...FLEET_ROLES);
    if (body.immobilized && v.speed_kmh > 5) {
      throw new AppError('VEHICLE_MOVING', `Véhicule en mouvement (${v.speed_kmh} km/h) : l'immobilisation n'est possible qu'à l'arrêt. Contactez le locataire ou les autorités.`, 409);
    }
    await tx(async (c) => {
      await c.query('UPDATE vehicles SET immobilized = $1, updated_at = now() WHERE id = $2', [body.immobilized, id]);
      if (body.immobilized) {
        await c.query("INSERT INTO gps_alerts (vehicle_id, alert_type, severity, zone_name, lat, lng) VALUES ($1, 'IMMOBILIZED', 'info', $2, $3, $4)",
          [id, body.reason ?? 'Immobilisation à distance', v.lat ?? 0, v.lng ?? 0]);
      }
      await audit(c, req, u.id, body.immobilized ? 'vehicle.immobilized' : 'vehicle.released', 'vehicle', id, { reason: body.reason });
    });
    return toVehicle((await pool.query(`${VEHICLE_SELECT} WHERE v.id = $1`, [id])).rows[0], { includePrivate: true });
  });

  /** Réception des positions des boîtiers GPS (clé d'API du fournisseur télématique). */
  app.post('/telematics/positions', async (req) => {
    const key = String(req.headers['x-api-key'] ?? '');
    const expected = Buffer.from(config.telematicsApiKey);
    if (key.length !== expected.length || !timingSafeEqual(Buffer.from(key), expected)) throw new AppError('UNAUTHENTICATED', 'Clé d\'API invalide', 401);
    const body = Position.extend({
      plateNumber: z.string().max(16).optional(),
      vehicleId: Uuid.optional(),
      speedKmh: z.number().min(0).max(300).default(0),
    }).refine((b) => b.plateNumber || b.vehicleId, 'plateNumber ou vehicleId requis').parse(req.body);
    const v = (await pool.query('SELECT id FROM vehicles WHERE (id::text = $1 OR plate_number = $2) AND deleted_at IS NULL',
      [body.vehicleId ?? '', body.plateNumber ?? ''])).rows[0];
    if (!v) throw notFound('Véhicule');
    return tx((c) => processPosition(c, v.id, body.lat, body.lng, body.speedKmh));
  });

  /** Démonstration (administrateur, DEMO_TOOLS=true) : simule un trajet vers la frontière ou un retour à Dakar. */
  app.post('/admin/gps/simulate', async (req) => {
    if (!config.demoTools) throw notFound('Route');
    const u = await activeUser(req);
    requireRole(u, 'admin');
    const body = z.object({ vehicleId: Uuid, scenario: z.enum(['border', 'zone_exit', 'overspeed', 'home']) }).parse(req.body);
    const pos = {
      border: { lat: 13.715, lng: -16.421, speed: 94 },
      zone_exit: { lat: 15.2, lng: -16.2, speed: 80 },
      overspeed: { lat: 14.72, lng: -17.2, speed: 138 },
      home: { lat: 14.7167, lng: -17.4677, speed: 0 },
    }[body.scenario];
    return tx((c) => processPosition(c, body.vehicleId, pos.lat, pos.lng, pos.speed));
  });
}
