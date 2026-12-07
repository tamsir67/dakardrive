import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import { after, before, describe, it } from 'node:test';
import YAML from 'yaml';
import { auth, config, DEMO, isoDay, login, makeApp, multipart, PNG_1PX, pool, resetDatabase } from './helpers.ts';

type App = Awaited<ReturnType<typeof makeApp>>;
let app: App;
const tokens = { admin: '', renter: '', agency: '', mechanic: '', blacklisted: '' };

before(async () => {
  await resetDatabase();
  app = await makeApp();
  for (const k of ['admin', 'renter', 'agency', 'mechanic', 'blacklisted'] as const) tokens[k] = (await login(app, DEMO[k])).token;
});
after(async () => {
  await app.close();
  await pool.end();
});

const get = (url: string, token?: string) => app.inject({ method: 'GET', url, headers: token ? auth(token) : {} });
const post = (url: string, payload: unknown, token?: string) => app.inject({ method: 'POST', url, payload: payload as object, headers: token ? auth(token) : {} });
const patch = (url: string, payload: unknown, token?: string) => app.inject({ method: 'PATCH', url, payload: payload as object, headers: token ? auth(token) : {} });

async function uploadPhotos(token: string, n = 6) {
  const urls: string[] = [];
  for (let i = 0; i < n; i++) {
    const m = multipart(PNG_1PX, `angle-${i}.png`, 'image/png');
    const r = await app.inject({ method: 'POST', url: '/api/v1/uploads', headers: { ...auth(token), ...m.headers }, payload: m.payload });
    assert.equal(r.statusCode, 201, r.body);
    urls.push(r.json().url);
  }
  return urls;
}
const SIGNATURE = `data:image/png;base64,${PNG_1PX.toString('base64')}`;

describe('Catalogue public', () => {
  it('santé de l\'API', async () => {
    const r = await get('/api/v1/health');
    assert.equal(r.statusCode, 200);
    assert.equal(r.json().database, 'up');
  });

  it('ne divulgue ni plaque ni position GPS dans le catalogue public', async () => {
    const r = await get('/api/v1/vehicles');
    assert.equal(r.statusCode, 200);
    const items = r.json().items as Record<string, unknown>[];
    assert.ok(items.length >= 5);
    for (const v of items) {
      assert.equal(v.plateNumber, undefined);
      assert.equal(v.lat, undefined);
    }
  });

  it('le jeu de démonstration propose des véhicules dans chaque ville et chaque catégorie', async () => {
    const r = await get('/api/v1/vehicles?limit=100');
    const items = r.json().items as { city: string; category: string }[];
    assert.ok(r.json().total >= 20);
    for (const city of ['Dakar', 'AIBD', 'Saly', 'Petite Côte', 'Thiès', 'Saint-Louis']) {
      assert.ok(items.some((v) => v.city === city), `aucun véhicule à ${city}`);
    }
    for (const cat of ['SUV 4x4', 'Berline', 'Citadine', 'Van', 'Utilitaire']) {
      assert.ok(items.some((v) => v.category === cat), `aucun véhicule de catégorie ${cat}`);
    }
    // Chaque véhicule de démonstration a un visuel, présent dans le site (variante mobile 640 px comprise).
    for (const v of items as unknown as { imageUrl: string | null }[]) {
      assert.ok(v.imageUrl, 'véhicule sans visuel');
      for (const f of [v.imageUrl, v.imageUrl.replace(/\.webp$/, '-640.webp')]) {
        assert.ok(existsSync(new URL(`../../frontend/public${f}`, import.meta.url)), `fichier manquant : ${f}`);
      }
    }
  });

  it('filtre par ville, prix et disponibilité (exclut les véhicules déjà réservés)', async () => {
    const r = await get('/api/v1/vehicles?city=Dakar&maxDailyRate=50000');
    assert.ok(r.json().items.every((v: { city: string; dailyRateFcfa: number }) => v.city === 'Dakar' && v.dailyRateFcfa <= 50000));
    const busy = await get(`/api/v1/vehicles?startDate=${isoDay(0)}&endDate=${isoDay(2)}`);
    assert.ok(!busy.json().items.some((v: { id: string }) => v.id === DEMO.vehicleTucson));
  });

  it('la recherche texte est protégée contre l\'injection SQL', async () => {
    const r = await get(`/api/v1/vehicles?q=${encodeURIComponent("' OR 1=1; DROP TABLE users; --")}`);
    assert.equal(r.statusCode, 200);
    assert.equal(r.json().total, 0);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n > 0, true);
  });

  it('expose la configuration Sénégal (XOF, Wave, Orange Money)', async () => {
    const r = (await get('/api/v1/config')).json();
    assert.equal(r.currency, 'XOF');
    assert.deepEqual(r.paymentMethods.slice(0, 2).map((m: { id: string }) => m.id), ['wave', 'orange_money']);
  });
});

