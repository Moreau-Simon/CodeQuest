import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { uuidv7 } from '../../common/uuid';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  PrerequisiteGraphService,
  validatePrerequisiteExclusivity
} from '../challenges/prerequisite-graph.service';
import { parsePositioningTest } from '../lessons/quiz';
import type {
  BossPhaseDto,
  CreateBossDto,
  CreateLessonDto,
  CreateLoreChapterDto,
  CreatePrerequisiteDto,
  CreateShopItemDto,
  CreateThemeDto,
  UpdateBossDto,
  UpdateLessonDto,
  UpdateLoreChapterDto,
  UpdateShopItemDto,
  UpdateThemeDto
} from './content.admin.dto';

type Json = Prisma.InputJsonValue;

/** Arguments inutiles retirés pour ne jamais écrire `undefined` en base. */
function defined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

function json(value: Record<string, unknown> | null | undefined): Json | typeof Prisma.JsonNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.JsonNull;
  return value as Json;
}

/**
 * Administration des contenus (spéc. §4.12, audit 2026-11-29) : thématiques,
 * cours, chapitres de lore, prérequis, boss et boutique.
 *
 * Toute écriture est journalisée dans `audit_logs` (§9) ; les suppressions qui
 * casseraient l'intégrité (défis rattachés, engagements de boss, achats) sont
 * refusées en 409 ou remplacées par un archivage.
 */
