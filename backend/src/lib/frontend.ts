import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import fastifyStatic from '@fastify/static';

/**
 * Service du site compilé (frontend/dist) par l'API, pour un hébergement en un seul service (Render).
 * Reprend les règles du nginx de production (frontend/nginx.conf et security-headers.conf) :
 * en-têtes de sécurité, cache long des fichiers versionnés, et index.html pour toute route de l'application monopage.
 * Même origine pour le site et l'API : le cookie de session SameSite=Strict fonctionne sans configuration CORS.
 */

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com",
  "connect-src 'self' https://*.googleapis.com",
  'worker-src blob:',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

function securityHeaders(reply: FastifyReply) {
  reply.header('Content-Security-Policy', CSP);
  reply.header('X-Frame-Options', 'DENY');
  reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  reply.header('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(), payment=()');
}

function cacheControl(urlPath: string): string {
  if (urlPath.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (urlPath.startsWith('/brand/') || urlPath.startsWith('/images/')) return 'public, max-age=604800';
  return 'no-cache';
}

/** Routes de l'API et des fichiers téléversés : jamais remplacées par index.html. */
export function isBackendPath(url: string) {
  return url.startsWith('/api/') || url === '/api' || url.startsWith('/uploads/');
}

export async function registerFrontend(app: FastifyInstance, dir: string) {
  const root = path.resolve(dir);
  const indexFile = path.join(root, 'index.html');
  if (!fs.existsSync(indexFile)) throw new Error(`FRONTEND_DIR ne contient pas index.html : ${root}`);
  const indexHtml = fs.readFileSync(indexFile);

  await app.register(fastifyStatic, {
    root,
    wildcard: false,
    index: false,
    cacheControl: false,
    setHeaders(reply, filePath) {
      const urlPath = '/' + path.relative(root, filePath).split(path.sep).join('/');
      securityHeaders(reply);
      reply.header('Cache-Control', cacheControl(urlPath));
    },
  });

  const sendIndex = (reply: FastifyReply) => {
    securityHeaders(reply);
    return reply.header('Cache-Control', 'no-cache').type('text/html; charset=utf-8').send(indexHtml);
  };
  app.get('/', (_req, reply) => sendIndex(reply));

  return { sendIndex };
}
