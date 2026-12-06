import { randomInt } from 'node:crypto';
import type { Db } from '../db/pool.ts';

/** Métadonnées de requête utiles à l'audit (une tâche planifiée passe { ip: undefined }). */
export interface RequestMeta { ip?: string }

/** Trace une action sensible (KYC, caution, litige, paramètres, immobilisation…). */
export async function audit(
  db: Db, req: RequestMeta, actorId: string | null, action: string, entityType: string, entityId: string | null, details?: unknown,
) {
  await db.query(
    'INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details, ip) VALUES ($1, $2, $3, $4, $5, $6)',
    [actorId, action, entityType, entityId, details === undefined ? null : JSON.stringify(details), req.ip ?? null],
  );
}

export type Channel = 'SMS' | 'WhatsApp' | 'Email' | 'Push';
export type Category = 'booking' | 'kyc' | 'gps' | 'payment' | 'dispute' | 'auth';

/**
 * Met une notification en file d'attente. L'envoi réel (agrégateur SMS, WhatsApp Business API, e-mail)
 * se branche ici ; sans fournisseur configuré, le message reste « queued » et visible dans le back-office.
 */
export async function notify(
  db: Db, n: { userId?: string | null; channel: Channel; recipient: string; category: Category; message: string },
) {
  await db.query(
    'INSERT INTO notifications (user_id, channel, recipient, category, message) VALUES ($1, $2, $3, $4, $5)',
    [n.userId ?? null, n.channel, n.recipient, n.category, n.message.slice(0, 600)],
  );
}

// Alphabet sans caractères ambigus (0/O, 1/I) : référence facile à dicter au téléphone.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function shortReference(prefix: string, length = 6): string {
  let s = '';
  for (let i = 0; i < length; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${prefix}-${s}`;
}

/** Date du jour à Dakar (UTC+0 toute l'année, pas d'heure d'été). */
export function todayDakar(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
