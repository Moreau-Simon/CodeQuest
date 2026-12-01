import { t } from '../i18n';

/** Enveloppe d'erreur normalisée du contrat `contracts/openapi.yaml`. */
export interface ErrorEnvelope {
  code: string;
  message: string;
  details?: Record<string, unknown> & { requestId?: string };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorEnvelope['details'];

  constructor(status: number, envelope: ErrorEnvelope) {
    super(envelope.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = envelope.code;
    this.details = envelope.details;
  }
}

/**
 * Message affichable pour une erreur API. Le contrat renvoie parfois un message
 * générique (« Requête invalide ») et range les vraies raisons dans
 * `details.errors` : on les remonte à l'utilisateur au lieu du générique.
 */
export function apiErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return t('common.error');

  const errors = error.details?.errors;
  if (Array.isArray(errors)) {
    const details = errors
      .map((entry) => (typeof entry === 'string' ? entry : ''))
      .filter(Boolean);
    if (details.length > 0) return details.join(' ');
  }

  return error.message === 'Requête invalide' ? t('common.error') : error.message;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** En-tête `Idempotency-Key` pour les opérations d'achat (contrat OpenAPI). */
  idempotencyKey?: string;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}

/**
 * Routes d'authentification : un 401 y est une réponse métier (identifiants,
 * jeton invalide) et ne doit jamais déclencher de rafraîchissement.
 * `/auth/logout` n'y figure pas : après expiration du jeton d'accès, on
 * rafraîchit puis on rejoue, sinon la session serveur resterait valide.
 */
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email'
];

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Écart B-7 : le jeton d'accès dure 15 min. Un seul `POST /auth/refresh` est
 * partagé par toutes les requêtes expirées au même moment ; le cookie de
 * rafraîchissement (HttpOnly, limité à `/api/v1/auth`) fait la rotation.
 */
function refreshSessionOnce(): Promise<boolean> {
  refreshInFlight ??= fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json' }
  })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

/**
 * Client HTTP de l'API (T043).
 *
 * - envoie toujours les cookies `HttpOnly` (`credentials: 'include'`) ;
 * - sérialise le JSON et pose les en-têtes attendus ;
 * - sur 401, rafraîchit la session une fois puis rejoue la requête (B-7) ;
 * - convertit l'enveloppe `{ code, message, details }` en `ApiError` ;
 * - renvoie `undefined` pour les réponses sans corps (204).
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, idempotencyKey, headers, ...init } = options;

  const requestHeaders = new Headers(headers);
  requestHeaders.set('Accept', 'application/json');
  if (body !== undefined) requestHeaders.set('Content-Type', 'application/json');
  if (idempotencyKey) requestHeaders.set('Idempotency-Key', idempotencyKey);

  const send = (): Promise<Response> =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body)
    });

  let response = await send();
  if (
    response.status === 401 &&
    !NO_REFRESH_PATHS.some((route) => path.startsWith(route)) &&
    (await refreshSessionOnce())
  ) {
    response = await send();
  }

  if (response.status === 204 || response.headers.get('Content-Length') === '0') {
    return undefined as T;
  }

  const contentType = response.headers.get('Content-Type') ?? '';
  const payload: unknown = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    if (isErrorEnvelope(payload)) {
      throw new ApiError(response.status, payload);
    }
    throw new ApiError(response.status, {
      code: 'INTERNAL_ERROR',
      message: typeof payload === 'string' && payload ? payload : t('common.error')
    });
  }

  return payload as T;
}

export const api = {
  get: <T>(path: string, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  delete: <T>(path: string, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' })
};
