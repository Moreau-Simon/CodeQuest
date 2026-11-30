/**
 * Promotion du premier administrateur (audit 2026-11-29).
 *
 * `pnpm --filter @codequest/api ops:grant-admin <email|pseudo>` attribue le
 * rôle `admin` à un compte **existant et confirmé**. Aucun mot de passe n'est
 * créé ni affiché ; l'opération est tracée dans le journal d'audit.
 */
import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import '../config/env';
import { uuidv7 } from '../common/uuid';

async function main(): Promise<void> {
  const identifier = process.argv[2]?.trim();
  if (!identifier) {
    console.error('Usage : pnpm --filter @codequest/api ops:grant-admin <email|pseudo>');
    process.exitCode = 2;
    return;
  }

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: identifier.toLowerCase() }, { pseudonym: identifier }], deletedAt: null },
      select: { id: true, pseudonym: true, emailVerifiedAt: true }
    });
    if (!user) throw new Error('Compte introuvable : inscrivez-vous d’abord via l’interface');
    if (!user.emailVerifiedAt) {
      throw new Error('Compte non confirmé : validez le lien reçu par e-mail (MailHog en local)');
    }
    const role = await prisma.role.findUnique({ where: { key: 'admin' } });
    if (!role) throw new Error('Rôle admin absent : lancez d’abord le seed (prisma:seed)');

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      create: { userId: user.id, roleId: role.id, grantedBy: null },
      update: {}
    });
    await prisma.auditLog.create({
      data: {
        id: uuidv7(),
        actorId: null,
        action: 'role.granted',
        targetType: 'user',
        targetId: user.id,
        metadata: { role: 'admin', via: 'ops:grant-admin' }
      }
    });
    // eslint-disable-next-line no-console -- sortie attendue d'un outil en ligne de commande
    console.log(`Rôle admin attribué à « ${user.pseudonym} ».`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
