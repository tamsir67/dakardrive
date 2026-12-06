import { buildApp } from './app.ts';
import { config } from './config.ts';
import { pool } from './db/pool.ts';
import { migrate, seed } from './db/migrate.ts';
import { runScheduledJobs } from './lib/bookingService.ts';

const app = await buildApp();
const log = (m: string) => app.log.info(m);

if (config.migrateOnStart) await migrate(pool, config.migrationsDir, log);
if (config.seedDemo) await seed(pool, config.seedsDir, log);

await app.listen({ host: config.host, port: config.port });

// Tâches planifiées : expiration des demandes et paiements, libération automatique des cautions (H+72 sans litige).
// Correctif : lancées dès le démarrage puis toutes les 15 minutes (auparavant seulement une heure après le démarrage).
const runJobs = () => runScheduledJobs({ ip: undefined })
  .then(({ expired, released }) => {
    if (expired) app.log.info(`${expired} réservation(s) expirée(s)`);
    if (released) app.log.info(`${released} caution(s) libérée(s) automatiquement`);
  })
  .catch((e) => app.log.error(e));
void runJobs();
const jobs = setInterval(runJobs, 15 * 60_000);
jobs.unref();

// Arrêt propre (Docker envoie SIGTERM) : on termine les requêtes en cours puis on ferme la base.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    app.log.info(`${signal} reçu, arrêt en cours`);
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
