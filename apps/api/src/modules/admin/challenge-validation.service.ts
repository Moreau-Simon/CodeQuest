import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import type { ChallengeValidationRun } from '@prisma/client';
import { AesGcmService } from '../../common/crypto/aes-gcm.service';
import { uuidv7 } from '../../common/uuid';
import { PrismaService } from '../../prisma/prisma.service';
import { QueueService } from '../../queue/queue.module';
import { AuditService } from '../audit/audit.service';
import { isTimedChallenge } from '../challenges/challenge-timing';
import {
  SUBMISSION_LIMITS,
  type SubmissionJob,
  type SubmissionResult
} from '../submissions/submissions.types';

const RUNNER_LANGUAGES = ['python', 'javascript'] as const;
type RunnerLanguage = (typeof RUNNER_LANGUAGES)[number];

/** Marge sur la médiane de référence et rapport t_max / t_opt (FR-086). */
const T_OPT_MARGIN = 1.2;
const T_MAX_FACTOR = 10;

export interface ValidationRunView {
  validationRunId: string;
  challengeId: string;
  status: ChallengeValidationRun['status'];
  language: string;
  testsPassed: number | null;
  testsTotal: number;
  cpuTimeMedianMs: number | null;
  verdictReason: string | null;
  createdAt: string;
  finishedAt: string | null;
  challengeStatus: string;
  tOptMs: number;
  tMaxMs: number;
}

/**
 * Validation d'un défi avant publication (T105, FR-085, FR-086, FR-029).
 *
 * Écart B-3 de l'audit du 30/11/2026 : seul le runner exécute du code
 * (constitution I). La demande crée un run, envoie la solution de référence au
 * runner en `mode = validate` (les tests restent chiffrés dans le job) et répond
 * 202. Le verdict, reçu par le consommateur `submissions-results`, publie le défi
 * si 100 % des tests passent et calibre t_opt / t_max sur la médiane CPU mesurée
 * par le runner ; les défis chronométrés gardent leur fenêtre de résolution.
 */