describe('Authentification', () => {
  it('crée un compte par OTP et exige le consentement CDP pour compléter le profil', async () => {
    const s = await login(app, '78 555 44 33');
    assert.equal(s.isNewUser, true);
    const me = (await get('/api/v1/me', s.token)).json();
    assert.equal(me.phone, '+221785554433');
    assert.equal(me.profileComplete, false);
    const refused = await patch('/api/v1/me', { fullName: 'Aminata Sow' }, s.token);
    assert.equal(refused.statusCode, 400);
    assert.equal(refused.json().error.code, 'CONSENT_REQUIRED');
    const ok = await patch('/api/v1/me', { fullName: 'Aminata Sow', acceptPrivacyPolicy: true, role: 'owner' }, s.token);
    assert.equal(ok.statusCode, 200, ok.body);
    assert.equal(ok.json().profileComplete, true);
  });

  it('refuse l\'auto-promotion administrateur', async () => {
    const r = await patch('/api/v1/me', { role: 'admin' }, tokens.renter);
    assert.equal(r.statusCode, 400);
  });

  it('bloque le code OTP après 5 essais erronés', async () => {
    const phone = '+221701112233';
    await post('/api/v1/auth/otp/request', { phone });
    for (let i = 0; i < 5; i++) assert.equal((await post('/api/v1/auth/otp/verify', { phone, code: '000000' })).statusCode, 401);
    assert.equal((await post('/api/v1/auth/otp/verify', { phone, code: '000000' })).json().error.code, 'OTP_LOCKED');
  });

  it('renouvelle la session par cookie httpOnly avec rotation, et refuse une origine inconnue', async () => {
    const s = await login(app, DEMO.renter);
    const cookie = { cookie: `dd_refresh=${s.refresh}` };
    const evil = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { ...cookie, origin: 'https://pirate.example' } });
    assert.equal(evil.statusCode, 403);
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { ...cookie, origin: 'http://localhost:5173' } });
    assert.equal(r.statusCode, 200, r.body);
    assert.ok(r.json().accessToken);
    const reuse = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: cookie });
    assert.equal(reuse.statusCode, 401, 'un jeton déjà utilisé doit être refusé');
  });

  it('rejette les jetons falsifiés', async () => {
    const r = await get('/api/v1/me', 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.');
    assert.equal(r.statusCode, 401);
  });
});

describe('Contrôle d\'accès', () => {
  it('un locataire n\'accède pas au back-office', async () => {
    assert.equal((await get('/api/v1/admin/users', tokens.renter)).statusCode, 403);
    assert.equal((await get('/api/v1/admin/users')).statusCode, 401);
  });
  it('un compte suspendu ne peut rien écrire', async () => {
    const r = await post('/api/v1/bookings/quote', {}, tokens.blacklisted);
    assert.equal(r.statusCode, 400); // devis public : validation
    const b = await post('/api/v1/bookings', { vehicleId: DEMO.vehiclePeugeot, startDate: isoDay(30), endDate: isoDay(32), paymentMethod: 'wave' }, tokens.blacklisted);
    assert.equal(b.statusCode, 403);
    assert.equal(b.json().error.code, 'ACCOUNT_BLOCKED');
  });
  it('une réservation est invisible pour un tiers (404)', async () => {
    assert.equal((await get(`/api/v1/bookings/${DEMO.bookingActive}`, tokens.mechanic)).statusCode, 404);
    assert.equal((await get(`/api/v1/bookings/${DEMO.bookingActive}`, tokens.renter)).statusCode, 200);
  });
  it('un compte non vérifié (KYC) ne peut pas réserver', async () => {
    const s = await login(app, '+221765550000');
    await patch('/api/v1/me', { fullName: 'Nouveau Client', acceptPrivacyPolicy: true }, s.token);
    const r = await post('/api/v1/bookings', { vehicleId: DEMO.vehiclePeugeot, startDate: isoDay(30), endDate: isoDay(32), paymentMethod: 'wave' }, s.token);
    assert.equal(r.json().error.code, 'KYC_REQUIRED');
  });
});

