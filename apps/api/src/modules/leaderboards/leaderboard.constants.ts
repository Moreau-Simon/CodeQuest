import type { LeaderboardScopeType, SubjectType } from '@prisma/client';

/** UUID sentinelle de la portée globale (voir `LeaderboardEntry.scopeId`). */
export const GLOBAL_SCOPE_ID = '00000000-0000-0000-0000-000000000000';

export type LeaderboardPeriod = 'week' | 'month' | 'season' | 'all';

export const LEADERBOARD_PERIODS: readonly LeaderboardPeriod[] = ['week', 'month', 'season', 'all'];

export const LEADERBOARD_SCOPES: readonly LeaderboardScopeType[] = [
  'global',
  'theme',
  'season',
  'event',
  'team'
];

/**
 * Encodage du ZSET (R7, corrigé par l'audit 2026-11-29) :
 * `score_centièmes × 10^9 + (PLAFOND − secondes depuis le 2026-01-01)`.
 *
 * Un double représente exactement les entiers jusqu'à 2^53 ≈ 9,007 × 10^15 :
 * l'encodage reste exact jusqu'à **90 071 points** cumulés (contre ≈ 9 007
 * avec l'ancien multiplicateur 10^10 et un horodatage Unix complet), avec un
 * départage à la seconde jusqu'en 2057. Trier par score décroissant donne :
 * score métier décroissant, puis soumission retenue la plus ancienne (FR-048).
 * Au-delà du plafond exact, l'ordre par score reste juste ; seul le départage
 * fin peut s'arrondir, et le miroir PostgreSQL (`tiebreak_at`) fait foi.
 */
export const SCORE_CENTS_SCALE = 1_000_000_000;
export const TIEBREAK_EPOCH_SECONDS = Date.UTC(2026, 0, 1) / 1_000;
export const TIEBREAK_CEILING_SECONDS = 999_999_999;
/** Score maximal encodé sans perte (en points). */
export const MAX_EXACT_SCORE = Math.floor(Number.MAX_SAFE_INTEGER / SCORE_CENTS_SCALE) / 100;

export function encodeLeaderboardScore(score: number | string, tiebreakAt: Date): number {
  const cents = Math.round(Number(score) * 100);
  const elapsed = Math.floor(tiebreakAt.getTime() / 1_000) - TIEBREAK_EPOCH_SECONDS;
  const seconds = Math.min(Math.max(elapsed, 0), TIEBREAK_CEILING_SECONDS);
  return cents * SCORE_CENTS_SCALE + (TIEBREAK_CEILING_SECONDS - seconds);
}

export interface DecodedLeaderboardScore {
  score: number;
  achievedAt: Date;
}

export function decodeLeaderboardScore(encoded: number | string): DecodedLeaderboardScore {
  const value = Math.trunc(Number(encoded));
  const cents = Math.floor(value / SCORE_CENTS_SCALE);
  const tiebreak = value - cents * SCORE_CENTS_SCALE;
  const seconds = TIEBREAK_CEILING_SECONDS - tiebreak + TIEBREAK_EPOCH_SECONDS;
  return { score: cents / 100, achievedAt: new Date(seconds * 1_000) };
}

/** Clé Redis du classement (le préfixe global est appliqué par `RedisService`). */
export function leaderboardKey(
  scope: LeaderboardScopeType,
  scopeId: string,
  subjectType: SubjectType = 'player'
): string {
  // `v2` : l'encodage a changé, les anciens ZSET sont ignorés puis reconstruits.
  return `lb:v2:${scope}:${scopeId}:${subjectType}`;
}

/** Room temps réel d'une vue de classement (FR-049). */
export function leaderboardRoom(
  scope: LeaderboardScopeType,
  scopeId: string,
  subjectType: SubjectType,
  period: LeaderboardPeriod
): string {
  return `leaderboard:${scope}:${scopeId}:${subjectType}:${period}`;
}

export const LEADERBOARD_EVENTS = {
  updated: 'leaderboard.updated'
} as const;
