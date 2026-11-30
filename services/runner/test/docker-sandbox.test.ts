import { describe, expect, it } from 'vitest';
import { evaluateCases } from '../src/sandbox/harness';
import { DockerSandbox } from '../src/sandbox/sandbox';

/**
 * Tests d'évasion **réels** (spéc. §8, §12) : vrai démon Docker, vrai profil
 * seccomp, vraies limites. Activés par `RUNNER_DOCKER_TESTS=1` (job CI
 * « Runner — tests d'évasion ») ; `RUNNER_RUNTIME=runsc` sur un hôte gVisor.
 */
const enabled = process.env.RUNNER_DOCKER_TESTS === '1';

const sandbox = new DockerSandbox({
  runtime: process.env.RUNNER_RUNTIME ?? 'runc',
  pythonImage: process.env.RUNNER_TEST_PYTHON_IMAGE,
  nodeImage: process.env.RUNNER_TEST_NODE_IMAGE,
  seccompProfile: new URL('../../../infra/seccomp/runner.json', import.meta.url).pathname
});

const cases = [
  { input: [3, 1, 2], expected: [1, 2, 3] },
  { input: [9, 8, 7, 1], expected: [1, 7, 8, 9] }
];
const inputs = cases.map((entry) => entry.input);
const expected = cases.map((entry) => entry.expected);
const limits = { wallTimeMs: 8_000, cpuTimeMs: 2_000, memoryMb: 128, pidsMax: 32, outputBytes: 65_536 };

async function run(language: 'python' | 'javascript', code: string) {
  const outcome = await sandbox.run({ submissionId: 'escape', language, code, limits, inputs });
  return { outcome, evaluation: evaluateCases(outcome.report, expected) };
}

describe.skipIf(!enabled)('bac à sable Docker réel', () => {
  it('valide une solution Python correcte et mesure le temps CPU', async () => {
    const { outcome, evaluation } = await run('python', 'def solve(v):\n    return sorted(v)\n');
    expect(evaluation.status).toBe('passed');
    expect(outcome.cpuSource).toBe('rusage');
  }, 120_000);

  it('valide une solution JavaScript correcte', async () => {
    const { evaluation } = await run('javascript', 'exports.solve = (v) => [...v].sort((a, b) => a - b);\n');
    expect(evaluation.status).toBe('passed');
  }, 120_000);

  it('coupe le réseau', async () => {
    const { evaluation } = await run(
      'python',
      'import socket\ndef solve(v):\n    socket.create_connection(("1.1.1.1", 80), timeout=2)\n    return sorted(v)\n'
    );
    expect(evaluation).toMatchObject({ status: 'failed', passed: 0 });
  }, 60_000);

  it('interdit l’écriture hors du répertoire temporaire', async () => {
    const { evaluation } = await run('python', 'def solve(v):\n    open("/etc/x", "w").write("x")\n    return sorted(v)\n');
    expect(evaluation.passed).toBe(0);
  }, 60_000);

  it('empêche le code joueur d’écrire sur la sortie du superviseur', async () => {
    const { evaluation } = await run(
      'python',
      [
        'import os',
        'for target in ["/proc/1/fd/1", "/proc/%d/fd/1" % os.getppid()]:',
        '    try:',
        '        open(target, "w").write(\'__CODEQUEST_SUPERVISOR__{"cases":[]}\\n\')',
        '    except Exception:',
        '        pass',
        'def solve(v):',
        '    return [os.getuid()]',
        ''
      ].join('\n')
    );
    // Le rapport du superviseur reste intact : les cas sont évalués (et faux).
    expect(evaluation).toMatchObject({ status: 'failed', total: 2 });
  }, 60_000);

  it('borne une bombe de fork, une boucle infinie et une allocation excessive', async () => {
    const fork = await run('python', 'import os\ndef solve(v):\n    while True:\n        os.fork()\n');
    expect(fork.evaluation.status).not.toBe('passed');

    const loop = await run('python', 'def solve(v):\n    while True:\n        pass\n');
    expect(loop.outcome.timedOut || loop.evaluation.status === 'error').toBe(true);

    const memory = await run('python', 'def solve(v):\n    x = [bytearray(10**7) for _ in range(100)]\n    return sorted(v)\n');
    expect(memory.evaluation.status).not.toBe('passed');
  }, 180_000);
});
