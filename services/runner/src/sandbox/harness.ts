import { createHash } from 'node:crypto';

/**
 * Protocole d'exécution du bac à sable (T081, FR-027/FR-028, audit 2026-11-29).
 *
 * Le conteneur ne reçoit **jamais** les sorties attendues. Il reçoit sur stdin
 * un paquet `{ code, inputs, wallTimeMs, cpuTimeMs }` lu par un superviseur de
 * confiance :
 *
 * 1. le superviseur démarre en UID 0 avec uniquement `CAP_SETUID`/`CAP_SETGID`,
 *    écrit le code et les entrées dans `/tmp/cq` (lecture seule pour l'enfant) ;
 * 2. il lance le code joueur dans un processus enfant sous l'UID 10002, sans
 *    accès à sa sortie standard (tubes vers des fichiers privés), puis
 *    abandonne lui-même ses privilèges (UID 10001) : l'enfant ne peut ni lire
 *    `/proc/<superviseur>/fd`, ni le signaler, ni écrire sur la sortie du
 *    conteneur ;
 * 3. l'enfant renvoie, pour chaque entrée, l'empreinte SHA-256 de la forme
 *    canonique JSON de son résultat ;
 * 4. le superviseur mesure le **temps CPU de l'enfant** (rusage des enfants),
 *    puis publie un unique rapport `__CODEQUEST_SUPERVISOR__{...}`.
 *
 * Le runner compare ensuite ces empreintes à celles des sorties attendues, qu'il
 * est seul à connaître : forger un verdict exigerait de connaître les bonnes
 * réponses, c'est-à-dire de résoudre le défi.
 */

export const SUPERVISOR_MARKER = '__CODEQUEST_SUPERVISOR__';
export const CHILD_MARKER = '__CQ_OUT__';
export const CHILD_UID = 10002;
export const SUPERVISOR_UID = 10001;

export interface SandboxBundle {
  code: string;
  inputs: unknown[];
  wallTimeMs: number;
  cpuTimeMs: number;
  maxOutputBytes: number;
}

export interface SupervisorCase {
  /** Empreinte SHA-256 hexadécimale de la sortie canonique. */
  h?: string;
  /** Nom de l'exception levée par la solution pour ce cas. */
  e?: string;
}

export interface SupervisorReport {
  cases: SupervisorCase[] | null;
  importError: string | null;
  exitCode: number;
  signal: string | null;
  timedOut: boolean;
  cpuMs: number;
  cpuSource: 'rusage' | 'proc' | 'wall';
  stderr: string;
}

// ---------------------------------------------------------------------------
// Forme canonique JSON (identique en Python et en JavaScript)
// ---------------------------------------------------------------------------

/**
 * Source unique (JavaScript pur) de la forme canonique JSON, partagée entre le
 * runner et le harnais Node exécuté dans le conteneur. La version Python
 * (`canon` + `json.dumps(sort_keys=True, separators=(",", ":"))`) produit la
 * même chaîne :
 *
 * - clés triées, aucun espace ;
 * - entiers (y compris flottants entiers) sans partie décimale ;
 * - flottants au format `repr` Python (`0.1`, `1e-07`, `1.5e+16`).
 */
const CANONICAL_SOURCE = String.raw`
function pythonFloatRepr(value) {
  if (!Number.isFinite(value)) throw new Error("Valeur numérique non finie");
  if (Object.is(value, -0)) return "-0.0";
  const sign = value < 0 ? "-" : "";
  const parts = Math.abs(value).toExponential().split("e");
  const digits = parts[0].replace(".", "");
  const exponent = Number(parts[1]);
  if (exponent >= -4 && exponent < 16) {
    if (exponent >= 0) {
      const integer = digits.slice(0, exponent + 1).padEnd(exponent + 1, "0");
      const fraction = digits.slice(exponent + 1) || "0";
      return sign + integer + "." + fraction;
    }
    return sign + "0." + "0".repeat(-exponent - 1) + digits;
  }
  const tail = digits.slice(1);
  const expAbs = String(Math.abs(exponent)).padStart(2, "0");
  return sign + digits[0] + (tail ? "." + tail : "") + "e" + (exponent < 0 ? "-" : "+") + expAbs;
}
function canonicalJson(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Valeur numérique non finie");
    return Number.isInteger(value) ? BigInt(value).toString() : pythonFloatRepr(value);
  }
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  if (typeof value === "object") {
    const entries = Object.entries(value)
      .filter((entry) => entry[1] !== undefined)
      .sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
    return "{" + entries.map((entry) => JSON.stringify(entry[0]) + ":" + canonicalJson(entry[1])).join(",") + "}";
  }
  throw new TypeError(typeof value + " non sérialisable");
}
`;

