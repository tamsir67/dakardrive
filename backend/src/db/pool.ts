import pg from 'pg';
import { config } from '../config.ts';

// Les colonnes numeric (taux, notes) sont renvoyées en nombre JS, pas en chaîne.
pg.types.setTypeParser(1700, (v) => Number(v));
// Les dates (type date) restent au format AAAA-MM-JJ, sans décalage de fuseau.
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

export type Db = pg.Pool | pg.PoolClient;

/** Exécute fn dans une transaction (COMMIT si succès, ROLLBACK sinon). */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
