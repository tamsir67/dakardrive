/**
 * Client de l'API REST DakarDrive.
 * - Jeton d'accès conservé en mémoire uniquement (jamais dans localStorage : protection contre le vol par XSS).
 * - Renouvellement automatique par le cookie httpOnly « dd_refresh » sur une réponse 401.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Erreur au message destiné à l'utilisateur, levée côté navigateur (ex. fichier trop lourd). */
export class UserError extends Error {}

const BASE = '/api/v1';
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionExpired: (() => void) | null = null;

export const session = {
  set(token: string | null) { accessToken = token; },
  get: () => accessToken,
  onExpired(cb: () => void) { onSessionExpired = cb; },
};

async function parse(res: Response) {
  if (res.status === 204) return undefined;
  const text = await res.text();
  let data: { error?: { code?: string; message?: string; details?: { path: string; message: string }[] } } | undefined;
  // Correctif : une page d'erreur HTML (502/504 de nginx pendant un redémarrage) faisait planter l'analyse JSON
  // et affichait « erreur inattendue » au lieu d'un message clair.
  try { data = text ? JSON.parse(text) : undefined; } catch {
    if (!res.ok) throw new ApiError(res.status, 'UNAVAILABLE', 'Le service est momentanément indisponible. Réessayez dans un instant.');
    throw new ApiError(res.status, 'BAD_RESPONSE', 'Réponse inattendue du serveur. Réessayez.');
  }
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'HTTP_ERROR', e.message ?? 'Le service est momentanément indisponible. Réessayez.', e.details);
  }
  return data;
}

/** Renouvelle le jeton d'accès (une seule requête à la fois, même si plusieurs appels échouent ensemble). */
export async function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then(async (res) => {
      if (!res.ok) { accessToken = null; return false; }
      accessToken = (await res.json()).accessToken;
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

type Body = Record<string, unknown> | FormData | undefined;

/**
 * Lectures (GET) relancées automatiquement sur 502/503/504 : l'hébergeur (Render) renvoie ces codes
 * pendant un redéploiement ou le réveil d'un service en veille. Les écritures ne sont jamais rejouées.
 */
export const retryPolicy = { delaysMs: [1500, 3000, 6000] };
const RETRYABLE = new Set([502, 503, 504]);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function request<T>(method: string, path: string, body?: Body, retry = true): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }

  let res: Response;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`${BASE}${path}`, { method, headers, body: payload, credentials: 'include' });
    } catch {
      throw new ApiError(0, 'NETWORK', 'Connexion impossible. Vérifiez votre réseau (4G/Wi-Fi) puis réessayez.');
    }
    const delay = retryPolicy.delaysMs[attempt];
    if (method !== 'GET' || !RETRYABLE.has(res.status) || delay === undefined) break;
    await wait(delay);
  }
  if (res.status === 401 && retry && accessToken !== null && !path.startsWith('/auth/')) {
    if (await refreshSession()) return request<T>(method, path, body, false);
    onSessionExpired?.();
  }
  return parse(res) as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: Body) => request<T>('POST', path, body ?? {}),
  patch: <T>(path: string, body: Body) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

/** Construit une chaîne de requête en ignorant les valeurs vides. */
export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== false) s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : '';
}

/** Message lisible pour l'utilisateur, détail de validation inclus. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const first = e.details?.[0];
    return first && e.code === 'VALIDATION' ? `${e.message} : ${first.message}` : e.message;
  }
  if (e instanceof UserError) return e.message;
  // Erreur imprévue côté navigateur : détail dans la console pour le diagnostic.
  console.error(e);
  return 'Une erreur inattendue est survenue. Réessayez.';
}
