import { config } from '../config.ts';
import { pool } from './pool.ts';
import { migrate, seed } from './migrate.ts';

const log = (m: string) => process.stdout.write(`${m}\n`);
try {
  await migrate(pool, config.migrationsDir, log);
  if (process.argv.includes('--seed') || config.seedDemo) await seed(pool, config.seedsDir, log);
} finally {
  await pool.end();
}
