import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { canTransition, nextStatus } from '../src/domain/bookingStatus.ts';
import { evaluatePosition, haversineKm } from '../src/domain/geofence.ts';
import { computeQuote, rentalDays, type QuoteInput } from '../src/domain/pricing.ts';
import { DEFAULT_SETTINGS } from '../src/domain/settings.ts';
import { signJwt, verifyJwt } from '../src/lib/jwt.ts';
import { hashPassword, verifyPassword } from '../src/lib/password.ts';
import { maskPhone, normalizePhone } from '../src/lib/phone.ts';

const base: QuoteInput = {
  dailyRateFcfa: 48000, depositFcfa: 250000, driverAvailable: true,
  startDate: '2027-01-10', endDate: '2027-01-14', deliveryMode: 'AIBD Terminal',
  withDriver: false, insuranceTier: 'Tous Risques DakarDrive', paymentPlan: 'advance',
};

describe('Tarification (FCFA)', () => {
  it('calcule la durée en jours calendaires', () => {
    assert.equal(rentalDays('2027-01-10', '2027-01-14'), 4);
    assert.throws(() => rentalDays('2027-01-10', '2027-01-10'), /postérieure/);
  });

  it('additionne location, livraison AIBD, assurance et calcule l\'acompte de 30 % arrondi à 100 FCFA', () => {
    const q = computeQuote(base, DEFAULT_SETTINGS, '2026-12-01');
    assert.equal(q.rentalSubtotalFcfa, 192000);
    assert.equal(q.deliveryFeeFcfa, 15000);
    assert.equal(q.insuranceFeeFcfa, 34000);
    assert.equal(q.totalFcfa, 241000);
    assert.equal(q.dueNowFcfa, 72300);
    assert.equal(q.balanceFcfa, 241000 - 72300);
    assert.equal(q.balanceDueDate, '2027-01-08'); // H-48
    assert.equal(q.currency, 'XOF');
  });

  it('impose le paiement intégral si le départ est dans moins de 48 h', () => {
    const q = computeQuote({ ...base, startDate: '2026-12-02', endDate: '2026-12-04' }, DEFAULT_SETTINGS, '2026-12-01');
    assert.equal(q.fullPaymentRequired, true);
    assert.equal(q.dueNowFcfa, q.totalFcfa);
    assert.equal(q.balanceDueDate, null);
  });

  it('commission 17,5 % sur la location seule ; chauffeur reversé au propriétaire', () => {
    const q = computeQuote({ ...base, withDriver: true }, DEFAULT_SETTINGS, '2026-12-01');
    assert.equal(q.driverFeeFcfa, 100000);
    assert.equal(q.commissionFcfa, 33600);
    assert.equal(q.ownerPayoutFcfa, 192000 - 33600 + 100000);
  });

  it('refuse une date de départ passée, une durée excessive et un chauffeur non proposé', () => {
    assert.throws(() => computeQuote(base, DEFAULT_SETTINGS, '2027-02-01'), /passé/);
    assert.throws(() => computeQuote({ ...base, endDate: '2027-06-01' }, DEFAULT_SETTINGS, '2026-12-01'), /maximale/);
    assert.throws(() => computeQuote({ ...base, withDriver: true, driverAvailable: false }, DEFAULT_SETTINGS, '2026-12-01'), /chauffeur/);
  });
});

describe('Géorepérage Sénégal', () => {
  it('Dakar Plateau est en zone autorisée', () => {
    const r = evaluatePosition(14.6689, -17.4342, 25);
    assert.equal(r.inAuthorizedZone, true);
    assert.equal(r.recommendedAction, 'NOMINAL');
  });
  it('à proximité de Karang (Gambie) : alerte critique', () => {
    const r = evaluatePosition(13.715, -16.421, 25);
    assert.equal(r.borderWarning, true);
    assert.match(r.nearestBorder.name, /Karang/);
    assert.equal(r.recommendedAction, 'CRITICAL_BORDER_PROXIMITY');
  });
  it('Louga (hors zones, loin des frontières) : sortie de zone', () => {
    const r = evaluatePosition(15.6144, -16.2286, 25);
    assert.equal(r.inAuthorizedZone, false);
    assert.equal(r.recommendedAction, 'WARNING_ZONE_EXIT');
  });
  it('distance Dakar – AIBD ≈ 42 km', () => {
    const d = haversineKm(14.7167, -17.4677, 14.6708, -17.0731);
    assert.ok(d > 40 && d < 45, String(d));
  });
});

describe('Cycle de vie d\'une réservation', () => {
  it('suit le parcours nominal', () => {
    let s = nextStatus('pending_approval', 'owner_accept');
    s = nextStatus(s, 'payment_succeeded');
    s = nextStatus(s, 'check_in');
    s = nextStatus(s, 'check_out');
    s = nextStatus(s, 'deposit_settled');
    assert.equal(s, 'completed');
  });
  it('interdit les transitions illégales', () => {
    assert.throws(() => nextStatus('pending_payment', 'check_in'), /impossible/);
    assert.throws(() => nextStatus('completed', 'cancel'), /impossible/);
    assert.equal(canTransition('active', 'cancel'), false);
  });
});

describe('Téléphones sénégalais', () => {
  it('normalise les formats courants vers +221', () => {
    assert.equal(normalizePhone('77 123 45 67'), '+221771234567');
    assert.equal(normalizePhone('+221 76-312-09-45'), '+221763120945');
    assert.equal(normalizePhone('\u202A773339565\u202C'), '+221773339565');
    assert.equal(normalizePhone('\u200E+221\u00A077 333 95 65'), '+221773339565');
    assert.equal(normalizePhone('00221 33 820 00 00'), '+221338200000');
    assert.equal(normalizePhone('+33 6 42 88 19 20'), '+33642881920'); // diaspora
  });
  it('rejette les numéros sénégalais invalides', () => {
    assert.equal(normalizePhone('+221 12 345 67 89'), null);
    assert.equal(normalizePhone('12345'), null);
    assert.equal(normalizePhone('77 123 45'), null);
  });
  it('masque le numéro pour les tiers', () => {
    assert.equal(maskPhone('+221771234567'), '+22177•••••67');
  });
});

describe('Sécurité : JWT et mots de passe', () => {
  const secret = 'x'.repeat(40);
  it('accepte un jeton valide et rejette un jeton modifié', () => {
    const t = signJwt({ sub: 'u1', role: 'renter' }, secret, 60);
    assert.equal(verifyJwt(t, secret)?.sub, 'u1');
    const [h, , s] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'u1', role: 'admin', iat: 0, exp: 9e9 })).toString('base64url');
    assert.equal(verifyJwt(`${h}.${forged}.${s}`, secret), null);
    assert.equal(verifyJwt(t, 'y'.repeat(40)), null);
  });
  it('rejette alg=none et les jetons expirés', () => {
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"a","role":"admin","exp":9999999999}').toString('base64url')}.`;
    assert.equal(verifyJwt(none, secret), null);
    const head = Buffer.from('{"alg":"HS256"}').toString('base64url');
    const body = Buffer.from('{"sub":"a","role":"renter","iat":0,"exp":1}').toString('base64url');
    const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
    assert.equal(verifyJwt(`${head}.${body}.${sig}`, secret), null);
  });
  it('hache les mots de passe avec scrypt (sel aléatoire)', async () => {
    const h1 = await hashPassword('Teranga-2026!');
    const h2 = await hashPassword('Teranga-2026!');
    assert.notEqual(h1, h2);
    assert.equal(await verifyPassword('Teranga-2026!', h1), true);
    assert.equal(await verifyPassword('mauvais', h1), false);
  });
});
