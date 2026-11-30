import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';

/**
 * Écart B-6 (audit du 30/11/2026) : le déploiement staging tirait des images
 * jamais référencées par le compose (aucune clé `image:`), redémarrait donc les
 * anciennes images locales, et lançait `npx prisma` depuis un répertoire sans
 * schéma ni accès réseau.
 */
const ROOT = resolve(__dirname, '../../../..');
const read = (path: string): string => readFileSync(resolve(ROOT, path), 'utf8');

describe('déploiement des images publiées (écart B-6)', () => {
  const compose = parse(read('infra/docker-compose.prod.yml')) as {
    services: Record<string, { image?: string; build?: unknown }>;
  };

  it.each(['api', 'web', 'runner', 'assets'])(
    'le service %s utilise l’image GHCR publiée par la CI, au tag choisi par le déploiement',
    (service) => {
      const image = compose.services[service]?.image ?? '';
      expect(image).toMatch(new RegExp(`^ghcr\\.io/.+/codequest-${service}:\\$\\{CODEQUEST_IMAGE_TAG`));
    }
  );

  it('publie un tag par commit que le déploiement sait retrouver', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('type=sha,format=short');
    expect(ci).toMatch(/CODEQUEST_IMAGE_TAG=sha-/);
  });

  it('applique les migrations avec le CLI de l’image avant de démarrer la nouvelle version', () => {
    const ci = read('.github/workflows/ci.yml');
    const script = ci.slice(ci.indexOf('deploy-staging:'));
    expect(script).not.toContain('npx prisma');
    const migrate = script.indexOf('migrate deploy');
    const up = script.indexOf('up -d --remove-orphans');
    expect(migrate).toBeGreaterThan(0);
    expect(up).toBeGreaterThan(migrate);
    // Le CLI Prisma est présent dans l'image, sous apps/api (vérifié par docker run).
    expect(script).toContain('node_modules/prisma/build/index.js migrate deploy');
    expect(script).toContain('/run/secrets/database_url');
  });
});
