import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Skeleton } from '../../components/ui';
import { t } from '../../i18n';
import { ApiError } from '../../services/api-client';
import { getBosses, getMyHealth, submitBossPhase, type Boss } from '../../services/bosses';
import { useSessionStore } from '../../stores/session';
import { formatCountdown } from '../events/countdown';
import { HealthBar } from './HealthBar';

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function BossVisual({ name, defeated, ko, animated }: { name: string; defeated: boolean; ko: boolean; animated: boolean }): JSX.Element {
  const slug = slugify(name) || 'boss';
  const staticSrc = `/boss-visuals/${slug}-idle.png`;
  const animatedSrc = `/boss-visuals/${slug}-idle.gif`;
  const [src, setSrc] = useState(animated ? animatedSrc : staticSrc);
  const stateLabel = defeated ? t('boss.defeated') : ko ? 'KO' : 'READY';

  return (
    <div className={`relative overflow-hidden rounded-2xl border p-3 ${defeated ? 'border-success/25 bg-success/5' : ko ? 'border-danger/25 bg-danger/5' : 'border-primary/20 bg-primary/5'}`}>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgb(56_189_248_/_0.18),transparent_60%)]" aria-hidden="true" />
      <div className="relative flex aspect-square items-center justify-center rounded-xl bg-surface/60">
        <img
          src={src}
          alt={t('boss.visualAlt' as never, { name })}
          loading="lazy"
          decoding="async"
          onError={() => {
            if (src.endsWith('-idle.gif')) setSrc(staticSrc);
            else if (src.endsWith('-idle.png')) setSrc(`/boss-visuals/${slug}.png`);
            else setSrc('/boss-visuals/default.svg');
          }}
          className={`h-full w-full object-contain p-4 ${defeated ? 'grayscale-[0.2]' : ''} ${!animated ? 'motion-safe:animate-none' : ''}`}
        />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        <span className="rounded-full border border-elevated bg-surface/70 px-2 py-1 font-semibold tracking-wide text-muted">
          ORACLE TARGET
        </span>
        <span className={`rounded-full px-2 py-1 font-bold ${defeated ? 'bg-success/15 text-success' : ko ? 'bg-danger/15 text-danger' : 'bg-primary/15 text-primary'}`}>
          {stateLabel}
        </span>
      </div>
      {!animated ? <p className="mt-2 text-[11px] text-muted">Animation réduite : visuel statique.</p> : null}
    </div>
  );
}

/** Distingue une session expirée d'une panne de chargement. */
export function bossLoadError(error: unknown): { message: string; login: boolean } {
  if (error instanceof ApiError && error.status === 401) {
    return { message: t('common.loginRequired'), login: true };
  }
  return { message: t('boss.error.load'), login: false };
}

function submissionError(error: unknown): string {
  if (!(error instanceof ApiError)) return t('boss.error.default');
  switch (error.code) {
    case 'BOSS_KO':
      return t('boss.error.KO');
    case 'PHASE_NOT_REACHED':
      return t('boss.error.PHASE_NOT_REACHED');
    case 'BOSS_ALREADY_DEFEATED':
      return t('boss.error.ALREADY_DEFEATED');
    default:
      return t('boss.error.default');
  }
}

interface BossCardProps {
  boss: Boss;
  ko: boolean;
  animated: boolean;
}

