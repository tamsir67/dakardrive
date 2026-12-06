import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { z } from 'zod';
import { config } from './config.ts';
import { pool } from './db/pool.ts';
import { AppError } from './lib/errors.ts';
import authRoutes from './routes/auth.ts';
import meRoutes from './routes/me.ts';
import catalogRoutes from './routes/catalog.ts';
import bookingRoutes from './routes/bookings.ts';
import paymentRoutes from './routes/payments.ts';
import operationsRoutes, { uploadsStatic } from './routes/operations.ts';
import gpsRoutes from './routes/gps.ts';
import adminRoutes from './routes/admin.ts';
import { isBackendPath, registerFrontend } from './lib/frontend.ts';

declare module 'fastify' {
  interface FastifyRequest { rawBody?: string }
}

export const API_PREFIX = '/api/v1';
export const OPENAPI_PATH = path.resolve(import.meta.dirname, '../openapi.yaml');

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.isTest ? false : { level: config.isProd ? 'info' : 'debug', redact: ['req.headers.authorization', 'req.headers.cookie'] },
    trustProxy: (_addr: string, hop: number) => hop < config.trustProxyHops,
    bodyLimit: 1_000_000,
    // Identifiants UUID uniquement : rejette les chemins exotiques avant même le routage.
    routerOptions: { maxParamLength: 64 },
  });

  // Analyseur JSON qui conserve le corps brut (nécessaire pour vérifier la signature des webhooks de paiement).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    req.rawBody = body as string;
    if (!body) return done(null, undefined);
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(new AppError('INVALID_JSON', 'Corps de requête JSON invalide', 400), undefined);
    }
  });

  await app.register(helmet,{ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } });
  await app.register(cors, { origin: config.corsOrigins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] });
  await app.register(cookie);
  await app.register(rateLimit, { max: config.rateLimitMax, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 5 } });

  // Documentation OpenAPI : spécification de référence + interface Swagger sur /api/docs
  await app.register(swagger, { mode: 'static', specification: { path: OPENAPI_PATH, baseDir: path.dirname(OPENAPI_PATH) } });
  await app.register(swaggerUi, { routePrefix: '/api/docs' });
  app.get(`${API_PREFIX}/openapi.yaml`, async (_req, reply) => reply.type('application/yaml').send(fs.readFileSync(OPENAPI_PATH, 'utf8')));

  app.setErrorHandler((err: FastifyError | AppError | z.ZodError, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err instanceof z.ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION',
          message: 'Certaines informations sont invalides',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
    }
    const pgCode = (err as { code?: string }).code;
    if (pgCode === '23P01') return reply.status(409).send({ error: { code: 'VEHICLE_UNAVAILABLE', message: 'Ce véhicule est déjà réservé sur ces dates' } });
    if (pgCode === '23505') return reply.status(409).send({ error: { code: 'DUPLICATE', message: 'Cet élément existe déjà' } });
    if (pgCode === '23514' || pgCode === '22P02') return reply.status(400).send({ error: { code: 'VALIDATION', message: 'Valeur refusée par les règles de la plateforme' } });
    const status = (err as FastifyError).statusCode ?? 500;
    if (status < 500) return reply.status(status).send({ error: { code: (err as FastifyError).code ?? 'BAD_REQUEST', message: err.message } });
    req.log.error(err);
    // Jamais de détail technique (pile, SQL) renvoyé au client.
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Erreur interne. Réessayez dans quelques instants.' } });
  });

  // Site compilé servi par l'API (hébergement en un seul service, ex. Render) : toute route inconnue hors API renvoie index.html.
  const frontend = config.frontendDir ? await registerFrontend(app, config.frontendDir) : undefined;

  app.setNotFoundHandler((req, reply) => {
    const url = req.url.split('?')[0] ?? req.url;
    if (frontend && (req.method === 'GET' || req.method === 'HEAD') && !isBackendPath(url) && !path.extname(url)) {
      return frontend.sendIndex(reply);
    }
    return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Route inconnue' } });
  });

  app.get(`${API_PREFIX}/health`, async (_req, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok', database: 'up', time: new Date().toISOString() };
    } catch {
      return reply.status(503).send({ status: 'degraded', database: 'down' });
    }
  });

  await app.register(uploadsStatic);
  await app.register(async (api) => {
    await api.register(authRoutes);
    await api.register(meRoutes);
    await api.register(catalogRoutes);
    await api.register(bookingRoutes);
    await api.register(paymentRoutes);
    await api.register(operationsRoutes);
    await api.register(gpsRoutes);
    await api.register(adminRoutes);
  }, { prefix: API_PREFIX });

  return app;
}

/** Les routes qui lisent un cookie vérifient l'origine de la requête (défense CSRF en plus de SameSite=Strict). */
export function assertTrustedOrigin(origin: string | undefined) {
  if (origin && !config.corsOrigins.includes(origin)) throw new AppError('FORBIDDEN_ORIGIN', 'Origine non autorisée', 403);
}
