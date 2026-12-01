import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { FILE_BACKED_SECRETS, resolveFileSecrets } from '../../src/config/file-secrets';
import { assertProductionEnvironment } from '../../src/config/production-env';

/**
 * Écart B-4 (audit du 30/11/2026) : le compose de production fournissait
 * `ASSETS_SEED_KEY_FILE`, que l'API ne lisait pas ; elle retombait sur la clé de
 * développement et refusait de démarrer.
 */
const ROOT = resolve(__dirname, '../../../..');

describe('secrets fournis par fichier (Docker secrets)', () => {
  it('lit `NAME_FILE` pour chaque secret de l’API, sans écraser une valeur explicite', () => {
    const files: Record<string, string> = {
      '/run/secrets/assets_seed_key': 'graine-de-production-0123456789\n',
      '/run/secrets/minio_access_key': 'acces-minio\n',
      '/run/secrets/livekit_api_key': 'cle-livekit\n'
    };
    const source = resolveFileSecrets(
      {
        ASSETS_SEED_KEY_FILE: '/run/secrets/assets_seed_key',
        MINIO_ACCESS_KEY_FILE: '/run/secrets/minio_access_key',
        LIVEKIT_API_KEY_FILE: '/run/secrets/livekit_api_key',
        SESSION_SECRET: 'valeur-explicite',
        SESSION_SECRET_FILE: '/run/secrets/ignored'
      },
      (path) => files[path]
    );

    expect(source.ASSETS_SEED_KEY).toBe('graine-de-production-0123456789');
    expect(source.MINIO_ACCESS_KEY).toBe('acces-minio');
    expect(source.LIVEKIT_API_KEY).toBe('cle-livekit');
    expect(source.SESSION_SECRET).toBe('valeur-explicite');
  });

  it('accepte chaque `*_FILE` que le compose de production transmet à l’API', () => {
    const compose = parse(
      readFileSync(resolve(ROOT, 'infra/docker-compose.prod.yml'), 'utf8')
    ) as {
      services: Record<string, { environment?: Record<string, string>; secrets?: string[] }>;
      secrets: Record<string, unknown>;
    };
    const api = compose.services.api!;
    const fileVariables = Object.keys(api.environment ?? {})
      .filter((name) => name.endsWith('_FILE'))
      .map((name) => name.slice(0, -'_FILE'.length));

    expect(fileVariables.length).toBeGreaterThan(0);
    for (const name of fileVariables) {
      expect({ name, lu: (FILE_BACKED_SECRETS as readonly string[]).includes(name) }).toEqual({
        name,
        lu: true
      });
    }
    // Chaque secret monté est déclaré au niveau du compose.
    for (const secret of api.secrets ?? []) {
      expect(compose.secrets).toHaveProperty(secret);
    }
    // Aucun réglage de production ne doit retomber sur une valeur de développement.
    expect(api.environment).toEqual(
      expect.objectContaining({
        MINIO_ACCESS_KEY_FILE: expect.any(String),
        LIVEKIT_API_KEY_FILE: expect.any(String),
        SMTP_HOST: expect.any(String)
      })
    );
  });
});

describe('garde de production : valeurs de développement restantes (écart B-4)', () => {
  const VALID = {
    NODE_ENV: 'production',
    WEB_ORIGIN: 'https://codequest.example',
    PUBLIC_APP_URL: 'https://codequest.example',
    SESSION_SECRET: 'X7p!aK9mQ2vL8wR5tY1zN4cB6hJ0sF3dG',
    AES_KEY_BASE64: 'YT9iMmMzZDFlNGY1YTY3ODlhYmNkZWYwMTIzNDU2Nzg5',
    MINIO_ACCESS_KEY: 'acces-minio-production',
    MINIO_SECRET_KEY: 's3cr3t-aleatoire-a-remplacer',
    ASSETS_SEED_KEY: 'seed-aleatoire-a-remplacer-0123456789',
    LIVEKIT_API_KEY: 'APIk3yProduction',
    LIVEKIT_API_SECRET: 'livekit-secret-aleatoire',
    SMTP_HOST: 'smtp.codequest.example',
    COOKIE_SECURE: true,
    VAPID_PRIVATE_KEY: 'private-key-aleatoire'
  };

  it('accepte une configuration complète', () => {
    expect(() => assertProductionEnvironment(VALID)).not.toThrow();
  });

  it.each([
    ['MINIO_ACCESS_KEY', 'codequest'],
    ['LIVEKIT_API_KEY', 'devkey'],
    ['SMTP_HOST', 'localhost']
  ])('refuse %s = %s en production', (key, value) => {
    expect(() => assertProductionEnvironment({ ...VALID, [key]: value })).toThrow(key);
  });
});
