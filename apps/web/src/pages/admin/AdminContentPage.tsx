import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Skeleton } from '../../components/ui';
import { t } from '../../i18n';
import { ApiError } from '../../services/api-client';
import {
  addPrerequisite,
  createAdminContent,
  deleteAdminContent,
  getAdminLesson,
  listAdminChallenges,
  listAdminContent,
  listAdminRoles,
  listPrerequisites,
  removePrerequisite,
  updateAdminContent,
  type AdminContentKind,
  type AdminRecord
} from '../../services/admin';

type Tab = AdminContentKind | 'prerequisites' | 'roles';

const TABS: Tab[] = ['themes', 'lessons', 'lore', 'bosses', 'shop', 'prerequisites', 'roles'];

/** Champs modifiables par type (le reste — id, dates, compteurs — est en lecture seule). */
const EDITABLE: Record<AdminContentKind, string[]> = {
  themes: ['name', 'loreRegionChapterId', 'sortOrder'],
  lessons: ['themeId', 'title', 'contentMd', 'order', 'quiz', 'estimatedMinutes', 'status'],
  lore: ['title', 'contentMd', 'requiredLevel', 'order', 'audioKey'],
  bosses: ['name', 'loreChapterId', 'maxHp', 'rewards', 'phases'],
  shop: ['name', 'priceBits', 'isActive', 'metadata', 'availableFrom', 'availableUntil']
};

const TEMPLATES: Record<AdminContentKind, Record<string, unknown>> = {
  themes: { slug: 'nouvelle-thematique', name: 'Nouvelle thématique', sortOrder: 0 },
  lessons: {
    themeId: '',
    slug: 'nouveau-cours',
    title: 'Nouveau cours',
    contentMd: '# Titre\n\nContenu du cours.',
    order: 0,
    estimatedMinutes: 15,
    status: 'draft',
    quiz: {
      passScore: 70,
      questions: [{ id: 'q1', prompt: 'Question ?', choices: ['A', 'B'], answerIndex: 0 }]
    }
  },
  lore: {
    slug: 'nouveau-chapitre',
    title: 'Nouveau chapitre',
    contentMd: 'Récit du chapitre.',
    requiredLevel: 1,
    order: 0
  },
  bosses: {
    slug: 'nouveau-gardien',
    name: 'Nouveau Gardien',
    loreChapterId: '',
    maxHp: 1000,
    phases: [
      { challengeId: '', hpShare: 50, damageRule: { per_100_score: 5, failureCost: 15 } },
      { challengeId: '', hpShare: 50, damageRule: { per_100_score: 5, failureCost: 15 } }
    ]
  },
  shop: { sku: 'nouvel-objet', name: 'Nouvel objet', kind: 'avatar', priceBits: 100, metadata: {} }
};

function labelOf(record: AdminRecord): string {
  return String(record.title ?? record.name ?? record.slug ?? record.sku ?? record.id);
}

function editableView(kind: AdminContentKind, record: AdminRecord): Record<string, unknown> {
  const view: Record<string, unknown> = {};
  for (const field of EDITABLE[kind]) {
    let value = record[field];
    if (kind === 'bosses' && field === 'phases' && Array.isArray(value)) {
      value = value.map((phase) => {
        const entry = phase as Record<string, unknown>;
        return {
          challengeId: entry.challengeId,
          hpShare: Number(entry.hpShare),
          damageRule: entry.damageRule
        };
      });
    }
    if (value !== undefined) view[field] = value;
  }
  return view;
}

function errorText(cause: unknown): string {
  return cause instanceof ApiError ? cause.message : t('common.error');
}

