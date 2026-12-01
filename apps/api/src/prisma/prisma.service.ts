import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { resolveFileSecrets, type FileReader } from '../config/file-secrets';

export type TransactionCallback<T> = (tx: Prisma.TransactionClient) => Promise<T>;

export interface TransactionOptions {
  timeoutMs?: number;
  maxWaitMs?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

/**
 * Client Prisma unique de l'application (T025).
 *
 * - `runInTransaction` borne les transactions (pas de transaction ouverte
 *   indéfiniment sous charge) ;
 * - les erreurs de contrainte unique sont exposées via des helpers typés pour
 *   que les services renvoient un 409 métier plutôt qu'un 500.
 */
/**
 * URL de connexion, y compris depuis un Docker secret (`DATABASE_URL_FILE`).
 *
 * Écart B-4 : Prisma ne lit que `DATABASE_URL` dans `process.env` ; en
 * production, l'URL n'est fournie que par fichier. On ne passe pas par
 * `config/env` : ce module est importé statiquement par des tests d'intégration
 * avant que les URL des conteneurs soient connues.
 */
export function databaseUrlFrom(
  source: NodeJS.ProcessEnv,
  read?: FileReader
): string | undefined {
  return resolveFileSecrets(source, read).DATABASE_URL || undefined;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const url = databaseUrlFrom(process.env);
    super({ log: ['warn', 'error'], ...(url ? { datasources: { db: { url } } } : {}) });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async runInTransaction<T>(
    callback: TransactionCallback<T>,
    options: TransactionOptions = {}
  ): Promise<T> {
    return this.$transaction(callback, {
      maxWait: options.maxWaitMs ?? 5_000,
      timeout: options.timeoutMs ?? 10_000,
      isolationLevel: options.isolationLevel
    });
  }

  isUniqueConstraintError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      typeof error === 'object'
    );
  }

  /** Champs concernés par une violation d'unicité (ex. `['email']`). */
  uniqueConstraintTarget(error: unknown): string[] {
    if (!this.isUniqueConstraintError(error)) return [];
    const target = error.meta?.target;
    if (Array.isArray(target)) return target.map(String);
    if (typeof target === 'string') return [target];
    return [];
  }
}
