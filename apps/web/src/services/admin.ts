import { api } from './api-client';
import type { components } from './api-types';

export interface AdminStats {
  activeUsers: number;
  totalSubmissions: number;
  passedSubmissions: number;
  pendingSubmissions: number;
  successRate: number;
  popularChallenges: Array<{
    challengeId: string;
    title: string;
    difficulty: number;
    submissionsCount: number;
  }>;
}

export interface AdminUser {
  id: string;
  email: string;
  pseudonym: string;
  status: 'pending' | 'active' | 'suspended' | 'deleted';
  level: number;
  xp: number;
  createdAt: string;
  roles: string[];
}

export interface AdminAuditLog {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  ipPrefix: string | null;
  createdAt: string;
}

export interface ChallengeDraftInput {
  themeId: string;
  type: string;
  difficulty: number;
  title: string;
  statement: string;
  languages: string[];
  basePoints: number;
  perfMax?: number;
  referenceSolution?: string;
  tests?: Array<{
    input: unknown;
    expected: unknown;
    isHidden?: boolean;
    name?: string;
  }>;
}

export function fetchAdminStats(signal?: AbortSignal): Promise<AdminStats> {
  return api.get<AdminStats>('/admin/stats', { signal });
}

export function fetchAdminUsers(
  cursor?: string,
  signal?: AbortSignal
): Promise<{ items: AdminUser[]; nextCursor: string | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return api.get(`/admin/users${query}`, { signal });
}

export function assignUserRole(userId: string, role: string): Promise<{ ok: boolean }> {
  return api.post(`/admin/users/${userId}/roles`, { role });
}

export function revokeUserRole(userId: string, role: string): Promise<{ ok: boolean }> {
  return api.delete(`/admin/users/${userId}/roles/${role}`);
}

export function updateUserStatus(
  userId: string,
  status: string,
  reason?: string
): Promise<{ id: string; status: string }> {
  return api.patch(`/admin/users/${userId}/status`, { status, reason });
}

export function createChallengeDraft(data: ChallengeDraftInput): Promise<{ id: string }> {
  return api.post('/admin/challenges', data);
}

/** Run de validation exécuté par le runner (écart B-3, contrat `ChallengeValidationRun`). */
export type ChallengeValidationRun = components['schemas']['ChallengeValidationRun'];

const FINISHED_VALIDATION_STATUSES = new Set(['passed', 'failed', 'error', 'timeout', 'rejected']);

/** Confie la solution de référence au runner ; le verdict est suivi via `waitForValidation`. */
export function validateChallenge(challengeId: string): Promise<ChallengeValidationRun> {
  return api.post(`/admin/challenges/${challengeId}/validate`);
}

export function fetchValidationRun(
  challengeId: string,
  validationRunId: string,
  signal?: AbortSignal
): Promise<ChallengeValidationRun> {
  return api.get(`/admin/challenges/${challengeId}/validations/${validationRunId}`, { signal });
}

/** Interroge le run jusqu'au verdict du runner, sans jamais en déduire un localement. */
export async function waitForValidation(
  challengeId: string,
  validationRunId: string,
  options: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<ChallengeValidationRun> {
  const intervalMs = options.intervalMs ?? 1_000;
  const deadline = Date.now() + (options.timeoutMs ?? 120_000);
  for (;;) {
    const run = await fetchValidationRun(challengeId, validationRunId, options.signal);
    if (FINISHED_VALIDATION_STATUSES.has(run.status)) return run;
    if (Date.now() >= deadline) {
      // Code seul : la page traduit via `admin.validationTimeout` (FR-107).
      throw new Error('VALIDATION_TIMEOUT');
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

export function fetchAuditLogs(
  params: { actorId?: string; cursor?: string } = {},
  signal?: AbortSignal
): Promise<{ items: AdminAuditLog[]; nextCursor: string | null }> {
  const searchParams = new URLSearchParams();
  if (params.actorId) searchParams.set('actorId', params.actorId);
  if (params.cursor) searchParams.set('cursor', params.cursor);
  const q = searchParams.toString();
  return api.get(`/admin/audit-logs${q ? `?${q}` : ''}`, { signal });
}

// ---------------------------------------------------------------------------
// Contenus (spéc. §4.12) : thématiques, cours, lore, boss, boutique, prérequis
// ---------------------------------------------------------------------------

export type AdminContentKind = 'themes' | 'lessons' | 'lore' | 'bosses' | 'shop';

export type AdminRecord = Record<string, unknown> & { id: string };

const CONTENT_PATHS: Record<AdminContentKind, string> = {
  themes: '/admin/themes',
  lessons: '/admin/lessons',
  lore: '/admin/lore/chapters',
  bosses: '/admin/bosses',
  shop: '/admin/shop/items'
};

export function listAdminContent(kind: AdminContentKind, signal?: AbortSignal): Promise<AdminRecord[]> {
  return api.get<AdminRecord[]>(CONTENT_PATHS[kind], { signal });
}

export function getAdminLesson(lessonId: string, signal?: AbortSignal): Promise<AdminRecord> {
  return api.get<AdminRecord>(`/admin/lessons/${encodeURIComponent(lessonId)}`, { signal });
}

export function createAdminContent(
  kind: AdminContentKind,
  body: Record<string, unknown>
): Promise<AdminRecord> {
  return api.post<AdminRecord>(CONTENT_PATHS[kind], body);
}

export function updateAdminContent(
  kind: AdminContentKind,
  id: string,
  body: Record<string, unknown>
): Promise<AdminRecord> {
  return api.patch<AdminRecord>(`${CONTENT_PATHS[kind]}/${encodeURIComponent(id)}`, body);
}

export function deleteAdminContent(kind: AdminContentKind, id: string): Promise<unknown> {
  return api.delete<unknown>(`${CONTENT_PATHS[kind]}/${encodeURIComponent(id)}`);
}

export interface AdminChallengeSummary {
  id: string;
  title: string;
  type: string;
  difficulty: number;
  status: string;
  themeId: string;
  currentVersion: number;
  createdAt: string;
}

export function listAdminChallenges(signal?: AbortSignal): Promise<AdminChallengeSummary[]> {
  return api.get<AdminChallengeSummary[]>('/admin/challenges', { signal });
}

export interface AdminPrerequisite {
  id: string;
  challengeId: string;
  requiredChallengeId: string | null;
  requiredLevel: number | null;
  requiredLessonId: string | null;
  requiredLoreChapterId: string | null;
}

export function listPrerequisites(challengeId: string, signal?: AbortSignal): Promise<AdminPrerequisite[]> {
  return api.get<AdminPrerequisite[]>(
    `/admin/challenges/${encodeURIComponent(challengeId)}/prerequisites`,
    { signal }
  );
}

export function addPrerequisite(
  challengeId: string,
  body: Partial<Omit<AdminPrerequisite, 'id' | 'challengeId'>>
): Promise<AdminPrerequisite> {
  return api.post<AdminPrerequisite>(
    `/admin/challenges/${encodeURIComponent(challengeId)}/prerequisites`,
    body
  );
}

export function removePrerequisite(prerequisiteId: string): Promise<void> {
  return api.delete<void>(`/admin/prerequisites/${encodeURIComponent(prerequisiteId)}`);
}

export interface AdminRole {
  key: string;
  label: string;
  isGlobal: boolean;
  users: number;
  permissions: string[];
}

export function listAdminRoles(signal?: AbortSignal): Promise<AdminRole[]> {
  return api.get<AdminRole[]>('/admin/roles', { signal });
}