describe('Parcours complet de location', () => {
  let bookingId = '';

  it('le prix est calculé par le serveur : un montant envoyé par le client est refusé', async () => {
    const r = await post('/api/v1/bookings', {
      vehicleId: DEMO.vehiclePeugeot, startDate: isoDay(1), endDate: isoDay(3), paymentMethod: 'wave', totalFcfa: 1,
    }, tokens.renter);
    assert.equal(r.statusCode, 400);
  });

  it('réservation instantanée, paiement intégral imposé à moins de 48 h', async () => {
    const r = await post('/api/v1/bookings', {
      vehicleId: DEMO.vehiclePeugeot, startDate: isoDay(1), endDate: isoDay(3), paymentMethod: 'wave',
      deliveryMode: 'Dakar Domicile/Hôtel', insuranceTier: 'Tous Risques DakarDrive', paymentPlan: 'advance',
    }, tokens.renter);
    assert.equal(r.statusCode, 201, r.body);
    const { booking, quote } = r.json();
    bookingId = booking.id;
    assert.equal(booking.status, 'pending_payment');
    assert.match(booking.reference, /^DD-[A-Z2-9]{6}$/);
    assert.equal(quote.fullPaymentRequired, true);
    assert.equal(booking.totalFcfa, 2 * 48000 + 7500 + 2 * 8500);
    assert.equal(booking.commissionFcfa, undefined, 'la commission n\'est pas montrée au locataire');
  });

  it('refuse une double réservation sur des dates qui se chevauchent', async () => {
    const s = await login(app, DEMO.agency);
    const r = await post('/api/v1/bookings', { vehicleId: DEMO.vehiclePeugeot, startDate: isoDay(2), endDate: isoDay(4), paymentMethod: 'wave', withDriver: true }, s.token);
    assert.equal(r.statusCode, 409);
    assert.equal(r.json().error.code, 'VEHICLE_UNAVAILABLE');
  });

  it('paiement Wave (bac à sable) idempotent puis confirmation', async () => {
    const p1 = await post(`/api/v1/bookings/${bookingId}/payments`, {}, tokens.renter);
    assert.equal(p1.statusCode, 201, p1.body);
    const p2 = await post(`/api/v1/bookings/${bookingId}/payments`, {}, tokens.renter);
    assert.equal(p2.json().payment.id, p1.json().payment.id, 'double clic : même demande de paiement');
    assert.equal(p1.json().payment.provider, 'wave');
    const c = await post(`/api/v1/payments/${p1.json().payment.id}/sandbox-confirm`, {}, tokens.renter);
    assert.equal(c.statusCode, 200, c.body);
    const b = (await get(`/api/v1/bookings/${bookingId}`, tokens.renter)).json();
    assert.equal(b.status, 'confirmed');
    assert.equal(b.paidFcfa, b.totalFcfa);
    assert.equal(b.depositStatus, 'held');
  });

  it('refuse les fichiers qui ne sont pas des images', async () => {
    const m = multipart(Buffer.from('<?php echo 1; ?>'), 'photo.jpg', 'image/jpeg');
    const r = await app.inject({ method: 'POST', url: '/api/v1/uploads', headers: { ...auth(tokens.renter), ...m.headers }, payload: m.payload });
    assert.equal(r.statusCode, 415);
  });

  it('état des lieux de départ puis de retour, avec contrôle du kilométrage', async () => {
    const photos = await uploadPhotos(tokens.renter);
    const ci = await post(`/api/v1/bookings/${bookingId}/check-in`, { mileageKm: 64300, fuelLevelPct: 100, photoUrls: photos, signatureData: SIGNATURE, geoLat: 14.67, geoLng: -17.43 }, tokens.renter);
    assert.equal(ci.statusCode, 200, ci.body);
    assert.equal(ci.json().status, 'active');
    const bad = await post(`/api/v1/bookings/${bookingId}/check-out`, { mileageKm: 64000, fuelLevelPct: 80, photoUrls: photos, signatureData: SIGNATURE }, tokens.renter);
    assert.equal(bad.json().error.code, 'INVALID_MILEAGE');
    const co = await post(`/api/v1/bookings/${bookingId}/check-out`, { mileageKm: 64720, fuelLevelPct: 75, photoUrls: photos, signatureData: SIGNATURE }, tokens.renter);
    assert.equal(co.statusCode, 200, co.body);
    assert.equal(co.json().booking.status, 'checked_out');
    assert.equal(co.json().summary.drivenKm, 420);
    assert.equal(co.json().summary.extraKm, 20);
  });

  it('avis réservé au locataire après la restitution, un seul par location', async () => {
    const r = await post('/api/v1/reviews', { bookingId, rating: 5, comment: 'Très bon véhicule, propriétaire ponctuel.' }, tokens.renter);
    assert.equal(r.statusCode, 201, r.body);
    assert.equal((await post('/api/v1/reviews', { bookingId, rating: 1, comment: 'Doublon' }, tokens.renter)).statusCode, 409);
  });

  it('litige puis arbitrage : retenue plafonnée à la caution', async () => {
    const d = await post('/api/v1/disputes', { bookingId, category: 'Dégradation carrosserie', description: 'Rayure profonde sur la portière arrière gauche.', claimedAmountFcfa: 45000 }, (await login(app, '+221776001122')).token);
    assert.equal(d.statusCode, 201, d.body);
    const tooMuch = await patch(`/api/v1/admin/disputes/${d.json().id}`, { status: 'resolved_deducted', approvedDeductionFcfa: 9_999_999, note: 'Test plafond' }, tokens.admin);
    assert.equal(tooMuch.statusCode, 400);
    const ok = await patch(`/api/v1/admin/disputes/${d.json().id}`, { status: 'resolved_deducted', approvedDeductionFcfa: 45000, note: 'Devis carrossier Sicap validé.' }, tokens.admin);
    assert.equal(ok.statusCode, 200, ok.body);
    const b = (await get(`/api/v1/bookings/${bookingId}`, tokens.renter)).json();
    assert.equal(b.status, 'completed');
    assert.equal(b.depositStatus, 'partial_deduction');
    assert.equal(b.depositDeductedFcfa, 45000);
  });
});

