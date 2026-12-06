// Tests de non-régression des bogues corrigés en version 1.1 (voir CORRECTIONS.md, section « Version 1.1 »).
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { auth, config, DEMO, isoDay, login, makeApp, pool, resetDatabase } from './helpers.ts';

type App = Awaited<ReturnType<typeof makeApp>>;
let app: App;
const tokens = { admin: '', renter: '', agency: '', mechanic: '' };
const COROLLA = '10000000-0000-4000-8000-000000000005';
const COROLLA_OWNER = '+221776007788';

before(async () => {
  await resetDatabase();
  app = await makeApp();
  for (const k of ['admin', 'renter', 'agency', 'mechanic'] as const) tokens[k] = (await login(app, DEMO[k])).token;
});
after(async () => {
  await app.close();
  await pool.end();
});

const get = (url: string, token?: string) => app.inject({ method: 'GET', url, headers: token ? auth(token) : {} });
const post = (url: string, payload: unknown, token?: string) => app.inject({ method: 'POST', url, payload: payload as object, headers: token ? auth(token) : {} });
const patch = (url: string, payload: unknown, token?: string) => app.inject({ method: 'PATCH', url, payload: payload as object, headers: token ? auth(token) : {} });

async function book(vehicleId: string, start: number, end: number, extra: Record<string, unknown> = {}) {
  const r = await post('/api/v1/bookings', { vehicleId, startDate: isoDay(start), endDate: isoDay(end), paymentMethod: 'wave', ...extra }, tokens.renter);
  assert.equal(r.statusCode, 201, r.body);
  return r.json().booking as { id: string; status: string; totalFcfa: number; dueNowFcfa: number; paymentPlan: string };
}

describe('Corrections v1.1 : annonces et identité', () => {
  it('modifier le prix d\'une annonce ne remet plus à zéro ses options', async () => {
    const r = await patch(`/api/v1/vehicles/${DEMO.vehiclePrado}`, { dailyRateFcfa: 90000 }, tokens.agency);
    assert.equal(r.statusCode, 200, r.body);
    const v = r.json();
    assert.equal(v.dailyRateFcfa, 90000);
    assert.equal(v.instantBook, true);
    assert.equal(v.driverAvailable, true);
    assert.equal(v.aibdDelivery, true);
    assert.equal(v.dailyKmLimit, 250);
  });

  it('un utilisateur refusé qui renvoie ses pièces repasse en vérification', async () => {
    const s = await login(app, '+221781112233');
    assert.equal((await patch('/api/v1/me', { fullName: 'Aïssatou Diallo', acceptPrivacyPolicy: true, idDocumentNo: 'CNI-0000001' }, s.token)).statusCode, 200);
    const me = (await get('/api/v1/me', s.token)).json();
    assert.equal((await patch(`/api/v1/admin/users/${me.id}`, { kycStatus: 'rejected' }, tokens.admin)).statusCode, 200);
    const again = await patch('/api/v1/me', { idDocumentNo: 'CNI-1790199500321' }, s.token);
    assert.equal(again.json().kycStatus, 'in_review');
  });

  it('« APTE » exige les 12 points de la grille', async () => {
    const r = await post('/api/v1/inspections', {
      vehicleId: DEMO.vehicleHiace, type: 'pre_rental', mileageKm: 81500, aptitude: 'APTE', checklist: { 'Climatisation': true },
    }, tokens.mechanic);
    assert.equal(r.statusCode, 400);
    assert.equal(r.json().error.code, 'CHECKLIST_INCOMPLETE');
  });
});

