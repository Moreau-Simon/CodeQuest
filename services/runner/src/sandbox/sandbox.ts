import { spawn } from 'node:child_process';
import {
  javascriptSupervisor,
  parseSupervisorOutput,
  pythonSupervisor,
  type SandboxBundle,
  type SupervisorReport
} from './harness';
import { normalizeLimits, type ExecutionLimits } from '../measure/limits';

export interface SandboxJob {
  submissionId: string;
  language: 'python' | 'javascript';
  code: string;
  limits: Partial<ExecutionLimits>;
  /** Entrées des tests uniquement : les sorties attendues ne quittent jamais le runner. */
  inputs: unknown[];
}

export interface SandboxOutcome {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
  /** Temps CPU du processus joueur, mesuré par le superviseur hors de sa portée. */
  cpuTimeMs: number;
  cpuSource: SupervisorReport['cpuSource'];
  report: SupervisorReport | null;
}

export interface SandboxOptions {
  dockerPath?: string;
  /** `runsc` (gVisor) en production, `runc` accepté en développement local. */
  runtime?: string;
  pythonImage?: string;
  nodeImage?: string;
  seccompProfile?: string;
}

interface ProcessOutcome {
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

/** Images officielles épinglées par digest (reproductibilité, T082). */
export const DEFAULT_PYTHON_IMAGE =
  'python:3.12-slim@sha256:5e2bdb1b0d542d5039cffb8181c65930093949194a65c365dfb1b0fe13a4fa5b';
export const DEFAULT_NODE_IMAGE =
  'node:20-slim@sha256:2cf067cfed83d5ea958367df9f966191a942351a2df77d6f0193e162b5febfc0';

/**
 * Arguments Docker du bac à sable (T081, contrat §5). Fonction pure testée par
 * les tests d'évasion.
 *
 * - aucun montage : code et entrées arrivent par stdin (fonctionne aussi
 *   lorsque le runner parle au démon de l'hôte depuis un conteneur) ;
 * - réseau coupé, racine en lecture seule, `/tmp` en tmpfs `noexec` ;
 * - toutes les capacités retirées sauf `SETUID`/`SETGID`, utilisées une seule
 *   fois par le superviseur pour isoler le code joueur sous un autre UID ;
 * - `no-new-privileges`, seccomp restrictif, limites mémoire/PID/CPU.
 */
export function buildDockerArgs(
  job: Pick<SandboxJob, 'language' | 'limits'>,
  containerName: string,
  options: SandboxOptions = {}
): string[] {
  const limits = normalizeLimits(job.limits);
  const image =
    job.language === 'python'
      ? (options.pythonImage ?? process.env.PYTHON_IMAGE ?? DEFAULT_PYTHON_IMAGE)
      : (options.nodeImage ?? process.env.NODE_IMAGE ?? DEFAULT_NODE_IMAGE);
  const command =
    job.language === 'python'
      ? ['python', '-I', '-c', pythonSupervisor()]
      : ['node', '-e', javascriptSupervisor()];

  return [
    'create',
    '--interactive',
    '--name',
    containerName,
    `--runtime=${options.runtime ?? process.env.RUNNER_RUNTIME ?? 'runsc'}`,
    '--network=none',
    '--read-only',
    '--cap-drop=ALL',
    '--cap-add=SETUID',
    '--cap-add=SETGID',
    '--security-opt=no-new-privileges',
    `--security-opt=seccomp=${options.seccompProfile ?? process.env.SECCOMP_PROFILE ?? 'infra/seccomp/runner.json'}`,
    '--user=0:0',
    `--pids-limit=${limits.pidsMax}`,
    `--memory=${limits.memoryMb}m`,
    `--memory-swap=${limits.memoryMb}m`,
    '--cpus=1',
    '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777',
    '--env=PYTHONDONTWRITEBYTECODE=1',
    '--workdir=/tmp',
    '--entrypoint=',
    image,
    ...command
  ];
}

/** Paquet envoyé sur stdin du conteneur (aucune sortie attendue). */
export function buildBundle(job: SandboxJob): SandboxBundle {
  const limits = normalizeLimits(job.limits);
  return {
    code: job.code,
    inputs: job.inputs,
    wallTimeMs: limits.wallTimeMs,
    cpuTimeMs: limits.cpuTimeMs,
    maxOutputBytes: limits.outputBytes
  };
}

function runProcess(
  command: string,
  args: string[],
  timeoutMs: number,
  maxOutputBytes: number,
  input?: string
): Promise<ProcessOutcome> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(command, args, { stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < maxOutputBytes) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < maxOutputBytes) stderr += chunk.toString('utf8');
    });
    if (input !== undefined && child.stdin) {
      child.stdin.on('error', () => undefined);
      child.stdin.end(input, 'utf8');
    }
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({
        code: 127,
        stdout,
        stderr: `${stderr}${error.message}`,
        timedOut,
        durationMs: Date.now() - startedAt
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        code: code ?? 1,
        stdout: stdout.slice(0, maxOutputBytes),
        stderr: stderr.slice(0, maxOutputBytes),
        timedOut,
        durationMs: Date.now() - startedAt
      });
    });
  });
}

/**
 * Exécution isolée (T081) : conteneur éphémère, aucun volume, sortie bornée,
 * conteneur supprimé après le run. Le verdict n'est **pas** calculé ici : le
 * rapport du superviseur ne contient que des empreintes, comparées ensuite par
 * le consommateur aux sorties attendues.
 */
export class DockerSandbox {
  constructor(private readonly options: SandboxOptions = {}) {}

  async run(job: SandboxJob): Promise<SandboxOutcome> {
    const limits = normalizeLimits(job.limits);
    const suffix = Math.random().toString(36).slice(2, 8);
    const containerName = `cq-${job.submissionId.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 40)}-${suffix}`;
    const docker = this.options.dockerPath ?? process.env.DOCKER_PATH ?? 'docker';

    const create = await runProcess(
      docker,
      buildDockerArgs(job, containerName, this.options),
      // La création peut inclure le téléchargement initial de l'image.
      Math.max(limits.wallTimeMs, 120_000),
      64 * 1024
    );
    if (create.code !== 0) {
      throw new Error(`docker create a échoué (${create.code}) : ${create.stderr.trim().slice(0, 500)}`);
    }

    try {
      const start = await runProcess(
        docker,
        ['start', '--attach', '--interactive', containerName],
        limits.wallTimeMs + 5_000,
        limits.outputBytes + 64 * 1024,
        JSON.stringify(buildBundle(job))
      );
      const report = parseSupervisorOutput(start.stdout);

      return {
        exitCode: report?.exitCode ?? start.code,
        stdout: start.stdout,
        stderr: report?.stderr ?? start.stderr,
        timedOut: start.timedOut || report?.timedOut === true,
        durationMs: start.durationMs,
        cpuTimeMs: Math.round(report?.cpuMs ?? start.durationMs),
        cpuSource: report?.cpuSource ?? 'wall',
        report
      };
    } finally {
      await runProcess(docker, ['rm', '-f', containerName], 15_000, 4_096);
    }
  }
}