const canonical = new Function(
  `${CANONICAL_SOURCE}\nreturn { pythonFloatRepr, canonicalJson };`
)() as {
  pythonFloatRepr: (value: number) => string;
  canonicalJson: (value: unknown) => string;
};

/** Équivalent de `repr(float)` en Python. */
export const pythonFloatRepr = canonical.pythonFloatRepr;

/** Forme canonique JSON commune au runner et aux harnais Python/Node. */
export const canonicalJson = canonical.canonicalJson;

export function digestValue(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}

// ---------------------------------------------------------------------------
// Code exécuté dans le conteneur
// ---------------------------------------------------------------------------

const PYTHON_CHILD = String.raw`import hashlib, json, os, sys
WORK = os.environ.get("CQ_WORKDIR", "/tmp/cq")
sys.path.insert(0, WORK)
MARK = "${CHILD_MARKER}"
def canon(v):
    if v is None or isinstance(v, bool) or isinstance(v, str):
        return v
    if isinstance(v, int):
        return v
    if isinstance(v, float):
        if v != v or v in (float("inf"), float("-inf")):
            raise ValueError("valeur non finie")
        return int(v) if v.is_integer() else v
    if isinstance(v, (list, tuple)):
        return [canon(x) for x in v]
    if isinstance(v, dict):
        return {str(k): canon(x) for k, x in v.items()}
    raise TypeError(type(v).__name__ + " non sérialisable")
def digest(v):
    text = json.dumps(canon(v), sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()
try:
    from main import solve
except BaseException as exc:
    sys.stdout.write(MARK + json.dumps({"import_error": (type(exc).__name__ + ": " + str(exc))[:300]}) + "\n")
    sys.stdout.flush()
    raise SystemExit(0)
with open(os.path.join(WORK, "inputs.json"), encoding="utf-8") as handle:
    inputs = json.load(handle)
cases = []
for value in inputs:
    try:
        cases.append({"h": digest(solve(value))})
    except Exception as exc:
        cases.append({"e": type(exc).__name__})
sys.stdout.write(MARK + json.dumps({"cases": cases}) + "\n")
sys.stdout.flush()
`;

const PYTHON_SUPERVISOR = String.raw`import json, os, resource, signal, subprocess, sys, time
MARK = "${SUPERVISOR_MARKER}"
CHILD_MARK = "${CHILD_MARKER}"
WORK = os.environ.get("CQ_WORKDIR", "/tmp/cq")
CHILD = ${JSON.stringify(PYTHON_CHILD)}
bundle = json.loads(sys.stdin.buffer.read().decode("utf-8"))
max_out = int(bundle.get("maxOutputBytes", 1048576))
cpu_s = max(1, int(-(-int(bundle.get("cpuTimeMs", 5000)) // 1000)))
wall_s = max(1.0, int(bundle.get("wallTimeMs", 10000)) / 1000.0)
privileged = os.getuid() == 0
os.makedirs(WORK, mode=0o755, exist_ok=True)
os.chmod(WORK, 0o755)
def put(name, content):
    path = os.path.join(WORK, name)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(content)
    os.chmod(path, 0o644)
put("main.py", bundle["code"])
put("child.py", CHILD)
put("inputs.json", json.dumps(bundle["inputs"]))
io_dir = WORK + "-io-%d" % os.getpid()
os.makedirs(io_dir, mode=0o700, exist_ok=True)
out = open(os.path.join(io_dir, "out"), "w+b")
err = open(os.path.join(io_dir, "err"), "w+b")
def demote():
    if privileged:
        os.setgroups([])
        os.setgid(${CHILD_UID})
        os.setuid(${CHILD_UID})
    resource.setrlimit(resource.RLIMIT_CPU, (cpu_s, cpu_s + 1))
    os.setsid()
env = {"PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"), "HOME": "/tmp", "CQ_WORKDIR": WORK, "PYTHONHASHSEED": "0", "PYTHONDONTWRITEBYTECODE": "1"}
started = time.monotonic()
proc = subprocess.Popen([sys.executable, "-I", os.path.join(WORK, "child.py")], cwd=WORK, stdin=subprocess.DEVNULL, stdout=out, stderr=err, env=env, preexec_fn=demote, close_fds=True)
if privileged:
    os.setgroups([])
    os.setgid(${SUPERVISOR_UID})
    os.setuid(${SUPERVISOR_UID})
timed_out = False
try:
    proc.wait(timeout=wall_s)
except subprocess.TimeoutExpired:
    timed_out = True
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except Exception:
        proc.kill()
    proc.wait()
wall_ms = (time.monotonic() - started) * 1000.0
cpu_source = "rusage"
try:
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    cpu_ms = (usage.ru_utime + usage.ru_stime) * 1000.0
except Exception:
    cpu_ms = wall_ms
    cpu_source = "wall"
def read(handle, limit):
    handle.flush()
    handle.seek(0)
    return handle.read(limit).decode("utf-8", "replace")
stdout = read(out, max_out)
stderr = read(err, 8192)
payload = None
for line in reversed(stdout.splitlines()):
    if line.startswith(CHILD_MARK):
        try:
            payload = json.loads(line[len(CHILD_MARK):])
        except Exception:
            payload = None
        break
code = proc.returncode
report = {
    "cases": payload.get("cases") if isinstance(payload, dict) else None,
    "importError": payload.get("import_error") if isinstance(payload, dict) else None,
    "exitCode": code if code is not None and code >= 0 else 128 + (-(code or 0)),
    "signal": signal.Signals(-code).name if code is not None and code < 0 else None,
    "timedOut": timed_out or code == -signal.SIGXCPU,
    "cpuMs": round(cpu_ms, 3),
    "cpuSource": cpu_source,
    "stderr": stderr,
}
sys.stdout.write(MARK + json.dumps(report) + "\n")
sys.stdout.flush()
`;

