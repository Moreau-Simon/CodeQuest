import { ScoringService } from '../../src/modules/scoring/scoring.service';

/** T068 — bornes, monotonie et arrondi de la formule de score. */
describe('ScoringService (T068)', () => {
  const service = new ScoringService();
  const base = {
    basePoints: 100,
    perfMax: 50,
    testsPassed: 10,
    testsTotal: 10,
    cpuTimeMedianMs: 500,
    tOptMs: 200,
    tMaxMs: 1_000
  };

  it('atteint le score maximal avec tous les tests et un temps optimal', () => {
    expect(service.score({ ...base, cpuTimeMedianMs: 200 })).toBe(150);
  });

  it('ne descend jamais sous zéro, même avec un temps au-delà de t_max', () => {
    expect(service.score({ ...base, cpuTimeMedianMs: 5_000 })).toBe(100);
  });

  it('ne valide un défi que si 100 % des tests passent (FR-029)', () => {
    expect(service.score({ ...base, testsPassed: 5, cpuTimeMedianMs: 1_000 })).toBe(0);
    expect(service.score({ ...base, testsPassed: 9, cpuTimeMedianMs: 200 })).toBe(0);
    expect(service.score({ ...base, testsPassed: 0, cpuTimeMedianMs: 1_000 })).toBe(0);
  });

  it('n’accorde aucun bonus de performance à une solution partielle rapide', () => {
    const result = service.compute({ ...base, testsPassed: 1, cpuTimeMedianMs: 1 });
    expect(result.score).toBe(0);
    expect(result.perfRatio).toBe(0);
  });

  it('interpole linéairement le bonus de performance', () => {
    // (1000 − 600) / (1000 − 200) = 0,5 → 100 + 25
    const result = service.compute({ ...base, cpuTimeMedianMs: 600 });
    expect(result.perfRatio).toBeCloseTo(0.5, 10);
    expect(result.score).toBe(125);
  });

  it('borne toujours le score à base_points + perf_max', () => {
    for (const median of [-1_000, 0, 200, 600, 1_000, 10_000]) {
      const score = service.score({ ...base, cpuTimeMedianMs: median });
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(base.basePoints + base.perfMax);
    }
  });

  it('arrondit au centième', () => {
    // (1000 − 700) / (1000 − 100) = 0,3333… → 100 + 50 × 0,3333… = 116,666…
    const score = service.score({ ...base, tOptMs: 100, cpuTimeMedianMs: 700 });
    expect(score).toBe(116.67);
  });

  it('rejette des bornes de temps incohérentes', () => {
    expect(() => service.score({ ...base, tOptMs: 1_000, tMaxMs: 1_000 })).toThrow(/t_opt_ms/);
    expect(() => service.score({ ...base, testsTotal: 0 })).toThrow(/testsTotal/);
  });

  it('reste dans la tolérance de ±5 % pour une même mesure', () => {
    const reference = service.score({ ...base, cpuTimeMedianMs: 600 });
    const jittered = service.score({ ...base, cpuTimeMedianMs: 540 });
    expect(Math.abs(jittered - reference) / reference).toBeLessThanOrEqual(0.05);
  });

  it('ne remplace un meilleur score que pour un écart supérieur à 5 % (FR-032)', () => {
    expect(ScoringService.isSignificantImprovement(120, null)).toBe(true);
    expect(ScoringService.isSignificantImprovement(104.9, 100)).toBe(false);
    expect(ScoringService.isSignificantImprovement(105, 100)).toBe(false);
    expect(ScoringService.isSignificantImprovement(105.01, 100)).toBe(true);
    expect(ScoringService.isSignificantImprovement(90, 100)).toBe(false);
    expect(ScoringService.isSignificantImprovement(0, null)).toBe(false);
  });
});
