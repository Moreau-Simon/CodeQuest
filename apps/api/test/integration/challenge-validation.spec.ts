import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp, type TestApp } from '../helpers/app';
import { startTestInfrastructure, type TestInfrastructure } from '../helpers/db';
import { seedTheme } from '../helpers/leaderboard';

/**
 * T101 / écart B-3 — Validation d’un défi avant publication (FR-085, FR-086, FR-029).
 *
 * Seul le runner exécute du code (constitution I) : l’API confie la solution de
 * référence au runner en `mode: validate`, répond 202, puis applique le verdict
 * reçu sur `submissions-results`. Le défi n’est publié que si 100 % des tests
 * passent ; t_opt / t_max sont alors calibrés sur la médiane CPU mesurée.
 */
describe('validation d’un défi avant publication (T101)', () => {
  const password = 'correct-horse-battery-staple';
  const REFERENCE = 'def solve(arr):\n    return sorted(arr)';

  let infra: TestInfrastructure;
  let api: TestApp;
  let prisma: PrismaClient;

  let adminAgent: TestApp['agent'];
  let themeId: string;

  beforeAll(async () => {
    infra = await startTestInfrastructure();
    api = await createTestApp(infra);
    prisma = new PrismaClient({ datasources: { db: { url: infra.databaseUrl } } });
    await prisma.$connect();

    const theme = await seedTheme(prisma, 'tris-admin');
    themeId = theme.id;

    // Création du compte administrateur
    const email = 'admin-validation@example.com';
    await api.anonymous.post('/api/v1/auth/register').send({
      email,
      pseudonym: 'admin-val',
      password
    });

    const mail = await api.waitForEmail('confirmation', (m) => m.to === email);
    const token = new URL(mail.text.match(/https?:\/\/\S+/)?.[0] ?? '').searchParams.get('token');
    await api.anonymous.post('/api/v1/auth/verify-email').send({ token });

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { key: 'admin' } });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: adminRole.id } },
      create: { userId: user.id, roleId: adminRole.id },
      update: {}
    });

    const server = api.app.getHttpServer() as Parameters<typeof request.agent>[0];
    adminAgent = request.agent(server);
    const login = await adminAgent.post('/api/v1/auth/login').send({ identifier: email, password });
    expect(login.status).toBe(200);
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await api?.close();
    await infra?.stop();
  });


  /** Crée un brouillon par l'API d'administration et renvoie son identifiant. */
  async function createDraft(overrides: Record<string, unknown> = {}): Promise<string> {
    const response = await adminAgent.post('/api/v1/admin/challenges').send({
      themeId,
      type: 'sorting',
      difficulty: 1,
      title: `Tri ${Math.random().toString(36).slice(2, 8)}`,
      statement: 'Triez la liste en ordre croissant.',
      languages: ['python'],
      basePoints: 150,
      perfMax: 50,
      referenceSolution: REFERENCE,
      tests: [
        { input: '[3, 1, 2]', expected: '[1, 2, 3]', isHidden: false },
        { input: '[5, 4, 3, 2, 1]', expected: '[1, 2, 3, 4, 5]', isHidden: true }
      ],
      ...overrides
    });
    expect(response.status).toBe(201);
    return response.body.id as string;
  }

  /** Simule le verdict publié par le runner sur la file `submissions-results`. */
  async function deliverRunnerVerdict(result: Record<string, unknown>): Promise<void> {
    const { VerdictConsumer } = await import('../../src/modules/submissions/verdict.consumer');
    await api.app.get(VerdictConsumer).handle({ kind: 'verdict', ...result } as never);
  }

  async function validationJob(runId: string): Promise<Record<string, unknown> | undefined> {
    const { QueueService } = await import('../../src/queue/queue.module');
    const jobs = await api.app.get(QueueService).submissions.getJobs(['waiting', 'prioritized', 'delayed']);
    return jobs.find((job: { id?: string }) => job.id === runId)?.data as
      | Record<string, unknown>
      | undefined;
  }

  it('confie la solution de référence au runner au lieu de l’exécuter dans l’API (écart B-3)', async () => {
    const challengeId = await createDraft();

    const response = await adminAgent.post(`/api/v1/admin/challenges/${challengeId}/validate`);
    expect(response.status).toBe(202);
    expect(response.body).toMatchObject({
      validationRunId: expect.any(String),
      challengeId,
      status: 'pending',
      testsTotal: 2
    });

    const job = await validationJob(response.body.validationRunId);
    expect(job).toMatchObject({
      jobId: response.body.validationRunId,
      submissionId: response.body.validationRunId,
      challengeId,
      mode: 'validate',
      language: 'python',
      code: REFERENCE,
      runs: 5
    });
    // Le job ne transporte que le chiffré des tests, jamais leur contenu en clair.
    expect(JSON.stringify(job)).not.toContain('[5, 4, 3, 2, 1]');

    const challenge = await prisma.challenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(challenge.status).toBe('draft');
  });

  it('bloque la publication et identifie le test fautif quand le runner échoue', async () => {
    const challengeId = await createDraft();
    const started = await adminAgent.post(`/api/v1/admin/challenges/${challengeId}/validate`);
    const runId = started.body.validationRunId as string;

    await deliverRunnerVerdict({
      submissionId: runId,
      status: 'failed',
      testsPassed: 1,
      testsTotal: 2,
      verdictReason: 'Test caché 2 : sortie incorrecte'
    });

    const run = await adminAgent.get(`/api/v1/admin/challenges/${challengeId}/validations/${runId}`);
    expect(run.status).toBe(200);
    expect(run.body).toMatchObject({
      validationRunId: runId,
      status: 'failed',
      testsPassed: 1,
      testsTotal: 2,
      verdictReason: 'Test caché 2 : sortie incorrecte',
      challengeStatus: 'draft'
    });
    const challenge = await prisma.challenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(challenge.status).toBe('draft');
  });

  it('publie le défi et calibre t_opt / t_max sur la médiane CPU mesurée par le runner', async () => {
    const challengeId = await createDraft();
    const started = await adminAgent.post(`/api/v1/admin/challenges/${challengeId}/validate`);
    const runId = started.body.validationRunId as string;

    await deliverRunnerVerdict({
      submissionId: runId,
      status: 'passed',
      testsPassed: 2,
      testsTotal: 2,
      cpuTimesMs: [29, 30, 30, 31, 33],
      cpuTimeMedianMs: 30
    });
    // Un second envoi du même verdict (redélivrance BullMQ) ne change rien.
    await deliverRunnerVerdict({
      submissionId: runId,
      status: 'passed',
      testsPassed: 2,
      testsTotal: 2,
      cpuTimeMedianMs: 999
    });

    const challenge = await prisma.challenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(challenge).toMatchObject({ status: 'published', tOptMs: 36, tMaxMs: 360 });

    const run = await adminAgent.get(`/api/v1/admin/challenges/${challengeId}/validations/${runId}`);
    expect(run.body).toMatchObject({
      status: 'passed',
      cpuTimeMedianMs: 30,
      challengeStatus: 'published',
      tOptMs: 36,
      tMaxMs: 360
    });

    const audit = await prisma.auditLog.findFirst({
      where: { targetId: challengeId, action: 'challenge.validated' }
    });
    expect(audit).not.toBeNull();
  });

  it('garde la fenêtre de résolution d’un défi chronométré au lieu de la recalibrer au CPU', async () => {
    const challengeId = await createDraft({ type: 'debugging', difficulty: 2 });
    const before = await prisma.challenge.findUniqueOrThrow({ where: { id: challengeId } });
    const started = await adminAgent.post(`/api/v1/admin/challenges/${challengeId}/validate`);

    await deliverRunnerVerdict({
      submissionId: started.body.validationRunId,
      status: 'passed',
      testsPassed: 2,
      testsTotal: 2,
      cpuTimeMedianMs: 12
    });

    const after = await prisma.challenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(after.status).toBe('published');
    expect(after.tOptMs).toBe(before.tOptMs);
    expect(after.tMaxMs).toBe(before.tMaxMs);
  });

  it('refuse de valider un défi déjà publié', async () => {
    const challengeId = await createDraft();
    await prisma.challenge.update({ where: { id: challengeId }, data: { status: 'published' } });
    const response = await adminAgent.post(`/api/v1/admin/challenges/${challengeId}/validate`);
    expect(response.status).toBe(409);
  });
});
