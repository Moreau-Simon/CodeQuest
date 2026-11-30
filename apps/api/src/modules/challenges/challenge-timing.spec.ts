import {
  MIN_RESOLUTION_WINDOW_MS,
  isTimedChallenge,
  timingDefaultsFor
} from './challenge-timing';

describe('bornes de temps des défis (écart B-1)', () => {
  it('distingue les défis chronométrés (débogage, décryptage) des défis mesurés au CPU', () => {
    expect(isTimedChallenge('debugging')).toBe(true);
    expect(isTimedChallenge('decryption')).toBe(true);
    expect(isTimedChallenge('sorting')).toBe(false);
    expect(isTimedChallenge('steganography')).toBe(false);
  });

  it.each([1, 2, 3, 4, 5])(
    'laisse au moins 10 minutes de résolution à un défi chronométré de difficulté %i',
    (difficulty) => {
      for (const type of ['debugging', 'decryption'] as const) {
        const { tOptMs, tMaxMs } = timingDefaultsFor(type, difficulty);
        expect(tMaxMs).toBeGreaterThanOrEqual(MIN_RESOLUTION_WINDOW_MS);
        expect(MIN_RESOLUTION_WINDOW_MS).toBeGreaterThanOrEqual(10 * 60_000);
        expect(tOptMs).toBeGreaterThan(0);
        expect(tOptMs).toBeLessThan(tMaxMs);
      }
    }
  );

  it('conserve des bornes CPU en millisecondes pour les défis de tri', () => {
    expect(timingDefaultsFor('sorting', 2)).toEqual({ tOptMs: 80, tMaxMs: 2_000 });
  });
});
