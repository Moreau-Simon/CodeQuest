import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, apiRequest } from './api-client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('envoie les cookies de session et les en-têtes JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'user-1' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.get<{ id: string }>('/me')).resolves.toEqual({ id: 'user-1' });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/me');
    expect(init).toMatchObject({ credentials: 'include', method: 'GET' });
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
  });

  it('sérialise le corps JSON et transmet la clé d’idempotence', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }, 201));
    vi.stubGlobal('fetch', fetchMock);

    await api.post('/economy/purchase', { itemId: 'hint-1' }, { idempotencyKey: 'uuid-1' });

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.body).toBe('{"itemId":"hint-1"}');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('uuid-1');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it("convertit l'enveloppe d'erreur en ApiError", async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { code: 'CHALLENGE_LOCKED', message: 'Défi verrouillé', details: { level: 3 } },
            403
          )
        )
    );

    const error = await api.get('/challenges/1').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 403,
      code: 'CHALLENGE_LOCKED',
      message: 'Défi verrouillé',
      details: { level: 3 }
    });
  });

  it('fabrique une erreur générique si le serveur ne renvoie pas d’enveloppe', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 })));

    await expect(apiRequest('/me')).rejects.toMatchObject({
      status: 502,
      code: 'INTERNAL_ERROR'
    });
  });

  it('renvoie undefined pour une réponse 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(api.delete('/me/sessions')).resolves.toBeUndefined();
  });
});

describe('rafraîchissement de session (écart B-7)', () => {
  const unauthorized = () =>
    jsonResponse({ code: 'UNAUTHENTICATED', message: 'Session expirée' }, 401);

  it('rafraîchit la session sur 401 puis rejoue la requête', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ id: 'user-1' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.get<{ id: string }>('/me')).resolves.toEqual({ id: 'user-1' });

    expect(fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
      'GET /api/v1/me',
      'POST /api/v1/auth/refresh',
      'GET /api/v1/me'
    ]);
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({ credentials: 'include' });
  });

  it('partage un seul rafraîchissement entre requêtes expirées simultanément', async () => {
    let refreshes = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith('/auth/refresh')) {
          refreshes += 1;
          await new Promise((resolve) => setTimeout(resolve, 5));
          return new Response(null, { status: 204 });
        }
        return refreshes === 0 ? unauthorized() : jsonResponse({ url });
      })
    );

    const results = await Promise.all([api.get('/me'), api.get('/me/wallet'), api.get('/shop')]);
    expect(results).toHaveLength(3);
    expect(refreshes).toBe(1);
  });

  it('renvoie le 401 d’origine si le rafraîchissement échoue, sans boucler', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(jsonResponse({ code: 'UNAUTHENTICATED', message: 'expirée' }, 401));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.get('/me')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ne rejoue qu’une fois si la requête reste refusée après rafraîchissement', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(unauthorized());
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.get('/me')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each(['/auth/login', '/auth/refresh', '/auth/register', '/auth/reset-password'])(
    'ne tente aucun rafraîchissement pour %s',
    async (path) => {
      const fetchMock = vi.fn().mockResolvedValue(unauthorized());
      vi.stubGlobal('fetch', fetchMock);

      await expect(api.post(path, {})).rejects.toMatchObject({ status: 401 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );

  it('permet la déconnexion après expiration du jeton d’accès', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.post('/auth/logout', {})).resolves.toBeUndefined();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/auth/logout',
      '/api/v1/auth/refresh',
      '/api/v1/auth/logout'
    ]);
  });
});
