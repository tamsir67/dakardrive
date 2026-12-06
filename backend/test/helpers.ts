// Environnement de test : base dédiée, remise à zéro avant chaque fichier de tests.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5432/dakardrive_test';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR ?? `${process.env.TMPDIR ?? '/tmp'}/dakardrive-test-uploads`;

const { buildApp } = await import('../src/app.ts');
const { config } = await import('../src/config.ts');
const { pool } = await import('../src/db/pool.ts');
const { migrate, seed } = await import('../src/db/migrate.ts');

export { config, pool };

export async function resetDatabase() {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, config.migrationsDir);
  await seed(pool, config.seedsDir);
}

export async function makeApp() {
  const app = await buildApp();
  await app.ready();
  return app;
}

type App = Awaited<ReturnType<typeof makeApp>>;

/** Connexion par OTP (le mode test renvoie le code dans la réponse). */
export async function login(app: App, phone: string) {
  const r1 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone } });
  if (r1.statusCode !== 202) throw new Error(`otp/request ${r1.statusCode} ${r1.body}`);
  const r2 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: r1.json().devCode } });
  if (r2.statusCode !== 200) throw new Error(`otp/verify ${r2.statusCode} ${r2.body}`);
  const refresh = r2.cookies.find((c) => c.name === 'dd_refresh');
  return { token: r2.json().accessToken as string, isNewUser: r2.json().isNewUser as boolean, refresh: refresh?.value ?? '' };
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export const DEMO = {
  admin: '+221770000001',
  renter: '+221771234567',
  blacklisted: '+221709123311',
  agency: '+221775402210',
  mechanic: '+221782104490',
  vehiclePrado: '10000000-0000-4000-8000-000000000001',
  vehiclePeugeot: '10000000-0000-4000-8000-000000000002',
  vehicleTucson: '10000000-0000-4000-8000-000000000003',
  vehicleDuster: '10000000-0000-4000-8000-000000000004',
  vehicleHiace: '10000000-0000-4000-8000-000000000006',
  bookingActive: '20000000-0000-4000-8000-000000000002',
};

export function isoDay(offsetDays: number) {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Plus petite image PNG valide (1×1 pixel). */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export function multipart(file: Buffer, filename: string, mime: string) {
  const boundary = '----dakardrive-test';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`),
    file,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload: body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}