/** Liste + éditeur JSON d'un type de contenu. */
function ContentEditor({ kind }: { kind: AdminContentKind }): JSX.Element {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['admin-content', kind],
    queryFn: ({ signal }) => listAdminContent(kind, signal)
  });
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSelected(null);
    setDraft('');
    setMessage(null);
  }, [kind]);

  async function open(record: AdminRecord): Promise<void> {
    setMessage(null);
    setSelected(record.id);
    // Les cours de la liste n'incluent pas leur contenu complet.
    const full = kind === 'lessons' ? await getAdminLesson(record.id) : record;
    setDraft(JSON.stringify(editableView(kind, full), null, 2));
  }

  const refresh = (): Promise<void> =>
    queryClient.invalidateQueries({ queryKey: ['admin-content', kind] });

  const save = useMutation({
    mutationFn: async () => {
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(draft) as Record<string, unknown>;
      } catch {
        throw new Error(t('admin.content.invalidJson'));
      }
      return selected === 'new'
        ? createAdminContent(kind, body)
        : updateAdminContent(kind, String(selected), body);
    },
    onSuccess: async (record) => {
      setMessage({ tone: 'ok', text: t('admin.content.saved') });
      setSelected(record.id);
      await refresh();
    },
    onError: (cause) =>
      setMessage({
        tone: 'error',
        text: cause instanceof ApiError ? cause.message : cause instanceof Error ? cause.message : t('common.error')
      })
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteAdminContent(kind, id),
    onSuccess: async () => {
      setMessage({ tone: 'ok', text: t('admin.content.removed') });
      setSelected(null);
      setDraft('');
      await refresh();
    },
    onError: (cause) => setMessage({ tone: 'error', text: errorText(cause) })
  });

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div>
        <button
          type="button"
          className="mb-3 min-h-11 rounded-lg bg-primary px-4 py-2 font-medium text-surface"
          onClick={() => {
            setSelected('new');
            setMessage(null);
            setDraft(JSON.stringify(TEMPLATES[kind], null, 2));
          }}
        >
          {t('admin.content.new')}
        </button>
        {list.isLoading && <Skeleton label={t('common.loading')} className="h-32 w-full" />}
        {list.isError && (
          <p role="alert" className="text-sm text-danger">
            {errorText(list.error)}
          </p>
        )}
        <ul className="flex flex-col gap-1">
          {(list.data ?? []).map((record) => (
            <li key={record.id}>
              <button
                type="button"
                aria-current={selected === record.id}
                className={`min-h-11 w-full rounded-lg px-3 py-2 text-left ${
                  selected === record.id ? 'bg-elevated font-semibold' : 'hover:bg-elevated/60'
                }`}
                onClick={() => void open(record)}
              >
                {labelOf(record)}
                {record.status || record.isActive === false ? (
                  <span className="ml-2 text-xs text-muted">
                    {String(record.status ?? t('admin.content.inactive'))}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div>
        {selected ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            <label className="flex flex-col gap-2 text-sm font-medium">
              {selected === 'new' ? t('admin.content.creating') : t('admin.content.editing')}
              <textarea
                className="min-h-80 rounded-lg border border-elevated bg-surface p-3 font-mono text-sm"
                value={draft}
                spellCheck={false}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="submit"
                className="min-h-11 rounded-lg bg-primary px-4 py-2 font-medium text-surface"
                disabled={save.isPending}
              >
                {t('admin.content.save')}
              </button>
              {selected !== 'new' && (
                <button
                  type="button"
                  className="min-h-11 rounded-lg border border-danger px-4 py-2 font-medium text-danger"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(String(selected))}
                >
                  {kind === 'lessons' || kind === 'shop'
                    ? t('admin.content.archive')
                    : t('admin.content.delete')}
                </button>
              )}
            </div>
          </form>
        ) : (
          <p className="text-muted">{t('admin.content.pick')}</p>
        )}
        {message && (
          <p
            role={message.tone === 'error' ? 'alert' : 'status'}
            className={`mt-3 text-sm ${message.tone === 'error' ? 'text-danger' : 'text-success'}`}
          >
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}

type PrerequisiteKind = 'requiredChallengeId' | 'requiredLevel' | 'requiredLessonId' | 'requiredLoreChapterId';

function PrerequisitesEditor(): JSX.Element {
  const queryClient = useQueryClient();
  const challenges = useQuery({
    queryKey: ['admin-challenges'],
    queryFn: ({ signal }) => listAdminChallenges(signal)
  });
  const [challengeId, setChallengeId] = useState('');
  const [condition, setCondition] = useState<PrerequisiteKind>('requiredChallengeId');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const prerequisites = useQuery({
    queryKey: ['admin-prerequisites', challengeId],
    queryFn: ({ signal }) => listPrerequisites(challengeId, signal),
    enabled: challengeId.length > 0
  });
  const refresh = (): Promise<void> =>
    queryClient.invalidateQueries({ queryKey: ['admin-prerequisites', challengeId] });
  const add = useMutation({
    mutationFn: () =>
      addPrerequisite(challengeId, {
        [condition]: condition === 'requiredLevel' ? Number(value) : value.trim()
      }),
    onSuccess: async () => {
      setValue('');
      setError(null);
      await refresh();
    },
    onError: (cause) => setError(errorText(cause))
  });
  const remove = useMutation({ mutationFn: removePrerequisite, onSuccess: refresh });
  const titles = new Map((challenges.data ?? []).map((entry) => [entry.id, entry.title]));

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t('admin.content.challenge')}
        <select
          className="min-h-11 rounded-lg border border-elevated bg-surface px-3"
          value={challengeId}
          onChange={(event) => setChallengeId(event.target.value)}
        >
          <option value="">—</option>
          {(challenges.data ?? []).map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.title} ({entry.status})
            </option>
          ))}
        </select>
      </label>

      {challengeId && (
        <>
          <ul className="flex flex-col gap-2">
            {(prerequisites.data ?? []).map((entry) => (
              <li key={entry.id} className="flex items-center justify-between rounded-lg border border-elevated px-3 py-2">
                <span className="text-sm">
                  {entry.requiredChallengeId
                    ? `${t('admin.content.prereq.requiredChallengeId')} : ${titles.get(entry.requiredChallengeId) ?? entry.requiredChallengeId}`
                    : entry.requiredLevel
                      ? `${t('admin.content.prereq.requiredLevel')} : ${entry.requiredLevel}`
                      : entry.requiredLessonId
                        ? `${t('admin.content.prereq.requiredLessonId')} : ${entry.requiredLessonId}`
                        : `${t('admin.content.prereq.requiredLoreChapterId')} : ${entry.requiredLoreChapterId}`}
                </span>
                <button
                  type="button"
                  className="min-h-11 px-3 text-sm text-danger"
                  onClick={() => remove.mutate(entry.id)}
                >
                  {t('admin.content.delete')}
                </button>
              </li>
            ))}
            {prerequisites.data?.length === 0 && (
              <li className="text-sm text-muted">{t('admin.content.prereq.none')}</li>
            )}
          </ul>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (value.trim()) add.mutate();
            }}
          >
            <label className="flex flex-col gap-1 text-sm">
              {t('admin.content.prereq.kind')}
              <select
                className="min-h-11 rounded-lg border border-elevated bg-surface px-3"
                value={condition}
                onChange={(event) => setCondition(event.target.value as PrerequisiteKind)}
              >
                {(['requiredChallengeId', 'requiredLevel', 'requiredLessonId', 'requiredLoreChapterId'] as const).map(
                  (option) => (
                    <option key={option} value={option}>
                      {t(`admin.content.prereq.${option}`)}
                    </option>
                  )
                )}
              </select>
            </label>
            {condition === 'requiredChallengeId' ? (
              <label className="flex flex-col gap-1 text-sm">
                {t('admin.content.prereq.value')}
                <select
                  className="min-h-11 rounded-lg border border-elevated bg-surface px-3"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                >
                  <option value="">—</option>
                  {(challenges.data ?? [])
                    .filter((entry) => entry.id !== challengeId)
                    .map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.title}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <label className="flex flex-col gap-1 text-sm">
                {t('admin.content.prereq.value')}
                <input
                  className="min-h-11 w-72 rounded-lg border border-elevated bg-surface px-3"
                  value={value}
                  inputMode={condition === 'requiredLevel' ? 'numeric' : 'text'}
                  onChange={(event) => setValue(event.target.value)}
                />
              </label>
            )}
            <button type="submit" className="min-h-11 rounded-lg bg-primary px-4 py-2 font-medium text-surface">
              {t('admin.content.prereq.add')}
            </button>
          </form>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function RolesTable(): JSX.Element {
  const roles = useQuery({ queryKey: ['admin-roles'], queryFn: ({ signal }) => listAdminRoles(signal) });
  if (roles.isLoading) return <Skeleton label={t('common.loading')} className="h-32 w-full" />;
  if (roles.isError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {errorText(roles.error)}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-elevated text-muted">
            <th scope="col" className="py-2 pr-4">{t('admin.content.roles.role')}</th>
            <th scope="col" className="py-2 pr-4">{t('admin.content.roles.users')}</th>
            <th scope="col" className="py-2">{t('admin.content.roles.permissions')}</th>
          </tr>
        </thead>
        <tbody>
          {(roles.data ?? []).map((role) => (
            <tr key={role.key} className="border-b border-elevated/60 align-top">
              <td className="py-2 pr-4 font-medium">{role.label}</td>
              <td className="py-2 pr-4 font-mono">{role.users}</td>
              <td className="py-2 font-mono text-xs">{role.permissions.join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-muted">
        <Link to="/admin/users">{t('admin.content.roles.assign')}</Link>
      </p>
    </div>
  );
}

/**
 * Administration des contenus (spéc. §4.12) : thématiques, cours, lore, boss,
 * boutique, prérequis et rôles. Chaque enregistrement est édité en JSON ; le
 * serveur valide strictement les champs et journalise chaque écriture.
 */
export function AdminContentPage(): JSX.Element {
  const [tab, setTab] = useState<Tab>('themes');

  return (
    <section className="mx-auto max-w-6xl px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('admin.content.title')}</h1>
          <p className="mt-1 text-muted">{t('admin.content.subtitle')}</p>
        </div>
        <Link to="/admin" className="text-sm font-semibold">
          {t('admin.content.back')}
        </Link>
      </div>
      <div role="tablist" aria-label={t('admin.content.title')} className="my-6 flex flex-wrap gap-2">
        {TABS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={`min-h-11 rounded-xl px-4 py-2 font-medium ${
              tab === value ? 'bg-primary text-surface' : 'border border-elevated'
            }`}
            onClick={() => setTab(value)}
          >
            {t(`admin.content.tab.${value}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'prerequisites' ? (
          <PrerequisitesEditor />
        ) : tab === 'roles' ? (
          <RolesTable />
        ) : (
          <ContentEditor kind={tab} />
        )}
      </div>
    </section>
  );
}