const JAVASCRIPT_CHILD = String.raw`"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const WORK = process.env.CQ_WORKDIR || "/tmp/cq";
const MARK = "${CHILD_MARKER}";
${CANONICAL_SOURCE}
const write = (value) => fs.writeSync(1, MARK + JSON.stringify(value) + "\n");
let solve;
try {
  const user = require(path.join(WORK, "main.js"));
  solve = (user && (user.solve || user.default)) || globalThis.solve;
  if (typeof solve !== "function") throw new TypeError("solve() introuvable");
} catch (error) {
  write({ import_error: String((error && error.name) || "Error") + ": " + String((error && error.message) || error).slice(0, 300) });
  process.exit(0);
}
const inputs = JSON.parse(fs.readFileSync(path.join(WORK, "inputs.json"), "utf8"));
const cases = [];
for (const value of inputs) {
  try {
    const text = canonicalJson(solve(value));
    cases.push({ h: crypto.createHash("sha256").update(text, "utf8").digest("hex") });
  } catch (error) {
    cases.push({ e: String((error && error.name) || "Error") });
  }
}
write({ cases });
`;

const JAVASCRIPT_SUPERVISOR = String.raw`"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const MARK = "${SUPERVISOR_MARKER}";
const CHILD_MARK = "${CHILD_MARKER}";
const WORK = process.env.CQ_WORKDIR || "/tmp/cq";
const CHILD = ${JSON.stringify(JAVASCRIPT_CHILD)};
const bundle = JSON.parse(fs.readFileSync(0, "utf8"));
const maxOut = Number(bundle.maxOutputBytes || 1048576);
const wallMs = Math.max(1000, Number(bundle.wallTimeMs || 10000));
const privileged = typeof process.getuid === "function" && process.getuid() === 0;
fs.mkdirSync(WORK, { recursive: true, mode: 0o755 });
fs.chmodSync(WORK, 0o755);
const put = (name, content) => { const file = path.join(WORK, name); fs.writeFileSync(file, content, "utf8"); fs.chmodSync(file, 0o644); };
put("main.js", bundle.code);
put("child.js", CHILD);
put("inputs.json", JSON.stringify(bundle.inputs));
const ioDir = WORK + "-io-" + process.pid;
fs.mkdirSync(ioDir, { recursive: true, mode: 0o700 });
const outFd = fs.openSync(path.join(ioDir, "out"), "w+");
const errFd = fs.openSync(path.join(ioDir, "err"), "w+");
const childrenCpuTicks = () => {
  const stat = fs.readFileSync("/proc/self/stat", "utf8");
  const rest = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  return Number(rest[13]) + Number(rest[14]);
};
const options = { cwd: WORK, stdio: ["ignore", outFd, errFd], env: { PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp", CQ_WORKDIR: WORK }, detached: true };
if (privileged) { options.uid = ${CHILD_UID}; options.gid = ${CHILD_UID}; }
let ticksBefore = null;
try { ticksBefore = childrenCpuTicks(); } catch (error) { ticksBefore = null; }
const started = process.hrtime.bigint();
const child = spawn(process.execPath, [path.join(WORK, "child.js")], options);
if (privileged) { process.setgroups([]); process.setgid(${SUPERVISOR_UID}); process.setuid(${SUPERVISOR_UID}); }
let timedOut = false;
const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, "SIGKILL"); } catch (error) { child.kill("SIGKILL"); } }, wallMs);
const read = (fd, limit) => { const buffer = Buffer.alloc(limit); const size = fs.readSync(fd, buffer, 0, limit, 0); return buffer.subarray(0, size).toString("utf8"); };
child.on("exit", (code, signal) => {
  clearTimeout(timer);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  let cpuMs = elapsedMs;
  let cpuSource = "wall";
  try {
    const after = childrenCpuTicks();
    if (ticksBefore !== null && Number.isFinite(after)) { cpuMs = (after - ticksBefore) * 10; cpuSource = "proc"; }
  } catch (error) { /* repli sur le temps mural */ }
  const stdout = read(outFd, maxOut);
  const stderr = read(errFd, 8192);
  let payload = null;
  const lines = stdout.split(/\r?\n/).reverse();
  const line = lines.find((entry) => entry.startsWith(CHILD_MARK));
  if (line) { try { payload = JSON.parse(line.slice(CHILD_MARK.length)); } catch (error) { payload = null; } }
  const report = {
    cases: payload && Array.isArray(payload.cases) ? payload.cases : null,
    importError: payload && payload.import_error ? payload.import_error : null,
    exitCode: code === null ? 137 : code,
    signal: signal || null,
    timedOut,
    cpuMs,
    cpuSource,
    stderr
  };
  fs.writeSync(1, MARK + JSON.stringify(report) + "\n");
});
`;