function BossCard({ boss, ko, animated }: BossCardProps): JSX.Element {
  const queryClient = useQueryClient();
  const preferredLanguage = useSessionStore((state) => state.user?.preferredLanguage ?? 'python');
  const [language, setLanguage] = useState<'python' | 'javascript'>(preferredLanguage);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = useMemo(() => boss.phases.find((phase) => !phase.completed), [boss.phases]);
  const hp = boss.hpRemaining ?? boss.maxHp;
  const danger = hp / Math.max(1, boss.maxHp) <= 0.35;

  const submit = useMutation({
    mutationFn: () => {
      if (!current) throw new Error('Aucune phase à affronter');
      return submitBossPhase(boss.id, current.id, { language, code });
    },
    onSuccess: () => {
      setError(null);
      setNotice(t('boss.submitted'));
      setCode('');
      void queryClient.invalidateQueries({ queryKey: ['bosses'] });
      void queryClient.invalidateQueries({ queryKey: ['me', 'health'] });
    },
    onError: (cause: unknown) => {
      setNotice(null);
      setError(submissionError(cause));
    }
  });

  return (
    <li className={`cq-card overflow-hidden p-0 ${boss.defeated ? 'ring-1 ring-success/20' : danger ? 'ring-1 ring-danger/20' : ''}`}>
      <div className="grid gap-0 md:grid-cols-[280px_1fr]">
        <div className="border-b border-elevated/70 p-5 md:border-b-0 md:border-r">
          <BossVisual name={boss.name} defeated={boss.defeated} ko={ko} animated={animated} />
        </div>

        <div className="p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">{t('boss.chapter')} // {boss.chapter}</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">{boss.name}</h2>
            </div>
            <div className="flex items-center gap-2">
              {boss.defeated ? (
                <span className="rounded-full border border-success/30 bg-success/10 px-3 py-1 text-sm font-semibold text-success">✓ {t('boss.defeated')}</span>
              ) : (
                <span className="rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">⚔ {t('boss.current')}</span>
              )}
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-elevated/70 bg-elevated/20 p-4">
            <HealthBar label={t('boss.hp')} hp={hp} maxHp={boss.maxHp} animated={animated} />
          </div>

          <div className="mt-5">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">{t('boss.phases')}</h3>
            <ol className="mt-3 grid gap-2 sm:grid-cols-2">
              {boss.phases.map((phase) => {
                const active = phase.id === current?.id && !boss.defeated;
                return (
                  <li
                    key={phase.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm ${
                      phase.completed
                        ? 'border-success/20 bg-success/5 text-success'
                        : active
                          ? 'border-primary/30 bg-primary/10 text-primary'
                          : 'border-elevated bg-surface/40 text-muted'
                    }`}
                  >
                    <span className="font-medium">{t('boss.phase', { order: phase.order })}</span>
                    <span className="text-xs font-semibold">
                      {phase.completed ? `✓ ${t('boss.completed')}` : active ? t('boss.current') : t('boss.locked')}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          {current && !boss.defeated ? (
            <form
              className="mt-6 flex flex-col gap-3 rounded-xl border border-elevated/70 bg-surface/40 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                submit.mutate();
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-ink">{t('boss.submit')}</h3>
                <p className="text-xs text-muted">{t('boss.phase', { order: current.order })}</p>
              </div>
              <label htmlFor={`boss-language-${boss.id}`} className="text-sm font-medium text-muted">
                {t('boss.language')}
              </label>
              <select
                id={`boss-language-${boss.id}`}
                value={language}
                onChange={(event) => setLanguage(event.target.value as 'python' | 'javascript')}
                className="min-h-11 rounded-xl border border-elevated bg-surface px-3 py-2"
              >
                <option value="python">{t('settings.languagePython')}</option>
                <option value="javascript">{t('settings.languageJavascript')}</option>
              </select>
              <label htmlFor={`boss-code-${boss.id}`} className="text-sm font-medium text-muted">
                {t('boss.code')}
              </label>
              <textarea
                id={`boss-code-${boss.id}`}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                rows={7}
                className="rounded-xl border border-elevated bg-[#0b1222] p-3 font-mono text-sm text-ink"
                placeholder={language === 'python' ? 'def solve(...):\n    ...' : 'function solve(...) {\n  ...\n}'}
              />
              {error ? (
                <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
                  {error}
                </p>
              ) : null}
              {notice ? (
                <p role="status" className="rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm text-primary">
                  {notice}
                </p>
              ) : null}
              <div className="flex items-center gap-3">
                <Button type="submit" disabled={ko || code.trim().length === 0} loading={submit.isPending}>
                  {t('boss.submit')}
                </Button>
                {ko ? <span className="text-sm text-danger">{t('boss.error.KO')}</span> : null}
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** US10 (T184) : liste des boss, barre de PV serveur et compte à rebours de KO. */
export function BossPage(): JSX.Element {
  const health = useQuery({
    queryKey: ['me', 'health'],
    queryFn: ({ signal }) => getMyHealth(signal)
  });
  const bosses = useQuery({ queryKey: ['bosses'], queryFn: ({ signal }) => getBosses(signal) });
  const animated = !useSessionStore((state) => state.user?.preferences?.reducedMotion === true);

  const serverNow = health.data ? new Date(health.data.serverNow).getTime() : Date.now();
  const offset = health.data ? serverNow - Date.now() : 0;
  const koUntil = health.data?.koUntil ? new Date(health.data.koUntil).getTime() : null;
  const ko = koUntil !== null && koUntil > serverNow;
  const loadFailure = bosses.error ? bossLoadError(bosses.error) : health.error ? bossLoadError(health.error) : null;

  return (
    <section className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 md:px-6 md:py-14">
      <header className="cq-hero">
        <p className="cq-kicker"><span aria-hidden="true">☠</span> BOSS RAID</p>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink md:text-5xl">{t('boss.title')}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t('boss.subtitle')}</p>
      </header>

      {loadFailure && (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          {loadFailure.message}
          {loadFailure.login && (
            <>
              {' '}
              <Link to="/login" className="font-semibold underline">
                {t('common.login')}
              </Link>
            </>
          )}
        </p>
      )}

      {health.isPending ? <Skeleton label={t('common.loading')} className="h-28 w-full" /> : null}
      {health.data ? (
        <div className={`cq-card flex flex-col gap-3 p-5 ${ko ? 'ring-1 ring-danger/30' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">RUNNER STATUS</p>
              <h2 className="mt-1 text-lg font-semibold text-ink">{t('health.title')}</h2>
            </div>
            {ko ? <span className="rounded-full bg-danger/15 px-3 py-1 text-sm font-semibold text-danger">KO</span> : <span className="rounded-full bg-success/15 px-3 py-1 text-sm font-semibold text-success">ONLINE</span>}
          </div>
          <HealthBar label={t('health.title')} hp={health.data.hp} maxHp={health.data.maxHp} animated={animated} />
          {ko && health.data.koUntil ? (
            <p role="status" className="rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-sm text-danger">
              {t('health.ko', { countdown: formatCountdown(health.data.koUntil, offset) })}
            </p>
          ) : health.data.nextRegenAt ? (
            <p className="text-sm text-muted">
              {t('health.regen', { countdown: formatCountdown(health.data.nextRegenAt, offset) })}
            </p>
          ) : null}
        </div>
      ) : null}

      {bosses.isPending ? <Skeleton label={t('common.loading')} className="h-40 w-full" /> : null}
      {bosses.data?.length === 0 ? (
        <div className="cq-card p-10 text-center">
          <p className="text-4xl" aria-hidden="true">☠</p>
          <p className="mt-3 text-muted">{t('boss.empty')}</p>
        </div>
      ) : null}
      {bosses.data && bosses.data.length > 0 ? (
        <ul className="flex flex-col gap-6">
          {bosses.data.map((boss) => (
            <BossCard key={boss.id} boss={boss} ko={ko} animated={animated} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
