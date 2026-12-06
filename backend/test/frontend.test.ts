// Hébergement en un seul service (Render) : l'API sert aussi le site compilé (FRONTEND_DIR).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'dakardrive-dist-'));
fs.mkdirSync(path.join(dist, 'assets'));
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>DakarDrive</title>');
fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), 'console.log(1)');
fs.writeFileSync(path.join(dist, 'robots.txt'), 'User-agent: *');
process.env.FRONTEND_DIR = dist;

const { makeApp, pool, resetDatabase } = await import('./helpers.ts');

type App = Awaited<ReturnType<typeof makeApp>>;
let app: App;

before(async () => {
  await resetDatabase();
  app = await makeApp();
});
after(async () => {
  await app.close();
  await pool.end();
  fs.rmSync(dist, { recursive: true, force: true });
});

describe('Site servi par l’API (FRONTEND_DIR)', () => {
  it('sert index.html à la racine avec les en-têtes de sécurité', async () => {
    const r = await app.inject({ method: 'GET', url: '/' });
    assert.equal(r.statusCode, 200);
    assert.match(r.headers['content-type'] as string, /text\/html/);
    assert.match(r.body, /DakarDrive/);
    assert.match(r.headers['content-security-policy'] as string, /frame-ancestors 'none'/);
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.equal(r.headers['cache-control'], 'no-cache');
  });

  it('renvoie index.html pour une route de l’application monopage', async () => {
    const r = await app.inject({ method: 'GET', url: '/compte/reservations?onglet=2' });
    assert.equal(r.statusCode, 200);
    assert.match(r.body, /DakarDrive/);
  });

  it('sert les fichiers versionnés avec un cache long', async () => {
    const r = await app.inject({ method: 'GET', url: '/assets/index-abc123.js' });
    assert.equal(r.statusCode, 200);
    assert.equal(r.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.match(r.headers['content-security-policy'] as string, /default-src 'self'/);
    const robots = await app.inject({ method: 'GET', url: '/robots.txt' });
    assert.equal(robots.statusCode, 200);
  });

  it('garde un 404 JSON pour l’API, les fichiers absents et les autres méthodes', async () => {
    const api = await app.inject({ method: 'GET', url: '/api/v1/inexistant' });
    assert.equal(api.statusCode, 404);
    assert.equal(api.json().error.code, 'NOT_FOUND');
    assert.equal((await app.inject({ method: 'GET', url: '/assets/absent.js' })).statusCode, 404);
    assert.equal((await app.inject({ method: 'POST', url: '/compte' })).statusCode, 404);
  });

  it('l’API reste accessible', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/health' });
    assert.equal(r.statusCode, 200);
    assert.equal(r.json().status, 'ok');
  });
});
