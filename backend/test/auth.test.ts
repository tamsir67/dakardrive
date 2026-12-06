// Connexion par identifiant + mot de passe pour chaque profil, inscription libre et mot de passe oublié (version 1.2).
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { auth, DEMO, makeApp, pool, resetDatabase } from './helpers.ts';

type App = Awaited<ReturnType<typeof makeApp>>;
let app: App;
const DEMO_PASSWORD = 'Dakar2026demo';

before(async () => {
  await resetDatabase();
  app = await makeApp();
});
after(async () => {
  await app.close();
  await pool.end();
});

const post = (url: string, payload: unknown, token?: string) => app.inject({ method: 'POST', url, payload: payload as object, headers: token ? auth(token) : {} });
const patch = (url: string, payload: unknown, token?: string) => app.inject({ method: 'PATCH', url, payload: payload as object, headers: token ? auth(token) : {} });
const me = async (token: string) => (await app.inject({ method: 'GET', url: '/api/v1/me', headers: auth(token) })).json();

async function code(phone: string, purpose: 'login' | 'register' | 'reset') {
  const r = await post('/api/v1/auth/otp/request', { phone, purpose });
  assert.equal(r.statusCode, 202, r.body);
  return r.json().devCode as string;
}

const newUser = (phone: string, extra: Record<string, unknown> = {}) => ({
  fullName: 'Aïssatou Diallo', phone, password: 'Teranga2026', role: 'owner', city: 'Saly', acceptPrivacyPolicy: true, ...extra,
});

describe('Connexion par identifiant et mot de passe', () => {
  for (const [profil, phone, role] of [
    ['administrateur', DEMO.admin, 'admin'],
    ['locataire', DEMO.renter, 'renter'],
    ['agence', DEMO.agency, 'agency'],
    ['mécanicien', DEMO.mechanic, 'mechanic'],
    ['propriétaire', '+221776001122', 'owner'],
  ] as const) {
    it(`connecte le profil ${profil} avec son numéro (format local) et son mot de passe`, async () => {
      const local = phone.slice(4).replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4');
      const r = await post('/api/v1/auth/login', { identifier: local, password: DEMO_PASSWORD });
      assert.equal(r.statusCode, 200, r.body);
      assert.ok(r.cookies.some((c) => c.name === 'dd_refresh'));
      assert.equal((await me(r.json().accessToken)).role, role);
    });
  }

  it('accepte aussi l\'adresse e-mail comme identifiant, et l\'ancien champ email', async () => {
    assert.equal((await post('/api/v1/auth/login', { identifier: 'Admin@DakarDrive.sn', password: DEMO_PASSWORD })).statusCode, 200);
    assert.equal((await post('/api/v1/auth/login', { email: 'admin@dakardrive.sn', password: DEMO_PASSWORD })).statusCode, 200);
  });

  it('renvoie le même message que le compte existe ou non', async () => {
    const a = await post('/api/v1/auth/login', { identifier: DEMO.renter, password: 'mauvais-mdp-1' });
    const b = await post('/api/v1/auth/login', { identifier: '+221779998877', password: 'mauvais-mdp-1' });
    assert.equal(a.statusCode, 401);
    assert.deepEqual(a.json(), b.json());
  });

  it('verrouille le compte 15 minutes après 5 échecs, la connexion par SMS reste possible et le déverrouille', async () => {
    const phone = '+221763120945'; // chauffeur démo
    for (let i = 0; i < 5; i++) assert.equal((await post('/api/v1/auth/login', { identifier: phone, password: 'mauvais-mdp-1' })).statusCode, 401);
    const locked = await post('/api/v1/auth/login', { identifier: phone, password: DEMO_PASSWORD });
    assert.equal(locked.statusCode, 429);
    assert.equal(locked.json().error.code, 'ACCOUNT_LOCKED');
    const otp = await post('/api/v1/auth/otp/verify', { phone, code: await code(phone, 'login') });
    assert.equal(otp.statusCode, 200, otp.body);
    assert.equal((await post('/api/v1/auth/login', { identifier: phone, password: DEMO_PASSWORD })).statusCode, 200);
  });
});

