import { existsSync, readFileSync } from 'node:fs';

/**
 * Variables lisibles depuis un fichier (Docker secrets, `NAME_FILE`).
 *
 * Écart B-4 : `ASSETS_SEED_KEY`, `MINIO_ACCESS_KEY`, `LIVEKIT_API_KEY` et
 * `SMTP_USER` manquaient ; le compose de production les fournissait par fichier
 * et l'API retombait sur ses valeurs de développement.
 */
export const FILE_BACKED_SECRETS = [
  'DATABASE_URL',
  'SESSION_SECRET',
  'JWT_SECRET',
  'AES_KEY_BASE64',
  'MINIO_ACCESS_KEY',
  'MINIO_SECRET_KEY',
  'ASSETS_SEED_KEY',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'VAPID_PRIVATE_KEY',
  'VAPID_PUBLIC_KEY',
  'SMTP_USER',
  'SMTP_PASSWORD'
] as const;

export type FileReader = (path: string) => string | undefined;

const readIfPresent: FileReader = (path) =>
  existsSync(path) ? readFileSync(path, 'utf8') : undefined;

/** `NAME_FILE` n'est lu que si `NAME` n'est pas déjà défini. */
export function resolveFileSecrets(
  source: NodeJS.ProcessEnv,
  read: FileReader = readIfPresent
): NodeJS.ProcessEnv {
  const resolved: NodeJS.ProcessEnv = { ...source };
  for (const name of FILE_BACKED_SECRETS) {
    const path = resolved[`${name}_FILE`];
    if (resolved[name] || !path) continue;
    const content = read(path);
    if (content !== undefined) resolved[name] = content.trim();
  }
  return resolved;
}