@Injectable()
export class ChallengeValidationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aes: AesGcmService,
    private readonly audit: AuditService,
    private readonly queue: QueueService
  ) {}

  async validateChallenge(challengeId: string, actorId?: string): Promise<ValidationRunView> {
    const challenge = await this.prisma.challenge.findUnique({
      where: { id: challengeId },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } }
    });
    if (!challenge) {
      throw new NotFoundException({ code: 'CHALLENGE_NOT_FOUND', message: 'Défi introuvable' });
    }
    if (challenge.status === 'published') {
      throw new ConflictException({
        code: 'CHALLENGE_ALREADY_PUBLISHED',
        message: 'Ce défi est déjà publié'
      });
    }

    const version = challenge.versions[0];
    if (!version?.testsEncrypted || !version.referenceSolutionEncrypted) {
      throw new BadRequestException({
        code: 'MISSING_TESTS_OR_SOLUTION',
        message: 'Le défi ne comporte aucun test ou solution de référence'
      });
    }

    let cases: unknown[];
    let reference: string;
    try {
      const tests = JSON.parse(
        this.aes.decrypt(Buffer.from(version.testsEncrypted), version.id).toString('utf8')
      ) as { cases?: unknown[] };
      cases = Array.isArray(tests.cases) ? tests.cases : [];
      reference = this.aes
        .decrypt(Buffer.from(version.referenceSolutionEncrypted), version.id)
        .toString('utf8');
    } catch {
      throw new BadRequestException({
        code: 'DECRYPTION_FAILED',
        message: 'Impossible de déchiffrer les tests ou la solution'
      });
    }
    if (cases.length === 0) {
      throw new UnprocessableEntityException({
        code: 'CHALLENGE_VALIDATION_FAILED',
        message: 'La suite de tests est vide',
        details: { reason: 'Aucun jeu de test fourni' }
      });
    }
    if (reference.trim().length === 0) {
      throw new BadRequestException({
        code: 'MISSING_TESTS_OR_SOLUTION',
        message: 'La solution de référence est vide'
      });
    }

    // La solution de référence est écrite dans le premier langage déclaré du défi.
    const language = challenge.languages.find((value): value is RunnerLanguage =>
      (RUNNER_LANGUAGES as readonly string[]).includes(value)
    );
    if (!language) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_LANGUAGE',
        message: 'Aucun langage exécutable par le runner n’est déclaré pour ce défi'
      });
    }

    const run = await this.prisma.challengeValidationRun.create({
      data: {
        id: uuidv7(),
        challengeId,
        challengeVersionId: version.id,
        requestedBy: actorId ?? null,
        language,
        testsTotal: cases.length
      }
    });

    const ciphertext = Buffer.from(version.testsEncrypted);
    const job: SubmissionJob = {
      jobId: run.id,
      submissionId: run.id,
      challengeId,
      challengeVersionId: version.id,
      language,
      code: reference,
      limits: { ...SUBMISSION_LIMITS },
      testsRef: {
        ciphertextKey: `s3://codequest-secrets/challenges/${version.id}/tests.enc`,
        keyId: version.keyId ?? 'v1',
        sha256: createHash('sha256').update(ciphertext).digest('hex'),
        ciphertextBase64: ciphertext.toString('base64')
      },
      runs: 5,
      mode: 'validate',
      context: {
        subjectType: 'player',
        subjectId: actorId ?? run.id,
        eventId: null,
        isEventAttempt: false,
        bossPhaseId: null
      },
      enqueuedAt: new Date().toISOString()
    };
    await this.queue.enqueueSubmission(run.id, job as unknown as Record<string, unknown>);

    if (actorId) {
      await this.audit.record({
        actorId,
        action: 'challenge.validation_requested',
        targetType: 'challenge',
        targetId: challengeId,
        metadata: { validationRunId: run.id, language, testsCount: cases.length }
      });
    }

    return this.toView(run, challenge);
  }

  async getRun(challengeId: string, runId: string): Promise<ValidationRunView> {
    const run = await this.prisma.challengeValidationRun.findFirst({
      where: { id: runId, challengeId },
      include: { challenge: { select: { status: true, tOptMs: true, tMaxMs: true } } }
    });
    if (!run) {
      throw new NotFoundException({
        code: 'VALIDATION_RUN_NOT_FOUND',
        message: 'Validation introuvable'
      });
    }
    return this.toView(run, run.challenge);
  }

  /**
   * Applique le verdict du runner à un run de validation. Renvoie `false` si
   * l'identifiant ne correspond à aucun run (le résultat concerne autre chose).
   * Idempotent : un run déjà terminé n'est jamais réécrit.
   */
  async applyRunnerResult(result: SubmissionResult): Promise<boolean> {
    const run = await this.prisma.challengeValidationRun.findUnique({
      where: { id: result.submissionId },
      include: { challenge: { select: { id: true, type: true } } }
    });
    if (!run) return false;

    if (result.kind === 'started') {
      await this.prisma.challengeValidationRun.updateMany({
        where: { id: run.id, status: 'pending' },
        data: { status: 'running' }
      });
      return true;
    }
    if (!result.status) return true;

    const testsTotal = result.testsTotal ?? run.testsTotal;
    const testsPassed = Math.min(Math.max(result.testsPassed ?? 0, 0), testsTotal);
    const median =
      typeof result.cpuTimeMedianMs === 'number' && result.cpuTimeMedianMs >= 0
        ? Math.round(result.cpuTimeMedianMs)
        : null;
    // FR-029 : la référence doit passer 100 % des tests, et une médiane est
    // indispensable pour calibrer un défi mesuré au CPU.
    const timed = isTimedChallenge(run.challenge.type);
    const passed =
      result.status === 'passed' &&
      testsTotal > 0 &&
      testsPassed === testsTotal &&
      (timed || median !== null);

    const finishedAt = new Date();
    const calibration = passed && !timed && median !== null ? this.calibrate(median) : null;

    const applied = await this.prisma.$transaction(async (tx) => {
      const closed = await tx.challengeValidationRun.updateMany({
        where: { id: run.id, status: { in: ['pending', 'running'] } },
        data: {
          status: passed ? 'passed' : result.status === 'passed' ? 'failed' : result.status!,
          testsPassed,
          cpuTimeMedianMs: median,
          verdictReason: passed
            ? null
            : (result.verdictReason ?? 'La solution de référence ne passe pas tous les tests'),
          finishedAt
        }
      });
      if (closed.count === 0) return false;
      if (passed) {
        await tx.challenge.update({
          where: { id: run.challengeId },
          data: { status: 'published', ...(calibration ?? {}) }
        });
      }
      return true;
    });
    if (!applied || !run.requestedBy) return true;

    await this.audit.record({
      actorId: run.requestedBy,
      action: passed ? 'challenge.validated' : 'challenge.validation_failed',
      targetType: 'challenge',
      targetId: run.challengeId,
      metadata: {
        validationRunId: run.id,
        testsPassed,
        testsTotal,
        cpuTimeMedianMs: median,
        ...(calibration ?? {}),
        ...(passed ? {} : { reason: result.verdictReason ?? null })
      }
    });
    return true;
  }

  private calibrate(medianMs: number): { tOptMs: number; tMaxMs: number } {
    const tOptMs = Math.max(1, Math.ceil(medianMs * T_OPT_MARGIN));
    return { tOptMs, tMaxMs: Math.max(tOptMs + 1, tOptMs * T_MAX_FACTOR) };
  }

  private toView(
    run: ChallengeValidationRun,
    challenge: { status: string; tOptMs: number; tMaxMs: number }
  ): ValidationRunView {
    return {
      validationRunId: run.id,
      challengeId: run.challengeId,
      status: run.status,
      language: run.language,
      testsPassed: run.testsPassed,
      testsTotal: run.testsTotal,
      cpuTimeMedianMs: run.cpuTimeMedianMs,
      verdictReason: run.verdictReason,
      createdAt: run.createdAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null,
      challengeStatus: challenge.status,
      tOptMs: challenge.tOptMs,
      tMaxMs: challenge.tMaxMs
    };
  }
}