describe('Demande de réservation (sans réservation instantanée)', () => {
  it('le propriétaire accepte, le locataire paie l\'acompte par Orange Money via webhook signé', async () => {
    const r = await post('/api/v1/bookings', { vehicleId: DEMO.vehicleDuster, startDate: isoDay(20), endDate: isoDay(25), paymentMethod: 'orange_money', deliveryMode: 'Saly Petite Côte' }, tokens.renter);
    assert.equal(r.statusCode, 201, r.body);
    const id = r.json().booking.id;
    assert.equal(r.json().booking.status, 'pending_approval');
    assert.equal((await post(`/api/v1/bookings/${id}/payments`, {}, tokens.renter)).statusCode, 409);
    const owner = await login(app, '+221776005566');
    assert.equal((await post(`/api/v1/bookings/${id}/accept`, {}, tokens.renter)).statusCode, 403, 'le locataire ne peut pas accepter');
    assert.equal((await post(`/api/v1/bookings/${id}/accept`, {}, owner.token)).json().status, 'pending_payment');
    const p = (await post(`/api/v1/bookings/${id}/payments`, {}, tokens.renter)).json();
    assert.equal(p.instructions.ussdCode, '#144#');
    assert.equal(p.payment.purpose, 'advance');

    const payload = JSON.stringify({ reference: p.payment.reference, status: 'succeeded' });
    const badSig = await app.inject({ method: 'POST', url: '/api/v1/payments/webhooks/orange_money', payload, headers: { 'content-type': 'application/json', 'x-dakardrive-signature': 'faux' } });
    assert.equal(badSig.statusCode, 401);
    const sig = createHmac('sha256', config.paymentWebhookSecret).update(payload).digest('hex');
    for (let i = 0; i < 2; i++) {
      const w = await app.inject({ method: 'POST', url: '/api/v1/payments/webhooks/orange_money', payload, headers: { 'content-type': 'application/json', 'x-dakardrive-signature': sig } });
      assert.equal(w.statusCode, 200, w.body);
    }
    const b = (await get(`/api/v1/bookings/${id}`, tokens.renter)).json();
    assert.equal(b.status, 'confirmed');
    assert.equal(b.paidFcfa, b.dueNowFcfa, 'webhook rejoué : crédité une seule fois');

    const cancel = await post(`/api/v1/bookings/${id}/cancel`, { reason: 'Changement de programme' }, tokens.renter);
    assert.equal(cancel.statusCode, 200);
    assert.equal(cancel.json().refundFcfa, b.paidFcfa, 'annulation gratuite à plus de 48 h');
  });

  it('plafonne le paiement en espèces', async () => {
    const r = await post('/api/v1/bookings', { vehicleId: DEMO.vehiclePrado, startDate: isoDay(40), endDate: isoDay(50), paymentMethod: 'cash', paymentPlan: 'full' }, tokens.renter);
    assert.equal(r.json().error.code, 'CASH_CAP_EXCEEDED');
  });
});

