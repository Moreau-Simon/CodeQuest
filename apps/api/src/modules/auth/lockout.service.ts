import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { RedisService } from '../../redis/redis.module';

/** Verrouillage temporaire **progressif** après 5 échecs consécutifs (FR-006, spéc. §4.1). */
export const MAX_FAILED_ATTEMPTS = 5;
/** Durée du premier verrou ; chaque verrou suivant double, jusqu'au plafond. */
export const LOCKOUT_BASE_SECONDS = 15 * 60;
export const LOCKOUT_MAX_SECONDS = 24 * 60 * 60;
/** Fenêtre pendant laquelle les échecs et les verrous successifs se cumulent. */
export const LOCKOUT_MEMORY_SECONDS = 24 * 60 * 60;
/** @deprecated conservé pour compatibilité : durée du premier verrou. */
export const LOCKOUT_WINDOW_SECONDS = LOCKOUT_BASE_SECONDS;

/** Durée du n-ième verrou consécutif : 15 min, 30 min, 1 h, 2 h… plafonnée à 24 h. */
export function lockoutDurationSeconds(level: number): number {
  const exponent = Math.max(0, Math.floor(level) - 1);
  return Math.min(LOCKOUT_BASE_SECONDS * 2 ** Math.min(exponent, 16), LOCKOUT_MAX_SECONDS);
}

/**
 * Le sujet du verrou est le **compte** quand il existe (e-mail et pseudo
 * partagent donc le même compteur), sinon l'identifiant saisi. Aucune valeur
 * n'est stockée en clair dans Redis.
 */
export function lockoutSubject(identifier: string, userId?: string | null): string {
  if (userId) return `user:${userId}`;
  return `id:${createHash('sha256').update(identifier.trim().toLowerCase()).digest('hex')}`;
}

@Injectable()
export class LockoutService {
  constructor(private readonly redis: RedisService) {}

  private keys(subject: string) {
    return {
      failures: `auth:lock:fail:${subject}`,
      lock: `auth:lock:until:${subject}`,
      level: `auth:lock:level:${subject}`
    };
  }

  /** Vrai tant qu'un verrou est actif pour ce sujet. */
  async isLocked(subject: string): Promise<boolean> {
    return (await this.redis.client.exists(this.keys(subject).lock)) === 1;
  }

  /**
   * Comptabilise un échec ; au 5ᵉ échec consécutif, pose un verrou dont la
   * durée double à chaque récidive. Renvoie vrai quand un verrou vient d'être posé.
   */
  async recordFailure(subject: string): Promise<boolean> {
    const keys = this.keys(subject);
    const failures = await this.redis.client.incr(keys.failures);
    if (failures === 1) await this.redis.client.expire(keys.failures, LOCKOUT_MEMORY_SECONDS);
    if (failures < MAX_FAILED_ATTEMPTS) return false;

    const level = await this.redis.client.incr(keys.level);
    await this.redis.client.expire(keys.level, LOCKOUT_MEMORY_SECONDS);
    await this.redis.client.set(keys.lock, String(level), 'EX', lockoutDurationSeconds(level));
    await this.redis.client.del(keys.failures);
    return true;
  }

  async reset(subject: string): Promise<void> {
    const keys = this.keys(subject);
    await this.redis.client.del(keys.failures, keys.lock, keys.level);
  }
}
