import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested
} from 'class-validator';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MESSAGE = 'Le slug ne contient que des minuscules, chiffres et tirets';

// ---------------------------------------------------------------------------
// Thématiques
// ---------------------------------------------------------------------------

export class CreateThemeDto {
  @IsString()
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(60)
  slug!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsUUID()
  loreRegionChapterId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateThemeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsUUID()
  loreRegionChapterId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

// ---------------------------------------------------------------------------
// Cours
// ---------------------------------------------------------------------------

export const LESSON_STATUSES = ['draft', 'published', 'archived'] as const;

export class CreateLessonDto {
  @IsUUID()
  themeId!: string;

  @IsString()
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(80)
  slug!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100_000)
  contentMd!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;

  /** Banque de questions (mini-quiz et test de positionnement), voir `quiz.ts`. */
  @IsOptional()
  @IsObject()
  quiz?: Record<string, unknown> | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  estimatedMinutes?: number;

  @IsOptional()
  @IsIn([...LESSON_STATUSES])
  status?: (typeof LESSON_STATUSES)[number];
}

export class UpdateLessonDto {
  @IsOptional()
  @IsUUID()
  themeId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100_000)
  contentMd?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;

  @IsOptional()
  @IsObject()
  quiz?: Record<string, unknown> | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  estimatedMinutes?: number;

  @IsOptional()
  @IsIn([...LESSON_STATUSES])
  status?: (typeof LESSON_STATUSES)[number];
}

// ---------------------------------------------------------------------------
// Lore
// ---------------------------------------------------------------------------

export class CreateLoreChapterDto {
  @IsString()
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(80)
  slug!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100_000)
  contentMd!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  requiredLevel?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  audioKey?: string | null;
}

export class UpdateLoreChapterDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100_000)
  contentMd?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  requiredLevel?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  audioKey?: string | null;
}

// ---------------------------------------------------------------------------
// Prérequis
// ---------------------------------------------------------------------------

export class CreatePrerequisiteDto {
  @IsOptional()
  @IsUUID()
  requiredChallengeId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  requiredLevel?: number;

  @IsOptional()
  @IsUUID()
  requiredLessonId?: string;

  @IsOptional()
  @IsUUID()
  requiredLoreChapterId?: string;
}

// ---------------------------------------------------------------------------
// Boss
// ---------------------------------------------------------------------------

export class BossPhaseDto {
  @IsUUID()
  challengeId!: string;

  /** Part des PV du boss retirée par cette phase (somme = 100). */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100)
  hpShare!: number;

  /** Règle de dégâts (ex. `{ "kind": "per_100_score", "failureDamage": 15 }`). */
  @IsObject()
  damageRule!: Record<string, unknown>;
}

export class CreateBossDto {
  @IsString()
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(80)
  slug!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsUUID()
  loreChapterId!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxHp!: number;

  @IsOptional()
  @IsObject()
  rewards?: Record<string, unknown> | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => BossPhaseDto)
  phases!: BossPhaseDto[];
}

export class UpdateBossDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsUUID()
  loreChapterId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxHp?: number;

  @IsOptional()
  @IsObject()
  rewards?: Record<string, unknown> | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => BossPhaseDto)
  phases?: BossPhaseDto[];
}

// ---------------------------------------------------------------------------
// Boutique
// ---------------------------------------------------------------------------

export const SHOP_ITEM_KINDS = [
  'hint',
  'potion',
  'avatar',
  'title',
  'editor_theme',
  'early_access'
] as const;

export class CreateShopItemDto {
  @IsString()
  @Matches(/^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/, { message: 'SKU invalide' })
  @MaxLength(80)
  sku!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsIn([...SHOP_ITEM_KINDS])
  kind!: (typeof SHOP_ITEM_KINDS)[number];

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  priceBits!: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsDateString()
  availableFrom?: string | null;

  @IsOptional()
  @IsDateString()
  availableUntil?: string | null;
}

export class UpdateShopItemDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  priceBits?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsDateString()
  availableFrom?: string | null;

  @IsOptional()
  @IsDateString()
  availableUntil?: string | null;
}