describe('GPS et sécurité de la flotte', () => {
  it('position près de Karang : alerte critique créée une seule fois', async () => {
    const send = () => app.inject({ method: 'POST', url: '/api/v1/telematics/positions', headers: { 'x-api-key': config.telematicsApiKey }, payload: { plateNumber: 'DK-2468-BM', lat: 13.715, lng: -16.421, speedKmh: 40 } });
    const r = await send();
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(r.json().alertsRaised, ['BORDER_PROXIMITY']);
    assert.deepEqual((await send()).json().alertsRaised, []);
  });
  it('refuse une clé télématique invalide', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/telematics/positions', headers: { 'x-api-key': 'nope' }, payload: { plateNumber: 'DK-2468-BM', lat: 14, lng: -17 } });
    assert.equal(r.statusCode, 401);
  });
  it('n\'immobilise jamais un véhicule en mouvement', async () => {
    const r = await post(`/api/v1/vehicles/${DEMO.vehicleHiace}/immobilization`, { immobilized: true }, tokens.agency);
    assert.equal(r.statusCode, 409);
    assert.equal(r.json().error.code, 'VEHICLE_MOVING');
    const other = await post(`/api/v1/vehicles/${DEMO.vehicleTucson}/immobilization`, { immobilized: true }, tokens.agency);
    assert.equal(other.statusCode, 403, 'pas le propriétaire');
  });
  it('un propriétaire ne voit que les alertes de sa flotte', async () => {
    const items = (await get('/api/v1/gps/alerts', tokens.agency)).json().items as { vehicleId: string }[];
    assert.ok(items.every((a) => [DEMO.vehiclePrado, DEMO.vehicleHiace].includes(a.vehicleId)));
  });
});

