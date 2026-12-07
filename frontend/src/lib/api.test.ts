import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorMessage, qs, retryPolicy, session } from './api';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

retryPolicy.delaysMs = [0, 0, 0];

afterEach(() => { vi.unstubAllGlobals(); session.set(null); });

describe('client API', () => {
  it('envoie le jeton et renouvelle la session une fois sur un 401', async () => {
    session.set('ancien');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'Session expirée' } }))
      .mockResolvedValueOnce(json(200, { accessToken: 'nouveau' }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.get('/me')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]![0]).toBe('/api/v1/auth/refresh');
    expect((fetchMock.mock.calls[2]![1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer nouveau' });
  });

  it('transforme les erreurs de l\'API en messages lisibles', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(400, { error: { code: 'VALIDATION', message: 'Données invalides', details: [{ path: 'phone', message: 'Numéro invalide' }] } })));
    const err = await api.post('/auth/otp/request', { phone: 'x' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(errorMessage(err)).toBe('Données invalides : Numéro invalide');
  });

  it('signale clairement une coupure réseau', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(errorMessage(await api.get('/config').catch((e: unknown) => e))).toMatch(/Connexion impossible/);
  });

  it('construit les chaînes de requête sans valeurs vides', () => {
    expect(qs({ city: 'Dakar', q: '', instantBook: false, aibd: true, n: 0 })).toBe('?city=Dakar&aibd=true&n=0');
    expect(qs({})).toBe('');
  });

  it('affiche un message clair quand nginx renvoie une page d\'erreur HTML (502)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>502 Bad Gateway</html>', { status: 502 })));
    const e = await api.get('/vehicles').catch((err: unknown) => err);
    expect(e).toBeInstanceOf(ApiError);
    expect(errorMessage(e)).toMatch(/momentanément indisponible/);
  });

  it('relance une lecture pendant un redéploiement ou un réveil (502/503), jamais une écriture', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('<html>502</html>', { status: 502 }))
      .mockResolvedValueOnce(new Response('<html>503</html>', { status: 503 }))
      .mockResolvedValueOnce(json(200, { items: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.get('/vehicles')).resolves.toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const postMock = vi.fn().mockResolvedValue(new Response('<html>502</html>', { status: 502 }));
    vi.stubGlobal('fetch', postMock);
    await expect(api.post('/bookings', {})).rejects.toBeInstanceOf(ApiError);
    expect(postMock).toHaveBeenCalledTimes(1);
  });
});
