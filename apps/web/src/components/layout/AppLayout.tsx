import { useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { t } from '../../i18n';
import { logout } from '../../services/auth';
import { selectIsAuthenticated, selectPseudonym, useSessionStore } from '../../stores/session';
import { Button } from '../ui';
import { OfflineBanner } from './OfflineBanner';

const PRIMARY_NAV = [
  { to: '/challenges', key: 'nav.challenges', icon: '⌘' },
  { to: '/lessons', key: 'nav.lessons', icon: '◈' },
  { to: '/leaderboards', key: 'nav.leaderboards', icon: '▲' },
  { to: '/events', key: 'nav.events', icon: '⚡' },
  { to: '/bosses', key: 'nav.bosses', icon: '☠' }
] as const;

const SECONDARY_NAV = [
  { to: '/teams', key: 'nav.teams' },
  { to: '/lore', key: 'nav.lore' },
  { to: '/chat', key: 'nav.chat' },
  { to: '/shop', key: 'nav.shop' },
  { to: '/wallet', key: 'nav.wallet' }
] as const;

/**
 * Coquille de l'application : lien d'évitement, navigation principale
 * avec `aria-current`, zone de contenu ciblable et pied de page.
 */
export function AppLayout(): JSX.Element {
  const authenticated = useSessionStore(selectIsAuthenticated);
  const pseudonym = useSessionStore(selectPseudonym);
  const reducedMotion = useSessionStore((state) => state.user?.preferences?.reducedMotion === true);
  const clearSession = useSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const secondaryActive = SECONDARY_NAV.some((item) => location.pathname.startsWith(item.to));

  function onLogout(): void {
    clearSession();
    queryClient.removeQueries({ queryKey: ['session', 'me'] });
    navigate('/');
    void logout().catch(() => undefined);
  }

  return (
    <div
      className="flex min-h-screen flex-col bg-surface/0"
      data-motion={reducedMotion ? 'reduced' : undefined}
    >
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-elevated focus:px-4 focus:py-2"
      >
        {t('common.skipToContent')}
      </a>

      <OfflineBanner />

      <header className="sticky top-0 z-30 border-b border-elevated/80 bg-surface/75 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <div className="flex items-center justify-between gap-4 py-3">
            <Link to="/" className="group flex items-center gap-3 no-underline">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-lg text-primary shadow-[0_0_24px_rgb(56_189_248_/_0.2)]">
                ⟡
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-bold tracking-wide text-ink">{t('app.name')}</span>
                <span className="mt-1 text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
                  ORACLE NETWORK
                </span>
              </span>
            </Link>

            <div className="flex items-center gap-2 md:gap-3">
              {authenticated ? (
                <>
                  <NavLink
                    to="/settings/profile"
                    className="hidden rounded-lg px-2 py-1 text-sm text-muted no-underline hover:text-ink sm:inline-flex"
                  >
                    <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                      {(pseudonym ?? '?').slice(0, 1).toUpperCase()}
                    </span>
                    {pseudonym ?? ''}
                  </NavLink>
                  <Button variant="ghost" size="sm" onClick={onLogout}>
                    {t('nav.logout')}
                  </Button>
                </>
              ) : (
                <NavLink
                  to="/login"
                  className="inline-flex min-h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-surface no-underline transition hover:brightness-110"
                >
                  {t('nav.login')}
                </NavLink>
              )}
            </div>
          </div>

          <nav aria-label={t('nav.main')} className="cq-main-nav flex items-center gap-2 overflow-x-auto pb-3">
            {PRIMARY_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-medium no-underline transition ${
                    isActive
                      ? 'bg-primary/15 text-primary ring-1 ring-primary/30'
                      : 'text-muted hover:bg-elevated/70 hover:text-ink'
                  }`
                }
              >
                <span aria-hidden="true" className="text-xs opacity-80">
                  {item.icon}
                </span>
                {t(item.key)}
              </NavLink>
            ))}

            <div className="mx-1 hidden h-5 w-px bg-elevated md:block" aria-hidden="true" />

            {SECONDARY_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `inline-flex min-h-10 items-center whitespace-nowrap rounded-xl px-3 text-sm no-underline transition ${
                    isActive
                      ? 'bg-elevated text-ink ring-1 ring-line'
                      : 'text-muted hover:bg-elevated/70 hover:text-ink'
                  }`
                }
              >
                {t(item.key)}
              </NavLink>
            ))}
            {secondaryActive && <span className="sr-only">Section secondaire active</span>}
          </nav>
        </div>
      </header>

      <main id="contenu" className="flex-1" tabIndex={-1}>
        <Outlet />
      </main>

      <footer className="border-t border-elevated/70 py-8 text-center text-sm text-muted">
        <p className="font-medium text-ink/80">{t('app.name')}</p>
        <p className="mt-1">{t('app.footer')}</p>
      </footer>
    </div>
  );
}
