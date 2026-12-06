import path from 'node:path';

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

/** Variable obligatoire en production ; valeur de développement sinon. */
function required(name: string, devDefault: string): string {
  const v = env[name];
  if (v) return v;
  if (isProd) throw new Error(`Variable d'environnement manquante : ${name}`);
  return devDefault;
}

const bool = (v: string | undefined, def: boolean) => (v === undefined ? def : v === 'true');

const jwtSecret = required('JWT_SECRET', 'dev-secret-a-changer-dev-secret-a-changer');
if (isProd && jwtSecret.length < 32) throw new Error('JWT_SECRET doit contenir au moins 32 caractères');

export const config = {
  isProd,
  isTest,
  host: env.HOST ?? '0.0.0.0',
  port: Number(env.PORT ?? 4000),
  /**
   * Nombre de relais (reverse proxies) de confiance devant l'API : 1 = nginx du site, 2 = Caddy (HTTPS) + nginx.
   * Correctif : « trustProxy: true » faisait confiance à n'importe quel en-tête X-Forwarded-For, ce qui permettait
   * de contourner la limitation de débit (codes SMS, connexion) en changeant d'adresse IP fictive à chaque requête.
   */
  trustProxyHops: Math.max(0, Number(env.TRUST_PROXY_HOPS ?? 1) || 0),
  databaseUrl: required('DATABASE_URL', 'postgres://postgres@localhost:5432/dakardrive'),
  jwtSecret,
  accessTokenTtlSec: 15 * 60,
  refreshTokenTtlDays: 30,
  /** Origines autorisées (CORS + vérification Origin sur les routes à cookie). */
  // Sur Render, l'adresse publique du service (RENDER_EXTERNAL_URL) sert d'origine par défaut.
  corsOrigins: (env.CORS_ORIGINS ?? env.RENDER_EXTERNAL_URL ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  /** Développement : le code OTP est renvoyé dans la réponse (aucun SMS envoyé). Interdit en production. */
  otpDevMode: bool(env.OTP_DEV_MODE, !isProd),
  /** Bac à sable paiements : Wave / Orange Money simulés, validation manuelle possible. */
  paymentsSandbox: bool(env.PAYMENTS_SANDBOX, !isProd),
  paymentWebhookSecret: required('PAYMENT_WEBHOOK_SECRET', 'dev-webhook-secret'),
  telematicsApiKey: required('TELEMATICS_API_KEY', 'dev-telematics-key'),
  /** Outils de démonstration (simulation GPS) réservés à l'administrateur. */
  demoTools: bool(env.DEMO_TOOLS, !isProd),
  migrationsDir: env.MIGRATIONS_DIR ?? path.resolve(import.meta.dirname, '../migrations'),
  seedsDir: env.SEEDS_DIR ?? path.resolve(import.meta.dirname, '../seeds'),
  uploadDir: env.UPLOAD_DIR ?? path.resolve(import.meta.dirname, '../uploads'),
  /** Dossier du site compilé (frontend/dist) servi par l'API elle-même : hébergement en un seul service (Render). */
  frontendDir: env.FRONTEND_DIR || undefined,
  /**
   * Instance de démonstration publique (données fictives) : autorise OTP_DEV_MODE en production, faute de passerelle SMS.
   * À ne jamais activer sur une instance avec de vrais clients.
   */
  demoInstance: bool(env.DEMO_INSTANCE, false),
  migrateOnStart: bool(env.MIGRATE_ON_START, true),
  seedDemo: bool(env.SEED_DEMO, false),
  rateLimitMax: Number(env.RATE_LIMIT_MAX ?? (isTest ? 10_000 : 300)),
  /** Version de la politique de confidentialité que l'utilisateur doit accepter (loi n° 2008-12). */
  privacyPolicyVersion: '2026-11',
};

if (isProd && config.otpDevMode && !config.demoInstance) {
  throw new Error('OTP_DEV_MODE=true est interdit en production (sauf instance de démonstration : DEMO_INSTANCE=true)');
}
