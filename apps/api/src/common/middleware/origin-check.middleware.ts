import type { NextFunction, Request, Response } from 'express';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return 'invalid';
  }
}

/**
 * Protection CSRF (spéc. §9) en complément de `SameSite=Lax` : toute requête
 * modifiante émise par un navigateur doit provenir d'une origine autorisée.
 *
 * Les navigateurs envoient toujours `Origin` sur un `fetch` cross-site ; une
 * requête sans `Origin` ni `Referer` (client non navigateur, tests) n'est pas
 * concernée par le CSRF et reste acceptée. Une requête de même origine
 * (front servi par le même hôte que l'API) est acceptée.
 */
export function createOriginCheck(allowedOrigins: readonly string[]) {
  const allowed = new Set(allowedOrigins.map((value) => originOf(value)).filter(Boolean) as string[]);
  return (request: Request, response: Response, next: NextFunction): void => {
    if (!UNSAFE_METHODS.has(request.method)) return next();
    const origin = originOf(request.headers.origin) ?? originOf(request.headers.referer);
    if (origin === null || allowed.has(origin)) return next();
    // Même origine derrière le reverse proxy (front et API servis ensemble) :
    // un site tiers ne peut pas forger l'en-tête Host du navigateur victime.
    const forwarded = request.headers['x-forwarded-host'];
    const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded) ?? request.headers.host;
    if (host && origin !== 'invalid' && new URL(origin).host === host) return next();
    response.status(403).json({
      code: 'CSRF_ORIGIN_REJECTED',
      message: 'Origine de la requête non autorisée'
    });
  };
}