describe('Inscription libre', () => {
  it('crée un compte propriétaire complet, connecté, puis joignable par mot de passe', async () => {
    const phone = '+221781230001';
    const r = await post('/api/v1/auth/register', { ...newUser(phone, { email: 'aissatou@example.com' }), code: await code(phone, 'register') });
    assert.equal(r.statusCode, 201, r.body);
    const u = await me(r.json().accessToken);
    assert.equal(u.role, 'owner');
    assert.equal(u.city, 'Saly');
    assert.equal(u.profileComplete, true);
    assert.equal(u.hasPassword, true);
    assert.equal((await post('/api/v1/auth/login', { identifier: '78 123 00 01', password: 'Teranga2026' })).statusCode, 200);
    assert.equal((await post('/api/v1/auth/login', { identifier: 'aissatou@example.com', password: 'Teranga2026' })).statusCode, 200);
  });

  for (const role of ['admin', 'mechanic', 'delivery_agent']) {
    it(`refuse de créer soi-même un compte ${role}`, async () => {
      const phone = '+221781230002';
      const r = await post('/api/v1/auth/register', { ...newUser(phone, { role }), code: await code(phone, 'register') });
      assert.equal(r.statusCode, 400, r.body);
      const n = (await pool.query("SELECT count(*)::int AS n FROM users WHERE role IN ('admin', 'mechanic', 'delivery_agent')")).rows[0].n;
      assert.equal(n, 2); // admin et mécanicien démo uniquement
      await pool.query('DELETE FROM otp_codes WHERE target = $1', [phone]);
    });
  }

  it('exige un code SMS d\'inscription valide (un code de connexion ne suffit pas)', async () => {
    const phone = '+221781230003';
    const loginCode = await code(phone, 'login');
    const r = await post('/api/v1/auth/register', { ...newUser(phone), code: loginCode });
    assert.equal(r.statusCode, 401);
    assert.equal(r.json().error.code, 'OTP_EXPIRED');
  });

  it('refuse un numéro ou un e-mail déjà utilisé, un mot de passe faible et l\'absence de consentement', async () => {
    let phone = DEMO.renter;
    let r = await post('/api/v1/auth/register', { ...newUser(phone), code: await code(phone, 'register') });
    assert.equal(r.statusCode, 409);
    assert.equal(r.json().error.code, 'PHONE_TAKEN');
    phone = '+221781230004';
    r = await post('/api/v1/auth/register', { ...newUser(phone, { email: 'ADMIN@dakardrive.sn' }), code: await code(phone, 'register') });
    assert.equal(r.json().error.code, 'EMAIL_TAKEN');
    r = await post('/api/v1/auth/register', { ...newUser(phone, { password: 'motdepasse' }), code: '123456' });
    assert.equal(r.statusCode, 400);
    r = await post('/api/v1/auth/register', { ...newUser(phone, { acceptPrivacyPolicy: false }), code: '123456' });
    assert.equal(r.statusCode, 400);
  });
});

describe('Mot de passe oublié et changement de mot de passe', () => {
  it('réinitialise par code SMS et ferme les anciennes sessions', async () => {
    const phone = DEMO.agency;
    const old = await post('/api/v1/auth/login', { identifier: phone, password: DEMO_PASSWORD });
    const oldCookie = old.cookies.find((c) => c.name === 'dd_refresh')!.value;
    const r = await post('/api/v1/auth/password/reset', { phone, code: await code(phone, 'reset'), password: 'NouveauMdp2026' });
    assert.equal(r.statusCode, 200, r.body);
    assert.equal((await post('/api/v1/auth/login', { identifier: phone, password: DEMO_PASSWORD })).statusCode, 401);
    assert.equal((await post('/api/v1/auth/login', { identifier: phone, password: 'NouveauMdp2026' })).statusCode, 200);
    const refresh = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { cookie: `dd_refresh=${oldCookie}`, origin: 'http://localhost:5173' } });
    assert.equal(refresh.statusCode, 401);
  });

  it('exige le mot de passe actuel pour en changer', async () => {
    const token = (await post('/api/v1/auth/login', { identifier: DEMO.mechanic, password: DEMO_PASSWORD })).json().accessToken;
    let r = await patch('/api/v1/me', { password: 'Garage2026Sicap' }, token);
    assert.equal(r.statusCode, 403);
    assert.equal(r.json().error.code, 'INVALID_CURRENT_PASSWORD');
    r = await patch('/api/v1/me', { password: 'Garage2026Sicap', currentPassword: DEMO_PASSWORD }, token);
    assert.equal(r.statusCode, 200, r.body);
    assert.equal((await post('/api/v1/auth/login', { identifier: DEMO.mechanic, password: 'Garage2026Sicap' })).statusCode, 200);
  });
});
