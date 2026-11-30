/**
 * Bornes `t_opt_ms` / `t_max_ms` d'un défi.
 *
 * Elles n'ont pas le même sens selon le type :
 * - tri (et autres défis exécutés) : temps CPU médian mesuré par le runner (§4.3) ;
 * - débogage et décryptage : temps de résolution humain, du `start` explicite au
 *   verdict (A5). `t_max_ms` fixe aussi l'expiration de l'essai.
 *
 * Utiliser des bornes CPU (quelques secondes) pour un défi chronométré rend
 * l'essai expiré avant toute soumission (écart B-1 de l'audit du 30/11/2026).
 */
export type ChallengeTypeName =
  | 'sorting'
  | 'debugging'
  | 'decryption'
  | 'steganography'
  | 'qr_code'
  | string;

/** Fenêtre minimale laissée pour résoudre un défi chronométré. */
export const MIN_RESOLUTION_WINDOW_MS = 15 * 60_000;

const RESOLUTION_OPT_PER_DIFFICULTY_MS = 5 * 60_000;
const RESOLUTION_MAX_PER_DIFFICULTY_MS = 15 * 60_000;
const CPU_OPT_PER_DIFFICULTY_MS = 40;
const CPU_MAX_PER_DIFFICULTY_MS = 1_000;

export function isTimedChallenge(type: ChallengeTypeName): boolean {
  return type === 'debugging' || type === 'decryption';
}

export function timingDefaultsFor(
  type: ChallengeTypeName,
  difficulty: number
): { tOptMs: number; tMaxMs: number } {
  const level = Math.max(1, Math.round(difficulty));
  if (isTimedChallenge(type)) {
    return {
      tOptMs: RESOLUTION_OPT_PER_DIFFICULTY_MS * level,
      tMaxMs: Math.max(MIN_RESOLUTION_WINDOW_MS, RESOLUTION_MAX_PER_DIFFICULTY_MS * level)
    };
  }
  return {
    tOptMs: CPU_OPT_PER_DIFFICULTY_MS * level,
    tMaxMs: CPU_MAX_PER_DIFFICULTY_MS * level
  };
}
