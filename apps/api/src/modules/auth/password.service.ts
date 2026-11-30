import { Injectable, Logger } from '@nestjs/common';
import argon2 from 'argon2';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * Mots de passe les plus courants (échantillon local, FR-002).
 *
 * La liste complète peut être fournie hors dépôt via
 * `COMPROMISED_PASSWORDS_FILE` (un mot de passe par ligne) ; le fichier est
 * rechargé paresseusement. En complément, `HIBP_ENABLED=true` interroge
 * l'API « Pwned Passwords » de Have I Been Pwned par k-anonymat : seuls les 5
 * premiers caractères du SHA-1 quittent le serveur, jamais le mot de passe.
 * En cas d'indisponibilité de l'API, la vérification locale reste appliquée.
 */
const EMBEDDED_COMPROMISED = [
  '123456789012',
  'password1234',
  'motdepasse123',
  'qwertyuiop12',
  'azertyuiop12',
  'iloveyou1234',
  'administrator',
  'passwordpassword',
  'letmein123456',
  'welcome123456',
  'correcthorsebatterystaple'
];

/** Paramètres Argon2id de la constitution (19 MiB, 2 itérations, parallélisme 1). */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1
} as const;

const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const HIBP_TIMEOUT_MS = 2_000;

@Injectable()
export class PasswordService {
  private readonly logger = new Logger(PasswordService.name);
  private compromised?: ReadonlySet<string>;
  private dummyHash?: Promise<string>;

  async hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      // Hash corrompu ou format inconnu : jamais d'exception vers l'appelant.
      return false;
    }
  }

  /**
   * Vérification factice (identifiant inconnu) : même coût Argon2id qu'un
   * compte réel, résultat toujours faux.
   */
  async verifyAgainstDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash('codequest-dummy-password-for-timing');
    await this.verify(await this.dummyHash, password);
    return false;
  }

  /** Vrai si le mot de passe figure dans la liste locale ou dans Pwned Passwords. */
  async isCompromised(password: string): Promise<boolean> {
    if (this.loadCompromised().has(password.toLowerCase())) return true;
    if (process.env.HIBP_ENABLED !== 'true') return false;
    return this.isPwned(password);
  }

  /** Requête k-anonymat : `GET /range/<5 premiers caractères du SHA-1>`. */
  private async isPwned(password: string): Promise<boolean> {
    const digest = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    const prefix = digest.slice(0, 5);
    const suffix = digest.slice(5);
    try {
      const response = await fetch(`${HIBP_RANGE_URL}${prefix}`, {
        headers: { 'Add-Padding': 'true', 'User-Agent': 'CodeQuest-password-check' },
        signal: AbortSignal.timeout(HIBP_TIMEOUT_MS)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.text();
      return body.split(/\r?\n/).some((line) => {
        const [hash, count] = line.trim().split(':');
        return hash === suffix && Number(count) > 0;
      });
    } catch (error) {
      this.logger.warn(`Pwned Passwords indisponible, vérification locale seule : ${String(error)}`);
      return false;
    }
  }

  private loadCompromised(): ReadonlySet<string> {
    if (this.compromised) return this.compromised;

    const entries = new Set(EMBEDDED_COMPROMISED.map((value) => value.toLowerCase()));
    const file = process.env.COMPROMISED_PASSWORDS_FILE;
    if (file) {
      try {
        // Fichier optionnel, absent en test : lecture directe et tolérante.
        for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
          const value = line.trim().toLowerCase();
          if (value) entries.add(value);
        }
      } catch {
        // Fichier illisible : on conserve la liste embarquée.
      }
    }

    this.compromised = entries;
    return entries;
  }
}
