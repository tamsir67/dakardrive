import fs from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';

/** Applique dans l'ordre les fichiers NNNN_*.sql non encore appliqués (verrou consultatif = sûr en multi-instance). */
export async function migrate(pool: pg.Pool, dir: string, log: (m: string) => void = () => {}) {
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(727274)');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name as string));
    const files = (await fs.readdir(dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = await fs.readFile(path.join(dir, f), 'utf8');
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
        await c.query('COMMIT');
        log(`Migration appliquée : ${f}`);
      } catch (e) {
        await c.query('ROLLBACK');
        throw new Error(`Échec de la migration ${f} : ${(e as Error).message}`, { cause: e });
      }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock(727274)').catch(() => {});
    c.release();
  }
}

export async function seed(pool: pg.Pool, dir: string, log: (m: string) => void = () => {}) {
  const sql = await fs.readFile(path.join(dir, 'demo.sql'), 'utf8');
  await pool.query(sql);
  log('Données de démonstration chargées');
}
