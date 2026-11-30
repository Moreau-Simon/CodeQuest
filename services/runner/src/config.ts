import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import pino from 'pino';
import { DEFAULT_NODE_IMAGE, DEFAULT_PYTHON_IMAGE } from './sandbox/sandbox';

if (typeof process.loadEnvFile === 'function') {
  for (const candidate of ['.env', '../.env', '../../.env']) {
    const fullPath = resolve(process.cwd(), candidate);
    if (existsSync(fullPath)) {
      try {
        process.loadEnvFile(fullPath);
        break;
      } catch {
        // Ignorer si déjà chargé ou inaccessible
      }
    }
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REDIS_URL: z.string().min(1),
  REDIS_PREFIX: z.string().default('codequest'),
  QUEUE_SUBMISSIONS: z.string().default('submissions'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  RUNNER_ID: z.string().default('runner-1'),
  RUNNER_CONCURRENCY: z.coerce.number().int().positive().default(4),
  RESULTS_QUEUE: z.string().default('submissions-results'),
  DLQ: z.string().default('submissions-dlq'),
  DOCKER_PATH: z.string().default('docker'),
  /** `runsc` (gVisor) obligatoire en production ; `runc` toléré en développement. */
  RUNNER_RUNTIME: z.enum(['runsc', 'runc']).default('runsc'),
  SECCOMP_PROFILE: z.string().default('infra/seccomp/runner.json'),
  PYTHON_IMAGE: z.string().default(DEFAULT_PYTHON_IMAGE),
  NODE_IMAGE: z.string().default(DEFAULT_NODE_IMAGE),
  AES_KEY_BASE64: z.string().min(1),
  AES_KEY_ID: z.string().default('v1'),
  RUNNER_METRICS_PORT: z.coerce.number().int().positive().default(9464)
});

const source: NodeJS.ProcessEnv = { ...process.env };
for (const name of ['AES_KEY_BASE64'] as const) {
  const path = source[`${name}_FILE`];
  if (!source[name] && path && existsSync(path)) source[name] = readFileSync(path, 'utf8').trim();
}

const env = envSchema.safeParse(source);
if (!env.success) {
  const details = env.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Configuration runner invalide :\n${details}`);
}

if (env.data.NODE_ENV === 'production' && env.data.RUNNER_RUNTIME !== 'runsc') {
  throw new Error('Configuration runner invalide : RUNNER_RUNTIME=runsc (gVisor) est obligatoire en production');
}

export const config = env.data;

export const logger = pino({
  level: config.LOG_LEVEL,
  base: { service: 'runner', runnerId: config.RUNNER_ID }
});
