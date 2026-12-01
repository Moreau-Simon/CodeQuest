import { Prisma } from '@prisma/client';
import { PrismaService, databaseUrlFrom } from './prisma.service';

describe('URL de base de données (écart B-4)', () => {
  it('lit `DATABASE_URL_FILE` quand `DATABASE_URL` est absente (Docker secrets)', () => {
    const files: Record<string, string> = { '/run/secrets/database_url': 'postgresql://prod/db\n' };
    expect(
      databaseUrlFrom({ DATABASE_URL_FILE: '/run/secrets/database_url' }, (path) => files[path])
    ).toBe('postgresql://prod/db');
  });

  it('garde `DATABASE_URL` quand elle est fournie', () => {
    expect(databaseUrlFrom({ DATABASE_URL: 'postgresql://local/db' }, () => 'ignoré')).toBe(
      'postgresql://local/db'
    );
  });

  it('laisse Prisma utiliser sa configuration quand rien n’est fourni', () => {
    expect(databaseUrlFrom({}, () => undefined)).toBeUndefined();
  });
});

function prismaError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('erreur simulée', {
    code,
    clientVersion: 'test',
    meta
  });
}

describe('PrismaService', () => {
  const service = new PrismaService();

  afterAll(async () => {
    await service.$disconnect();
  });

  it('reconnaît une violation de contrainte unique (P2002)', () => {
    const error = prismaError('P2002', { target: ['email'] });
    expect(service.isUniqueConstraintError(error)).toBe(true);
    expect(service.uniqueConstraintTarget(error)).toEqual(['email']);
  });

  it('ne confond pas les autres erreurs Prisma avec P2002', () => {
    const error = prismaError('P2025');
    expect(service.isUniqueConstraintError(error)).toBe(false);
    expect(service.uniqueConstraintTarget(error)).toEqual([]);
  });

  it('ignore les erreurs non Prisma', () => {
    expect(service.isUniqueConstraintError(new Error('boom'))).toBe(false);
    expect(service.isUniqueConstraintError(null)).toBe(false);
  });
});
