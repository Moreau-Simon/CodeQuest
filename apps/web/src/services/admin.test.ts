import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateChallenge, waitForValidation, type ChallengeValidationRun } from './admin';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function run(status: ChallengeValidationRun['status'], extra: Partial<ChallengeValidationRun> = {}) {
  return {
    validationRunId: 'run-1',
    challengeId: 'challenge-1',
    status,
    language: 'python',
    testsPassed: null,
    testsTotal: 3,
    cpuTimeMedianMs: null,
    verdictReason: null,
    createdAt: '2026-11-30T12:00:00.000Z',
    finishedAt: null,
    challengeStatus: 'draft',
    tOptMs: 80,
    tMaxMs: 2000,
    ...extra
  } satisfies ChallengeValidationRun;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('validation d’un défi (écart B-3)', () => {
  it('lance la validation et récupère le run confié au runner (202)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(run('pending'), 202));
    vi.stubGlobal('fetch', fetchMock);

    await expect(validateChallenge('challenge-1')).resolves.toMatchObject({
      validationRunId: 'run-1',
      status: 'pending'
    });
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/admin/challenges/challenge-1/validate');
  });

  it('interroge le run jusqu’au verdict du runner', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(run('running')))
      .mockResolvedValueOnce(
        jsonResponse(
          run('passed', {
            testsPassed: 3,
            cpuTimeMedianMs: 30,
            challengeStatus: 'published',
            tOptMs: 36,
            tMaxMs: 360
          })
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const final = await waitForValidation('challenge-1', 'run-1', { intervalMs: 1 });
    expect(final).toMatchObject({ status: 'passed', challengeStatus: 'published', tOptMs: 36 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/api/v1/admin/challenges/challenge-1/validations/run-1'
    );
  });

  it('abandonne le suivi au-delà du délai sans inventer de verdict', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => jsonResponse(run('pending'))));

    await expect(
      waitForValidation('challenge-1', 'run-1', { intervalMs: 1, timeoutMs: 20 })
    ).rejects.toThrow(/VALIDATION_TIMEOUT|délai/i);
  });
});
