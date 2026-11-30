import { BadRequestException, ConflictException } from '@nestjs/common';
import { PrerequisiteGraphService } from '../../src/modules/challenges/prerequisite-graph.service';
import { ContentAdminService } from '../../src/modules/admin/content.admin.service';

/**
 * Audit 2026-11-29 (spéc. §4.12) — règles d'intégrité de l'administration des
 * contenus, sans base de données.
 */
describe('ContentAdminService', () => {
  const audit = { record: jest.fn().mockResolvedValue(undefined) };

  function service(prisma: Record<string, unknown>) {
    const full = { isUniqueConstraintError: () => false, ...prisma };
    return new ContentAdminService(full as never, audit as never, new PrerequisiteGraphService());
  }

  beforeEach(() => audit.record.mockClear());

  it('refuse un boss dont les parts de PV ne totalisent pas 100', async () => {
    const admin = service({});
    await expect(
      admin.createBoss('admin', {
        slug: 'gardien',
        name: 'Gardien',
        loreChapterId: '0199f100-0000-7000-8000-000000000001',
        maxHp: 1000,
        phases: [
          { challengeId: '0199f100-0000-7000-8000-000000000002', hpShare: 40, damageRule: {} },
          { challengeId: '0199f100-0000-7000-8000-000000000003', hpShare: 40, damageRule: {} }
        ]
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse un prérequis qui créerait un cycle', async () => {
    const admin = service({
      challenge: { findUnique: jest.fn().mockResolvedValue({ id: 'a' }) },
      challengePrerequisite: {
        // b exige déjà a : faire exiger b par a fermerait la boucle.
        findMany: jest.fn().mockResolvedValue([{ challengeId: 'b', requiredChallengeId: 'a' }]),
        create: jest.fn()
      }
    });
    await expect(admin.addPrerequisite('admin', 'a', { requiredChallengeId: 'b' })).rejects.toThrow(
      /Cycle/
    );
  });

  it('exige exactement une condition de prérequis', async () => {
    const admin = service({});
    await expect(
      admin.addPrerequisite('admin', 'a', { requiredLevel: 3, requiredLessonId: 'x' })
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse de supprimer une thématique encore utilisée et journalise sinon', async () => {
    const used = service({
      theme: {
        findUnique: jest.fn().mockResolvedValue({ id: 't', slug: 't', _count: { challenges: 1, lessons: 0 } })
      }
    });
    await expect(used.deleteTheme('admin', 't')).rejects.toThrow(ConflictException);

    const remove = jest.fn().mockResolvedValue({});
    const free = service({
      theme: {
        findUnique: jest.fn().mockResolvedValue({ id: 't', slug: 't', _count: { challenges: 0, lessons: 0 } }),
        delete: remove
      }
    });
    await free.deleteTheme('admin', 't');
    expect(remove).toHaveBeenCalledWith({ where: { id: 't' } });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'admin.theme.deleted', actorId: 'admin' })
    );
  });

  it('valide la banque de questions d’un cours', async () => {
    const admin = service({});
    await expect(
      admin.createLesson('admin', {
        themeId: '0199f100-0000-7000-8000-000000000001',
        slug: 'cours',
        title: 'Cours',
        contentMd: '# Cours',
        quiz: { passScore: 70, questions: [{ id: 'q1', prompt: '?', choices: ['A'], answerIndex: 0 }] }
      })
    ).rejects.toThrow(/au moins deux réponses/);
  });

  it('archive un objet de boutique au lieu de le supprimer', async () => {
    const update = jest.fn().mockResolvedValue({ id: 'i', isActive: false });
    const admin = service({
      shopItem: { findUnique: jest.fn().mockResolvedValue({ id: 'i' }), update }
    });
    await admin.deactivateShopItem('admin', 'i');
    expect(update).toHaveBeenCalledWith({ where: { id: 'i' }, data: { isActive: false } });
  });
});