@Injectable()
export class ContentAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly graph: PrerequisiteGraphService
  ) {}

  // -------------------------------------------------------------------------
  // Défis (liste pour l'éditeur)
  // -------------------------------------------------------------------------

  listChallenges() {
    return this.prisma.challenge.findMany({
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        type: true,
        difficulty: true,
        status: true,
        themeId: true,
        currentVersion: true,
        createdAt: true
      }
    });
  }

  // -------------------------------------------------------------------------
  // Thématiques
  // -------------------------------------------------------------------------

  listThemes() {
    return this.prisma.theme.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { challenges: true, lessons: true } } }
    });
  }

  async createTheme(actorId: string, dto: CreateThemeDto) {
    const theme = await this.unique('THEME_SLUG_TAKEN', () =>
      this.prisma.theme.create({
        data: {
          id: uuidv7(),
          slug: dto.slug,
          name: dto.name,
          loreRegionChapterId: dto.loreRegionChapterId ?? null,
          sortOrder: dto.sortOrder ?? 0
        }
      })
    );
    await this.record(actorId, 'admin.theme.created', 'theme', theme.id, { slug: theme.slug });
    return theme;
  }

  async updateTheme(actorId: string, id: string, dto: UpdateThemeDto) {
    await this.require(this.prisma.theme.findUnique({ where: { id } }), 'THEME_NOT_FOUND');
    const theme = await this.prisma.theme.update({ where: { id }, data: defined({ ...dto }) });
    await this.record(actorId, 'admin.theme.updated', 'theme', id, { fields: Object.keys(dto) });
    return theme;
  }

  async deleteTheme(actorId: string, id: string): Promise<void> {
    const theme = await this.require(
      this.prisma.theme.findUnique({
        where: { id },
        include: { _count: { select: { challenges: true, lessons: true } } }
      }),
      'THEME_NOT_FOUND'
    );
    if (theme._count.challenges > 0 || theme._count.lessons > 0) {
      throw new ConflictException({
        code: 'THEME_IN_USE',
        message: 'Des défis ou des cours utilisent encore cette thématique'
      });
    }
    await this.prisma.theme.delete({ where: { id } });
    await this.record(actorId, 'admin.theme.deleted', 'theme', id, { slug: theme.slug });
  }

  // -------------------------------------------------------------------------
  // Cours
  // -------------------------------------------------------------------------

  listLessons() {
    return this.prisma.lesson.findMany({
      orderBy: [{ themeId: 'asc' }, { order: 'asc' }],
      select: {
        id: true,
        themeId: true,
        slug: true,
        title: true,
        order: true,
        status: true,
        estimatedMinutes: true,
        quiz: true,
        createdAt: true
      }
    });
  }

  async getLesson(id: string) {
    return this.require(this.prisma.lesson.findUnique({ where: { id } }), 'LESSON_NOT_FOUND');
  }

  async createLesson(actorId: string, dto: CreateLessonDto) {
    this.assertQuiz(dto.quiz);
    const lesson = await this.unique('LESSON_SLUG_TAKEN', () =>
      this.prisma.lesson.create({
        data: {
          id: uuidv7(),
          themeId: dto.themeId,
          slug: dto.slug,
          title: dto.title,
          contentMd: dto.contentMd,
          order: dto.order ?? 0,
          quiz: json(dto.quiz) ?? Prisma.JsonNull,
          estimatedMinutes: dto.estimatedMinutes ?? 15,
          status: dto.status ?? 'draft'
        }
      })
    );
    await this.record(actorId, 'admin.lesson.created', 'lesson', lesson.id, { slug: lesson.slug });
    return lesson;
  }

  async updateLesson(actorId: string, id: string, dto: UpdateLessonDto) {
    await this.getLesson(id);
    this.assertQuiz(dto.quiz);
    const lesson = await this.prisma.lesson.update({
      where: { id },
      data: defined({ ...dto, quiz: json(dto.quiz) })
    });
    await this.record(actorId, 'admin.lesson.updated', 'lesson', id, { fields: Object.keys(dto) });
    return lesson;
  }

  /** Archivage : la progression des joueurs et les prérequis restent intacts. */
  async archiveLesson(actorId: string, id: string) {
    await this.getLesson(id);
    const lesson = await this.prisma.lesson.update({ where: { id }, data: { status: 'archived' } });
    await this.record(actorId, 'admin.lesson.archived', 'lesson', id);
    return lesson;
  }

  // -------------------------------------------------------------------------
  // Lore
  // -------------------------------------------------------------------------

  listLoreChapters() {
    return this.prisma.loreChapter.findMany({ orderBy: [{ order: 'asc' }] });
  }

  async createLoreChapter(actorId: string, dto: CreateLoreChapterDto) {
    const chapter = await this.unique('LORE_SLUG_TAKEN', () =>
      this.prisma.loreChapter.create({
        data: {
          id: uuidv7(),
          slug: dto.slug,
          title: dto.title,
          contentMd: dto.contentMd,
          requiredLevel: dto.requiredLevel ?? 1,
          order: dto.order ?? 0,
          audioKey: dto.audioKey ?? null
        }
      })
    );
    await this.record(actorId, 'admin.lore.created', 'lore_chapter', chapter.id, {
      slug: chapter.slug
    });
    return chapter;
  }

  async updateLoreChapter(actorId: string, id: string, dto: UpdateLoreChapterDto) {
    await this.require(this.prisma.loreChapter.findUnique({ where: { id } }), 'LORE_NOT_FOUND');
    const chapter = await this.prisma.loreChapter.update({
      where: { id },
      data: defined({ ...dto })
    });
    await this.record(actorId, 'admin.lore.updated', 'lore_chapter', id, {
      fields: Object.keys(dto)
    });
    return chapter;
  }

  async deleteLoreChapter(actorId: string, id: string): Promise<void> {
    const chapter = await this.require(
      this.prisma.loreChapter.findUnique({
        where: { id },
        include: { _count: { select: { bosses: true, prerequisites: true } } }
      }),
      'LORE_NOT_FOUND'
    );
    if (chapter._count.bosses > 0 || chapter._count.prerequisites > 0) {
      throw new ConflictException({
        code: 'LORE_IN_USE',
        message: 'Un boss ou un prérequis dépend encore de ce chapitre'
      });
    }
    await this.prisma.loreChapter.delete({ where: { id } });
    await this.record(actorId, 'admin.lore.deleted', 'lore_chapter', id, { slug: chapter.slug });
  }

  // -------------------------------------------------------------------------
  // Prérequis (DAG, FR-023/FR-024)
  // -------------------------------------------------------------------------

  async listPrerequisites(challengeId: string) {
    await this.require(
      this.prisma.challenge.findUnique({ where: { id: challengeId } }),
      'CHALLENGE_NOT_FOUND'
    );
    return this.prisma.challengePrerequisite.findMany({
      where: { challengeId },
      orderBy: { createdAt: 'asc' }
    });
  }

  async addPrerequisite(actorId: string, challengeId: string, dto: CreatePrerequisiteDto) {
    validatePrerequisiteExclusivity(dto);
    await this.require(
      this.prisma.challenge.findUnique({ where: { id: challengeId } }),
      'CHALLENGE_NOT_FOUND'
    );
    if (dto.requiredChallengeId) {
      if (dto.requiredChallengeId === challengeId) {
        throw new BadRequestException({
          code: 'PREREQUISITE_CYCLE_DETECTED',
          message: 'Un défi ne peut pas être son propre prérequis'
        });
      }
      const edges = await this.prisma.challengePrerequisite.findMany({
        where: { requiredChallengeId: { not: null } },
        select: { challengeId: true, requiredChallengeId: true }
      });
      this.graph.assertAcyclic([
        ...edges.map((edge) => ({
          challengeId: edge.challengeId,
          requiredChallengeId: edge.requiredChallengeId!
        })),
        { challengeId, requiredChallengeId: dto.requiredChallengeId }
      ]);
    }

    const prerequisite = await this.prisma.challengePrerequisite.create({
      data: {
        id: uuidv7(),
        challengeId,
        requiredChallengeId: dto.requiredChallengeId ?? null,
        requiredLevel: dto.requiredLevel ?? null,
        requiredLessonId: dto.requiredLessonId ?? null,
        requiredLoreChapterId: dto.requiredLoreChapterId ?? null
      }
    });
    await this.record(actorId, 'admin.prerequisite.created', 'challenge', challengeId, {
      prerequisiteId: prerequisite.id
    });
    return prerequisite;
  }

  async removePrerequisite(actorId: string, id: string): Promise<void> {
    const prerequisite = await this.require(
      this.prisma.challengePrerequisite.findUnique({ where: { id } }),
      'PREREQUISITE_NOT_FOUND'
    );
    await this.prisma.challengePrerequisite.delete({ where: { id } });
    await this.record(actorId, 'admin.prerequisite.deleted', 'challenge', prerequisite.challengeId, {
      prerequisiteId: id
    });
  }

  // -------------------------------------------------------------------------
  // Boss
  // -------------------------------------------------------------------------

  listBosses() {
    return this.prisma.boss.findMany({
      orderBy: [{ createdAt: 'asc' }],
      include: { phases: { orderBy: { order: 'asc' } } }
    });
  }

  async createBoss(actorId: string, dto: CreateBossDto) {
    this.assertPhases(dto.phases);
    const id = uuidv7();
    const boss = await this.unique('BOSS_SLUG_TAKEN', () =>
      this.prisma.$transaction(async (tx) => {
        await tx.boss.create({
          data: {
            id,
            slug: dto.slug,
            name: dto.name,
            loreChapterId: dto.loreChapterId,
            maxHp: dto.maxHp,
            rewards: json(dto.rewards) ?? Prisma.JsonNull
          }
        });
        await tx.bossPhase.createMany({ data: this.phaseRows(id, dto.phases) });
        return tx.boss.findUniqueOrThrow({
          where: { id },
          include: { phases: { orderBy: { order: 'asc' } } }
        });
      })
    );
    await this.record(actorId, 'admin.boss.created', 'boss', id, { slug: dto.slug });
    return boss;
  }

  async updateBoss(actorId: string, id: string, dto: UpdateBossDto) {
    const existing = await this.require(
      this.prisma.boss.findUnique({
        where: { id },
        include: { _count: { select: { engagements: true } } }
      }),
      'BOSS_NOT_FOUND'
    );
    if (dto.phases) {
      this.assertPhases(dto.phases);
      if (existing._count.engagements > 0) {
        throw new ConflictException({
          code: 'BOSS_ENGAGED',
          message: 'Des joueurs ont déjà affronté ce boss : ses phases ne peuvent plus changer'
        });
      }
    }
    const { phases, rewards, ...fields } = dto;
    const boss = await this.prisma.$transaction(async (tx) => {
      await tx.boss.update({ where: { id }, data: defined({ ...fields, rewards: json(rewards) }) });
      if (phases) {
        await tx.bossPhase.deleteMany({ where: { bossId: id } });
        await tx.bossPhase.createMany({ data: this.phaseRows(id, phases) });
      }
      return tx.boss.findUniqueOrThrow({
        where: { id },
        include: { phases: { orderBy: { order: 'asc' } } }
      });
    });
    await this.record(actorId, 'admin.boss.updated', 'boss', id, { fields: Object.keys(dto) });
    return boss;
  }

  async deleteBoss(actorId: string, id: string): Promise<void> {
    const boss = await this.require(
      this.prisma.boss.findUnique({
        where: { id },
        include: { _count: { select: { engagements: true } } }
      }),
      'BOSS_NOT_FOUND'
    );
    if (boss._count.engagements > 0) {
      throw new ConflictException({
        code: 'BOSS_ENGAGED',
        message: 'Des joueurs ont déjà affronté ce boss : il ne peut pas être supprimé'
      });
    }
    await this.prisma.boss.delete({ where: { id } });
    await this.record(actorId, 'admin.boss.deleted', 'boss', id, { slug: boss.slug });
  }

  // -------------------------------------------------------------------------
  // Boutique
  // -------------------------------------------------------------------------

  listShopItems() {
    return this.prisma.shopItem.findMany({ orderBy: [{ kind: 'asc' }, { priceBits: 'asc' }] });
  }

  async createShopItem(actorId: string, dto: CreateShopItemDto) {
    this.assertAvailability(dto.availableFrom, dto.availableUntil);
    const item = await this.unique('SHOP_SKU_TAKEN', () =>
      this.prisma.shopItem.create({
        data: {
          id: uuidv7(),
          sku: dto.sku,
          name: dto.name,
          kind: dto.kind,
          priceBits: dto.priceBits,
          isActive: dto.isActive ?? true,
          metadata: (dto.metadata ?? {}) as Json,
          availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null,
          availableUntil: dto.availableUntil ? new Date(dto.availableUntil) : null
        }
      })
    );
    await this.record(actorId, 'admin.shop.created', 'shop_item', item.id, { sku: item.sku });
    return item;
  }

  async updateShopItem(actorId: string, id: string, dto: UpdateShopItemDto) {
    const existing = await this.require(
      this.prisma.shopItem.findUnique({ where: { id } }),
      'SHOP_ITEM_NOT_FOUND'
    );
    this.assertAvailability(
      dto.availableFrom === undefined ? existing.availableFrom?.toISOString() : dto.availableFrom,
      dto.availableUntil === undefined ? existing.availableUntil?.toISOString() : dto.availableUntil
    );
    const item = await this.prisma.shopItem.update({
      where: { id },
      data: defined({
        name: dto.name,
        priceBits: dto.priceBits,
        isActive: dto.isActive,
        metadata: dto.metadata as Json | undefined,
        availableFrom:
          dto.availableFrom === undefined ? undefined : dto.availableFrom ? new Date(dto.availableFrom) : null,
        availableUntil:
          dto.availableUntil === undefined
            ? undefined
            : dto.availableUntil
              ? new Date(dto.availableUntil)
              : null
      })
    });
    await this.record(actorId, 'admin.shop.updated', 'shop_item', id, { fields: Object.keys(dto) });
    return item;
  }

  /** Retrait de la vente : les possessions et le registre restent intacts. */
  async deactivateShopItem(actorId: string, id: string) {
    await this.require(this.prisma.shopItem.findUnique({ where: { id } }), 'SHOP_ITEM_NOT_FOUND');
    const item = await this.prisma.shopItem.update({ where: { id }, data: { isActive: false } });
    await this.record(actorId, 'admin.shop.deactivated', 'shop_item', id);
    return item;
  }

  // -------------------------------------------------------------------------
  // Rôles (lecture)
  // -------------------------------------------------------------------------

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        permissions: { include: { permission: { select: { key: true } } } },
        _count: { select: { users: true } }
      }
    });
    return roles.map((role) => ({
      key: role.key,
      label: role.label,
      isGlobal: role.isGlobal,
      users: role._count.users,
      permissions: role.permissions.map((link) => link.permission.key).sort()
    }));
  }

  // -------------------------------------------------------------------------
  // Utilitaires
  // -------------------------------------------------------------------------

  private assertQuiz(quiz: Record<string, unknown> | null | undefined): void {
    if (quiz === undefined || quiz === null) return;
    // Lève une 400 explicite si la banque de questions est mal formée.
    parsePositioningTest(quiz as Prisma.JsonValue);
  }

  private assertPhases(phases: BossPhaseDto[]): void {
    const total = phases.reduce((sum, phase) => sum + phase.hpShare, 0);
    if (Math.abs(total - 100) > 0.01) {
      throw new BadRequestException({
        code: 'BOSS_HP_SHARES_INVALID',
        message: 'La somme des parts de PV des phases doit valoir 100'
      });
    }
  }

  private phaseRows(bossId: string, phases: BossPhaseDto[]) {
    return phases.map((phase, index) => ({
      id: uuidv7(),
      bossId,
      order: index + 1,
      challengeId: phase.challengeId,
      hpShare: new Prisma.Decimal(phase.hpShare),
      damageRule: phase.damageRule as Json
    }));
  }

  private assertAvailability(from?: string | null, until?: string | null): void {
    if (from && until && new Date(until).getTime() <= new Date(from).getTime()) {
      throw new BadRequestException({
        code: 'SHOP_AVAILABILITY_INVALID',
        message: 'La fin de disponibilité doit suivre son début'
      });
    }
  }

  private async require<T>(query: Promise<T | null>, code: string): Promise<T> {
    const value = await query;
    if (!value) throw new NotFoundException({ code, message: 'Ressource introuvable' });
    return value;
  }

  private async unique<T>(code: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (this.prisma.isUniqueConstraintError(error)) {
        throw new ConflictException({ code, message: 'Cet identifiant est déjà utilisé' });
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new BadRequestException({
          code: 'REFERENCE_NOT_FOUND',
          message: 'Une ressource référencée est introuvable'
        });
      }
      throw error;
    }
  }

  private record(
    actorId: string,
    action: string,
    targetType: string,
    targetId: string,
    metadata: Record<string, unknown> = {}
  ): Promise<void> {
    return this.audit.record({ actorId, action, targetType, targetId, metadata });
  }
}
