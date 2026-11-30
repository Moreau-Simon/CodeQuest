import { maskIdentifier } from '../../src/modules/auth/auth.service';
import {
  LOCKOUT_BASE_SECONDS,
  LOCKOUT_MAX_SECONDS,
  lockoutDurationSeconds,
  lockoutSubject
} from '../../src/modules/auth/lockout.service';
import {
  MAX_EXACT_SCORE,
  decodeLeaderboardScore,
  encodeLeaderboardScore
} from '../../src/modules/leaderboards/leaderboard.constants';

/** Audit 2026-11-29 — correctifs de sécurité et de précision. */
describe('verrouillage progressif (spéc. §4.1)', () => {
  it('double la durée à chaque verrou, plafonnée à 24 h', () => {
    expect(lockoutDurationSeconds(1)).toBe(LOCKOUT_BASE_SECONDS);
    expect(lockoutDurationSeconds(2)).toBe(2 * LOCKOUT_BASE_SECONDS);
    expect(lockoutDurationSeconds(3)).toBe(4 * LOCKOUT_BASE_SECONDS);
    expect(lockoutDurationSeconds(50)).toBe(LOCKOUT_MAX_SECONDS);
  });

  it('partage le compteur entre e-mail et pseudo d’un même compte', () => {
    expect(lockoutSubject('ada@example.com', 'u1')).toBe(lockoutSubject('ada', 'u1'));
    expect(lockoutSubject('inconnu')).not.toContain('inconnu');
  });
});

describe('masquage des identifiants dans l’audit (spéc. §9)', () => {
  it('ne conserve jamais une adresse e-mail en clair', () => {
    expect(maskIdentifier('ada.lovelace@example.com')).toBe('a***@example.com');
    expect(maskIdentifier('runner_42')).toBe('runner_42');
  });
});

describe('encodage des classements Redis', () => {
  it('reste exact et départage à la seconde au-delà de 9 007 points', () => {
    const at = new Date('2027-03-04T05:06:07.000Z');
    const decoded = decodeLeaderboardScore(encodeLeaderboardScore(45_678.91, at));
    expect(decoded.score).toBe(45_678.91);
    expect(decoded.achievedAt.toISOString()).toBe(at.toISOString());
    expect(MAX_EXACT_SCORE).toBeGreaterThan(90_000);
  });

  it('classe d’abord le meilleur score puis la soumission la plus ancienne', () => {
    const early = encodeLeaderboardScore(500, new Date('2026-06-01T00:00:00Z'));
    const late = encodeLeaderboardScore(500, new Date('2026-06-01T00:00:01Z'));
    const better = encodeLeaderboardScore(500.01, new Date('2030-01-01T00:00:00Z'));
    expect(early).toBeGreaterThan(late);
    expect(better).toBeGreaterThan(early);
  });
});
