import type { FastifyRequest } from 'fastify';
import { config } from '../config.ts';
import { pool } from '../db/pool.ts';
import { AppError, forbidden } from './errors.ts';
import { verifyJwt } from './jwt.ts';

export const ROLES = ['renter', 'owner', 'agency', 'driver', 'mechanic', 'delivery_agent', 'admin'] as const;
export type Role = (typeof ROLES)[number];
/** Rôles qu'un utilisateur peut choisir lui-même ; les autres sont attribués par un administrateur. */
export const SELF_SERVICE_ROLES = ['renter', 'owner', 'agency', 'driver'] as const satisfies readonly Role[];
export const FLEET_ROLES: Role[] = ['owner', 'agency'];

export interface CurrentUser {
  id: string;
  role: Role;
  kycStatus: string;
  isBlacklisted: boolean;
  fullName: string;
  phone: string | null;
}

/** Lit le jeton d'accès (Authorization: Bearer) et relit le compte : une suspension s'applique immédiatement. */
export async function optionalUser(req: FastifyRequest): Promise<CurrentUser | null> {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const claims = verifyJwt(header.slice(7), config.jwtSecret);
  if (!claims) throw new AppError('UNAUTHENTICATED', 'Session expirée, reconnectez-vous', 401);
  const r = await pool.query(
    'SELECT id, role, kyc_status, is_blacklisted, full_name, phone_e164 FROM users WHERE id = $1 AND deleted_at IS NULL',
    [claims.sub],
  );
  const u = r.rows[0];
  if (!u) throw new AppError('UNAUTHENTICATED', 'Compte introuvable', 401);
  return { id: u.id, role: u.role, kycStatus: u.kyc_status, isBlacklisted: u.is_blacklisted, fullName: u.full_name, phone: u.phone_e164 };
}

export async function currentUser(req: FastifyRequest): Promise<CurrentUser> {
  const u = await optionalUser(req);
  if (!u) throw new AppError('UNAUTHENTICATED', 'Connexion requise', 401);
  return u;
}

/** Utilisateur connecté, non suspendu : requis pour toute écriture. */
export async function activeUser(req: FastifyRequest): Promise<CurrentUser> {
  const u = await currentUser(req);
  if (u.isBlacklisted) throw new AppError('ACCOUNT_BLOCKED', 'Compte suspendu. Contactez le support DakarDrive.', 403);
  return u;
}

export function requireRole(u: CurrentUser, ...roles: Role[]) {
  if (!roles.includes(u.role)) throw forbidden('Action non autorisée pour votre profil');
}

export const isAdmin = (u: CurrentUser | null) => u?.role === 'admin';