describe('Corrections v1.1 : paiements', () => {
  it('deux demandes de paiement ne peuvent pas créditer deux fois la réservation', async () => {
    const b = await book(COROLLA, 30, 33, { paymentPlan: 'full' });
    const p1 = (await post(`/api/v1/bookings/${b.id}/payments`, {}, tokens.renter)).json().payment;
    const p2 = (await post(`/api/v1/bookings/${b.id}/payments`, { method: 'orange_money' }, tokens.renter)).json().payment;
    assert.notEqual(p1.id, p2.id);
    assert.equal((await post(`/api/v1/payments/${p2.id}/sandbox-confirm`, {}, tokens.renter)).statusCode, 200);
    const late = await post(`/api/v1/payments/${p1.id}/sandbox-confirm`, {}, tokens.renter);
    assert.equal(late.statusCode, 409);
    assert.equal(late.json().error.code, 'PAYMENT_NOT_APPLICABLE');
    const after = (await get(`/api/v1/bookings/${b.id}`, tokens.renter)).json();
    assert.equal(after.paidFcfa, after.totalFcfa, 'jamais plus que le total');
  });

  it('une notification d\'opérateur arrivée après l\'expiration est quand même créditée', async () => {
    const b = await book(COROLLA, 40, 42, { paymentPlan: 'full' });
    const p = (await post(`/api/v1/bookings/${b.id}/payments`, {}, tokens.renter)).json().payment;
    await pool.query("UPDATE payments SET status = 'expired', expires_at = now() - interval '1 minute' WHERE id = $1", [p.id]);
    const payload = JSON.stringify({ reference: p.reference, status: 'succeeded' });
    const sig = createHmac('sha256', config.paymentWebhookSecret).update(payload).digest('hex');
    const w = await app.inject({ method: 'POST', url: '/api/v1/payments/webhooks/wave', payload, headers: { 'content-type': 'application/json', 'x-dakardrive-signature': sig } });
    assert.equal(w.statusCode, 200, w.body);
    assert.equal((await get(`/api/v1/bookings/${b.id}`, tokens.renter)).json().status, 'confirmed');
  });

  it('réutiliser une clé d\'idempotence avec un autre moyen de paiement ne provoque plus d\'erreur', async () => {
    const b = await book(COROLLA, 50, 52, { paymentPlan: 'full' });
    const key = 'cle-test-idempotence-01';
    const p1 = await post(`/api/v1/bookings/${b.id}/payments`, { idempotencyKey: key }, tokens.renter);
    const again = await post(`/api/v1/bookings/${b.id}/payments`, { idempotencyKey: key }, tokens.renter);
    assert.equal(again.json().payment.id, p1.json().payment.id);
    const other = await post(`/api/v1/bookings/${b.id}/payments`, { idempotencyKey: key, method: 'orange_money' }, tokens.renter);
    assert.equal(other.statusCode, 201, other.body);
  });

  it('espèces : paiement intégral, demande valable jusqu\'au départ, solde exigé avant la remise des clés', async () => {
    const b = await book(COROLLA, 60, 63, { paymentMethod: 'cash', paymentPlan: 'advance' });
    assert.equal(b.paymentPlan, 'full');
    assert.equal(b.dueNowFcfa, b.totalFcfa);
    const p = (await post(`/api/v1/bookings/${b.id}/payments`, {}, tokens.renter)).json().payment;
    assert.ok(new Date(p.expiresAt).getTime() > Date.parse(`${isoDay(60)}T00:00:00Z`), 'la demande ne périme pas avant la remise des clés');
    const owner = await login(app, COROLLA_OWNER);
    assert.equal((await post(`/api/v1/payments/${p.id}/confirm-cash`, {}, owner.token)).statusCode, 200);
  });
});

describe('Corrections v1.1 : calendrier', () => {
  it('une demande sans réponse sous 12 h expire et libère les dates', async () => {
    const b = await book(DEMO.vehicleDuster, 70, 73);
    assert.equal(b.status, 'pending_approval');
    await pool.query("UPDATE bookings SET created_at = now() - interval '13 hours' WHERE id = $1", [b.id]);
    const job = await post('/api/v1/admin/jobs/release-deposits', {}, tokens.admin);
    assert.equal(job.statusCode, 200, job.body);
    assert.ok(job.json().expired >= 1);
    assert.equal((await get(`/api/v1/bookings/${b.id}`, tokens.renter)).json().status, 'cancelled');
    await book(DEMO.vehicleDuster, 70, 73);
  });

  it('un litige ouvert pendant la location bloque toujours le calendrier', async () => {
    const b = await book(COROLLA, 80, 85, { paymentPlan: 'full' });
    await pool.query("UPDATE bookings SET status = 'disputed' WHERE id = $1", [b.id]);
    const r = await post('/api/v1/bookings', { vehicleId: COROLLA, startDate: isoDay(82), endDate: isoDay(84), paymentMethod: 'wave', withDriver: true }, tokens.agency);
    assert.equal(r.json().error?.code, 'VEHICLE_UNAVAILABLE');
    assert.equal(r.statusCode, 409);
    const list = (await get(`/api/v1/vehicles?startDate=${isoDay(82)}&endDate=${isoDay(84)}`)).json().items as { id: string }[];
    assert.ok(!list.some((v) => v.id === COROLLA), 'absent du catalogue sur ces dates');
  });
});

describe('Corrections v1.1 : sécurité', () => {
  it('un en-tête X-Forwarded-For forgé ne change plus l\'adresse IP retenue', async () => {
    const phone = '+221785556677';
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: { 'x-forwarded-for': '6.6.6.6, 41.82.10.20' } });
    assert.equal(r.statusCode, 202, r.body);
    const ip = (await pool.query('SELECT host(ip) AS ip FROM otp_codes WHERE target = $1', [phone])).rows[0].ip;
    assert.equal(ip, '41.82.10.20', 'seule l\'adresse ajoutée par le relais de confiance compte');
  });
});
