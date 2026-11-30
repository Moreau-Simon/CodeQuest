import { Worker, type ConnectionOptions } from 'bullmq';
import { config, logger } from '../config';
import { detectAbuse } from '../measure/abuse';
import { measureCpu } from '../measure/cpu';
import { normalizeLimits } from '../measure/limits';
import { evaluateCases, type SupervisorReport } from '../sandbox/harness';
import { DockerSandbox } from '../sandbox/sandbox';
import { loadTestsFromJob } from '../sandbox/tests-loader';
import { JobLedger } from './ledger';
import type { ResultPublisher, RunnerResult, SubmissionJob, SubmissionJobData } from './types';

export interface SandboxLike {
  run(job: {
    submissionId: string;
    language: 'python' | 'javascript';
    code: string;
    limits: SubmissionJobData['limits'];
    inputs: unknown[];
  }): Promise<{
    exitCode: number;
    stderr: string;
    timedOut: boolean;
    cpuTimeMs: number;
    cpuSource?: SupervisorReport['cpuSource'];
    report: SupervisorReport | null;
  }>;
}

export interface ProcessorDependencies {
  sandbox: SandboxLike;
  publisher: ResultPublisher;
  ledger?: JobLedger;
  runnerId?: string;
}

/**
 * Traite un job de soumission (T080) :
 * 1. acquitte un doublon sans réexécution ;
 * 2. publie `started` ;
 * 3. déchiffre les tests, n'envoie que les **entrées** au bac à sable et
 *    compare lui-même les empreintes renvoyées aux sorties attendues ;
 * 4. exécute 5 runs mesurés en temps CPU (médiane) ;
 * 5. détecte les abus et publie le verdict brut (aucun score calculé ici).
 */
export async function processSubmission(
  job: SubmissionJobData,
  dependencies: ProcessorDependencies
): Promise<RunnerResult> {
  const ledger = dependencies.ledger ?? new JobLedger();
  const submissionId = job.submissionId ?? job.jobId;

  if (!ledger.claim(submissionId)) {
    logger.info({ submissionId }, 'job déjà traité — acquitté sans réexécution');
    return { submissionId };
  }

  try {
    await dependencies.publisher.publish({
      kind: 'started',
      submissionId,
      userId: job.context.subjectId
    });

    const tests = loadTestsFromJob(job.testsRef, job.challengeVersionId, config.AES_KEY_BASE64);
    const expected = tests.cases.map((testCase) => testCase.expected);
    const sandboxJob = {
      submissionId,
      language: job.language,
      code: job.code,
      limits: job.limits,
      inputs: tests.cases.map((testCase) => testCase.input)
    };

    const first = await dependencies.sandbox.run(sandboxJob);

    const limits = normalizeLimits(job.limits);
    const abuse = detectAbuse({
      exitCode: first.exitCode,
      stderr: first.stderr,
      networkAttempts: /network is unreachable|connect: permission denied/i.test(first.stderr)
        ? 1
        : 0,
      outputBytes: Buffer.byteLength(first.stderr),
      maxOutputBytes: limits.outputBytes
    });

    // Le verdict est calculé ici, hors du conteneur : `total` provient des
    // tests déchiffrés, jamais de la sortie du code joueur.
    const evaluation = evaluateCases(first.report, expected);

    let status: RunnerResult['status'];
    if (abuse.rejected) status = 'rejected';
    else if (first.timedOut) status = 'timeout';
    else status = evaluation.status;

    // Seule une solution validée (100 % des tests) reçoit un score : les
    // runs de mesure supplémentaires ne sont lancés que dans ce cas.
    const measurement =
      status === 'passed'
        ? await measureCpu(
            async () => (await dependencies.sandbox.run(sandboxJob)).cpuTimeMs,
            5,
            7,
            [first.cpuTimeMs]
          )
        : await measureCpu(async () => first.cpuTimeMs, 1, 1, [first.cpuTimeMs]);

    const verdictReason =
      status === 'rejected'
        ? `Exécution refusée : ${abuse.reasons.join(', ')}`
        : status === 'timeout'
          ? 'Dépassement du temps d’exécution'
          : status === 'error'
              ? (evaluation.reason ?? 'Erreur pendant l’exécution du code')
              : evaluation.reason;

    const result: RunnerResult = {
      kind: 'verdict',
      submissionId,
      userId: job.context.subjectId,
      status,
      cpuTimesMs: measurement.cpuTimesMs,
      cpuTimeMedianMs: measurement.cpuTimeMedianMs,
      cpuTimeStdDevMs: measurement.cpuTimeStdDevMs,
      testsPassed: status === 'passed' || status === 'failed' ? evaluation.passed : 0,
      testsTotal: tests.cases.length,
      verdictReason,
      failure: null,
      sandbox: {
        runtime: config.RUNNER_RUNTIME === 'runc' ? 'runc' : 'gvisor',
        image: job.language === 'python' ? config.PYTHON_IMAGE : config.NODE_IMAGE,
        exitCode: first.exitCode,
        oomKilled: false,
        seccompViolations: abuse.rejected ? abuse.reasons.length : 0,
        networkAttempts: 0
      },
      measuredAt: new Date().toISOString(),
      runnerId: dependencies.runnerId ?? config.RUNNER_ID
    };

    await dependencies.publisher.publish(result);
    ledger.complete(submissionId);
    return result;
  } catch (error) {
    // Échec d'infrastructure : le job part en DLQ, jamais en verdict joueur.
    ledger.release(submissionId);
    throw error;
  }
}

export function createSubmissionWorker(
  connection: ConnectionOptions,
  dependencies: ProcessorDependencies
): Worker<SubmissionJobData> {
  const ledger = dependencies.ledger ?? new JobLedger();
  return new Worker<SubmissionJobData>(
    config.QUEUE_SUBMISSIONS,
    async (job: SubmissionJob) => {
      await processSubmission(job.data, { ...dependencies, ledger });
    },
    {
      connection,
      concurrency: config.RUNNER_CONCURRENCY,
      prefix: config.REDIS_PREFIX
    }
  );
}

export function defaultDependencies(publisher: ResultPublisher): ProcessorDependencies {
  return {
    sandbox: new DockerSandbox({
      dockerPath: config.DOCKER_PATH,
      runtime: config.RUNNER_RUNTIME,
      pythonImage: config.PYTHON_IMAGE,
      nodeImage: config.NODE_IMAGE,
      seccompProfile: config.SECCOMP_PROFILE
    }),
    publisher,
    ledger: new JobLedger()
  };
}