export function pythonSupervisor(): string {
  return PYTHON_SUPERVISOR;
}

export function javascriptSupervisor(): string {
  return JAVASCRIPT_SUPERVISOR;
}

/** Extrait le dernier rapport émis par le superviseur. */
export function parseSupervisorOutput(stdout: string): SupervisorReport | null {
  const line = stdout
    .split(/\r?\n/)
    .reverse()
    .find((entry) => entry.startsWith(SUPERVISOR_MARKER));
  if (!line) return null;
  try {
    const raw = JSON.parse(line.slice(SUPERVISOR_MARKER.length)) as Partial<SupervisorReport>;
    return {
      cases: Array.isArray(raw.cases) ? raw.cases : null,
      importError: typeof raw.importError === 'string' ? raw.importError : null,
      exitCode: Number.isFinite(raw.exitCode) ? Number(raw.exitCode) : 1,
      signal: typeof raw.signal === 'string' ? raw.signal : null,
      timedOut: raw.timedOut === true,
      cpuMs: Number.isFinite(raw.cpuMs) ? Math.max(0, Number(raw.cpuMs)) : 0,
      cpuSource: raw.cpuSource === 'rusage' || raw.cpuSource === 'proc' ? raw.cpuSource : 'wall',
      stderr: typeof raw.stderr === 'string' ? raw.stderr : ''
    };
  } catch {
    return null;
  }
}

export interface Evaluation {
  status: 'passed' | 'failed' | 'error';
  passed: number;
  total: number;
  reason: string | null;
}

/**
 * Comparaison **côté runner** des empreintes renvoyées avec les sorties
 * attendues. `total` vient toujours des tests déchiffrés par le runner.
 */
export function evaluateCases(
  report: SupervisorReport | null,
  expected: readonly unknown[]
): Evaluation {
  const total = expected.length;
  if (!report) {
    return { status: 'error', passed: 0, total, reason: 'Aucun rapport du bac à sable' };
  }
  if (report.importError) {
    return { status: 'error', passed: 0, total, reason: `Chargement impossible : ${report.importError}` };
  }
  if (!report.cases) {
    return { status: 'error', passed: 0, total, reason: 'Exécution interrompue avant la fin des tests' };
  }

  let passed = 0;
  let reason: string | null = null;
  for (let index = 0; index < total; index += 1) {
    const actual = report.cases[index];
    let ok = false;
    if (actual?.h) {
      try {
        ok = actual.h === digestValue(expected[index]);
      } catch {
        ok = false;
      }
    }
    if (ok) passed += 1;
    else if (reason === null) {
      reason = actual?.e
        ? `Cas ${index + 1} : ${actual.e}`
        : `Cas ${index + 1} : sortie incorrecte`;
    }
  }
  if (report.cases.length !== total && reason === null) {
    reason = 'Nombre de résultats inattendu';
  }
  const status = passed === total && report.cases.length === total ? 'passed' : 'failed';
  return { status, passed, total, reason: status === 'passed' ? null : reason };
}