describe('Back-office', () => {
  it('commission bornée entre 15 et 20 %', async () => {
    assert.equal((await patch('/api/v1/admin/settings', { commissionRatePct: 25 }, tokens.admin)).statusCode, 400);
    const ok = await patch('/api/v1/admin/settings', { commissionRatePct: 18 }, tokens.admin);
    assert.equal(ok.json().commissionRatePct, 18);
  });
  it('file d\'inspection réservée aux mécaniciens, avec la grille en 12 points', async () => {
    assert.equal((await get('/api/v1/inspections/queue', tokens.renter)).statusCode, 403);
    const r = (await get('/api/v1/inspections/queue', tokens.mechanic)).json();
    assert.equal(r.checklistItems.length, 12);
    assert.ok(r.items.length > 0 && typeof r.items[0].plateNumber === 'string');
  });
  it('inspection mécanique : APTE incompatible avec un point non conforme', async () => {
    const checklist = { 'Freinage (plaquettes, disques, liquide)': false };
    const r = await post('/api/v1/inspections', { vehicleId: DEMO.vehicleHiace, type: 'pre_rental', mileageKm: 81500, aptitude: 'APTE', checklist }, tokens.mechanic);
    assert.equal(r.json().error.code, 'CHECKLIST_INCONSISTENT');
    const ok = await post('/api/v1/inspections', { vehicleId: DEMO.vehicleHiace, type: 'pre_rental', mileageKm: 81500, aptitude: 'INAPTE_IMMOBILISE', checklist, defectsSummary: 'Disques usés' }, tokens.mechanic);
    assert.equal(ok.statusCode, 201, ok.body);
    assert.equal((await get(`/api/v1/vehicles/${DEMO.vehicleHiace}`)).statusCode, 404, 'véhicule inapte retiré du catalogue');
  });
  it('suspension d\'un utilisateur : sessions révoquées et action tracée', async () => {
    const s = await login(app, '+221781230000');
    const me = (await get('/api/v1/me', s.token)).json();
    const r = await patch(`/api/v1/admin/users/${me.id}`, { isBlacklisted: true }, tokens.admin);
    assert.equal(r.statusCode, 200);
    const refresh = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { cookie: `dd_refresh=${s.refresh}` } });
    assert.equal(refresh.statusCode, 401);
    const logs = (await get('/api/v1/admin/audit-logs', tokens.admin)).json().items as { action: string }[];
    assert.ok(logs.some((l) => l.action === 'user.updated'));
  });
});

describe('RGPD sénégalais (loi 2008-12)', () => {
  it('export puis suppression (anonymisation) du compte', async () => {
    const s = await login(app, '+221779998877');
    await patch('/api/v1/me', { fullName: 'Client Temporaire', acceptPrivacyPolicy: true }, s.token);
    const exp = await get('/api/v1/me/export', s.token);
    assert.equal(exp.statusCode, 200);
    assert.equal(exp.json().profile.fullName, 'Client Temporaire');
    const del = await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: auth(s.token) });
    assert.equal(del.statusCode, 204);
    const row = (await pool.query("SELECT phone_e164, full_name FROM users WHERE full_name = 'Compte supprimé' AND deleted_at IS NOT NULL")).rows;
    assert.ok(row.length >= 1 && row.every((r) => r.phone_e164 === null));
    assert.equal((await get('/api/v1/me', s.token)).statusCode, 401);
  });
  it('refuse la suppression avec une location en cours', async () => {
    const r = await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: auth(tokens.renter) });
    assert.equal(r.statusCode, 409);
  });
});

describe('Documentation OpenAPI', () => {
  it('chaque route de l\'API est documentée dans openapi.yaml', () => {
    const spec = YAML.parse(fs.readFileSync(new URL('../openapi.yaml', import.meta.url), 'utf8'));
    const documented = new Set<string>();
    for (const [p, ops] of Object.entries(spec.paths as Record<string, Record<string, unknown>>)) {
      for (const m of Object.keys(ops)) documented.add(`${m.toUpperCase()} /api/v1${p}`);
    }
    const missing: string[] = [];
    const routes = app.printRoutes({ commonPrefix: false });
    for (const line of routes.split('\n')) {
      const m = line.match(/(\/api\/v1\/\S+) \(([^)]+)\)/);
      if (!m) continue;
      const route = m[1]!.replace(/:(\w+)/g, '{$1}');
      for (const method of m[2]!.split(', ')) {
        if (['HEAD', 'OPTIONS'].includes(method) || route.endsWith('openapi.yaml')) continue;
        if (!documented.has(`${method} ${route}`)) missing.push(`${method} ${route}`);
      }
    }
    assert.deepEqual(missing, []);
  });
});
