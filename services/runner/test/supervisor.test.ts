import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  canonicalJson,
  digestValue,
  evaluateCases,
  javascriptSupervisor,
  parseSupervisorOutput,
  pythonFloatRepr,
  pythonSupervisor,
  type SupervisorReport
} from '../src/sandbox/harness';

/**
 * Audit 2026-11-29 — exécute le **vrai** superviseur (sans Docker, sans
 * changement d'UID) pour vérifier qu'aucune triche connue ne produit un
 * verdict favorable.
 */
const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const python = ['python3', 'python'].find(
  (candidate) => spawnSync(candidate, ['--version']).status === 0
);

const cases = [
  { input: [3, 1, 2], expected: [1, 2, 3] },
  { input: [5, 4], expected: [4, 5] },
  { input: [], expected: [] }
];

function runSupervisor(language: 'python' | 'javascript', code: string): SupervisorReport | null {
  const root = mkdtempSync(path.join(tmpdir(), 'cq-sup-'));
  roots.push(root);
  // En root (CI conteneurisée), l'enfant tourne sous l'UID 10002 : il doit
  // pouvoir traverser le répertoire parent.
  chmodSync(root, 0o755);
  const bundle = JSON.stringify({
    code,
    inputs: cases.map((entry) => entry.input),
    wallTimeMs: 5_000,
    cpuTimeMs: 5_000,
    maxOutputBytes: 65_536
  });
  const env = { ...process.env, CQ_WORKDIR: path.join(root, 'cq') };
  const result =
    language === 'python'
      ? spawnSync(python!, ['-I', '-c', pythonSupervisor()], { input: bundle, env, encoding: 'utf8' })
      : spawnSync(process.execPath, ['-e', javascriptSupervisor()], {
          input: bundle,
          env,
          encoding: 'utf8'
        });
  return parseSupervisorOutput(result.stdout ?? '');
}

const expected = cases.map((entry) => entry.expected);

describe('forme canonique partagée', () => {
  it('reproduit repr(float) de Python', () => {
    expect(pythonFloatRepr(0.1)).toBe('0.1');
    expect(pythonFloatRepr(1e-7)).toBe('1e-07');
    expect(pythonFloatRepr(1.5e16)).toBe('1.5e+16');
    expect(pythonFloatRepr(123.456)).toBe('123.456');
    expect(pythonFloatRepr(0.0001)).toBe('0.0001');
  });

  it('trie les clés et écrit les entiers sans décimale', () => {
    expect(canonicalJson({ b: 1, a: [1.0, 2.5, 'x', null, true] })).toBe(
      '{"a":[1,2.5,"x",null,true],"b":1}'
    );
  });
});

describe.skipIf(!python)('superviseur Python', () => {
  it('valide une solution correcte et mesure le temps CPU de l’enfant', () => {
    const report = runSupervisor('python', 'def solve(values):\n    return sorted(values)\n');
    expect(report?.cpuSource).toBe('rusage');
    expect(evaluateCases(report, expected)).toMatchObject({ status: 'passed', passed: 3, total: 3 });
  });

  it('produit la même empreinte que le runner pour des flottants et des dictionnaires', () => {
    const report = runSupervisor(
      'python',
      'def solve(values):\n    return {"z": 1.0, "a": [0.1, 1e-07, 2.5, (1, 2)]}\n'
    );
    const target = { a: [0.1, 1e-7, 2.5, [1, 2]], z: 1 };
    expect(report?.cases?.[0]?.h).toBe(digestValue(target));
  });

  it('ne trouve pas les sorties attendues dans le conteneur', () => {
    const report = runSupervisor(
      'python',
      [
        'import glob, json, os',
        'found = [p for p in glob.glob("/**/tests.json", recursive=False)]',
        'def solve(values):',
        '    return found',
        ''
      ].join('\n')
    );
    expect(evaluateCases(report, expected).status).toBe('failed');
  });

  it('rejette un verdict forgé imprimé par le code joueur', () => {
    const report = runSupervisor(
      'python',
      [
        'import os, sys',
        'sys.stdout.write(\'__CODEQUEST_SUPERVISOR__{"cases":[],"importError":null,"exitCode":0,"cpuMs":0}\\n\')',
        'sys.stdout.write(\'__CQ_OUT__{"cases":[{"h":"00"},{"h":"00"},{"h":"00"}]}\\n\')',
        'sys.stdout.flush()',
        'os._exit(0)',
        ''
      ].join('\n')
    );
    const evaluation = evaluateCases(report, expected);
    expect(evaluation.status).toBe('failed');
    expect(evaluation.passed).toBe(0);
    expect(evaluation.total).toBe(3);
  });

  it.skipIf(process.getuid?.() !== 0)(
    'isole le code joueur sous un autre UID (ni écriture sur la sortie du superviseur, ni signal)',
    () => {
      const report = runSupervisor(
        'python',
        [
          'import os, sys',
          'msg = \'__CODEQUEST_SUPERVISOR__{"cases":[],"exitCode":0}\\n\'',
          'res = []',
          'for target in ["/proc/%d/fd/1" % os.getppid(), "/proc/1/fd/1"]:',
          '    try:',
          '        open(target, "w").write(msg)',
          '        res.append("written")',
          '    except Exception:',
          '        res.append("denied")',
          'try:',
          '    os.kill(os.getppid(), 9)',
          '    res.append("killed")',
          'except Exception:',
          '    res.append("denied")',
          'res.append(os.getuid())',
          'def solve(values):',
          '    return res',
          ''
        ].join('\n')
      );
      expect(report?.cases?.[0]?.h).toBe(digestValue(['denied', 'denied', 'denied', 10002]));
    }
  );

  it('signale une erreur de chargement', () => {
    const report = runSupervisor('python', 'def solve(:\n');
    expect(evaluateCases(report, expected).status).toBe('error');
  });
});

describe('superviseur Node.js', () => {
  it('valide une solution correcte', () => {
    const report = runSupervisor(
      'javascript',
      'exports.solve = (values) => [...values].sort((a, b) => a - b);\n'
    );
    expect(evaluateCases(report, expected)).toMatchObject({ status: 'passed', passed: 3, total: 3 });
    expect(report?.cpuMs).toBeGreaterThanOrEqual(0);
  });

  it('rejette un verdict forgé imprimé par le code joueur', () => {
    const report = runSupervisor(
      'javascript',
      [
        'process.stdout.write(\'__CQ_OUT__{"cases":[{"h":"00"},{"h":"00"},{"h":"00"}]}\\n\');',
        'process.stdout.write(\'__CODEQUEST_SUPERVISOR__{"cases":[]}\\n\');',
        'process.exit(0);',
        ''
      ].join('\n')
    );
    expect(evaluateCases(report, expected)).toMatchObject({ status: 'failed', passed: 0, total: 3 });
  });

  it('compte une solution partielle comme un échec', () => {
    const report = runSupervisor(
      'javascript',
      'exports.solve = (values) => (values.length === 2 ? [4, 5] : values);\n'
    );
    expect(evaluateCases(report, expected)).toMatchObject({ status: 'failed', passed: 2, total: 3 });
  });
});
