import { Link, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { RequireAuth } from './components/layout/RequireAuth';
import { t } from './i18n';
import { AdminContentPage } from './pages/admin/AdminContentPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AuditLogPage } from './pages/admin/AuditLogPage';
import { ChallengeEditorPage } from './pages/admin/ChallengeEditorPage';
import { UsersAdminPage } from './pages/admin/UsersAdminPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { ChallengePage } from './pages/challenges/ChallengePage';
import { CatalogPage } from './pages/challenges/CatalogPage';
import { DebugChallengePage } from './pages/challenges/DebugChallengePage';
import { QrChallengePage } from './pages/challenges/QrChallengePage';
import { StegoChallengePage } from './pages/challenges/StegoChallengePage';
import { BattleRoyalePage } from './pages/events/BattleRoyalePage';
import { EventDetailPage } from './pages/events/EventDetailPage';
import { EventLeaderboardPage } from './pages/events/EventLeaderboardPage';
import { EventsPage } from './pages/events/EventsPage';
import { SpectatorView } from './pages/events/SpectatorView';
import { BossPage } from './pages/bosses/BossPage';
import { LeaderboardPage } from './pages/leaderboards/LeaderboardPage';
import { ChatPage } from './pages/ChatPage';
import { LoreChapterPage } from './pages/lore/LoreChapterPage';
import { LorePage } from './pages/lore/LorePage';
import { LessonPage } from './pages/lessons/LessonPage';
import { LessonsPage } from './pages/lessons/LessonsPage';
import { ProfilePage } from './pages/settings/ProfilePage';
import { TeamPage } from './pages/teams/TeamPage';
import { JoinTeamPage } from './pages/teams/JoinTeamPage';
import { TeamSettingsPage } from './pages/teams/TeamSettingsPage';
import { SessionsPage } from './pages/settings/SessionsPage';
import { ShopPage } from './pages/shop/ShopPage';
import { WalletPage } from './pages/shop/WalletPage';

const FEATURE_CARDS = [
  {
    to: '/challenges',
    icon: '⌘',
    title: 'home.card.challenges.title',
    body: 'home.card.challenges.body',
    color: 'text-primary bg-primary/10 border-primary/20'
  },
  {
    to: '/bosses',
    icon: '☠',
    title: 'home.card.bosses.title',
    body: 'home.card.bosses.body',
    color: 'text-danger bg-danger/10 border-danger/20'
  },
  {
    to: '/events',
    icon: '⚡',
    title: 'home.card.community.title',
    body: 'home.card.community.body',
    color: 'text-warning bg-warning/10 border-warning/20'
  }
] as const;

function HomePage(): JSX.Element {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10 md:px-6 md:py-14">
      <section className="cq-hero" data-cq-animated>
        <div className="relative z-10 max-w-3xl">
          <p className="cq-kicker">
            <span aria-hidden="true">●</span> {t('home.kicker' as never)}
          </p>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-ink md:text-6xl">
            <span className="bg-gradient-to-r from-ink via-primary to-accent bg-clip-text text-transparent">
              {t('home.title' as never)}
            </span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted md:text-lg">
            {t('home.subtitle' as never)}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to="/challenges"
              className="inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-surface no-underline shadow-[0_0_30px_rgb(56_189_248_/_0.25)] transition hover:brightness-110"
            >
              {t('home.cta' as never)} <span aria-hidden="true" className="ml-2">→</span>
            </Link>
            <Link
              to="/bosses"
              className="inline-flex min-h-12 items-center rounded-xl border border-elevated bg-elevated/40 px-6 font-semibold text-ink no-underline transition hover:border-primary/40 hover:bg-elevated/70"
            >
              {t('home.ctaSecondary' as never)}
            </Link>
          </div>

          <dl className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              { value: '5', label: 'home.stat.challenges', icon: '⌘' },
              { value: '∞', label: 'home.stat.bosses', icon: '☠' },
              { value: 'LIVE', label: 'home.stat.leaderboard', icon: '▲' }
            ].map((stat) => (
              <div key={stat.label} className="cq-muted-panel px-4 py-3">
                <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted">
                  <span aria-hidden="true" className="text-primary">{stat.icon}</span>
                  {t(stat.label as never)}
                </dt>
                <dd className="mt-1 text-2xl font-bold text-ink">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div aria-hidden="true" className="cq-float pointer-events-none absolute right-6 top-10 hidden text-[120px] leading-none opacity-20 md:block lg:right-16 lg:text-[160px]">
          <span className="bg-gradient-to-b from-primary to-accent bg-clip-text text-transparent">⟡</span>
        </div>
      </section>

      <section aria-labelledby="home-features">
        <h2 id="home-features" className="cq-section-title">{t('home.how.title' as never)}</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {FEATURE_CARDS.map((card) => (
            <Link
              key={card.to}
              to={card.to}
              className="cq-card cq-card-hover group block p-6 no-underline"
            >
              <span className={`inline-flex h-12 w-12 items-center justify-center rounded-xl border text-xl ${card.color}`}>
                <span aria-hidden="true">{card.icon}</span>
              </span>
              <h3 className="mt-4 text-lg font-semibold text-ink group-hover:text-primary">
                {t(card.title as never)}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(card.body as never)}</p>
              <span className="mt-4 inline-flex items-center text-sm font-medium text-primary">
                Explorer <span aria-hidden="true" className="ml-1 transition group-hover:translate-x-1">→</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="cq-card p-6 md:p-8" aria-labelledby="home-how">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="cq-kicker">PROTOCOL</p>
            <h2 id="home-how" className="mt-3 text-2xl font-bold text-ink">{t('nav.challenges')} → {t('nav.bosses')} → {t('nav.leaderboards')}</h2>
            <p className="mt-2 max-w-xl text-sm text-muted">{t('app.tagline')}</p>
          </div>
          <ol className="grid gap-3 md:max-w-xl">
            {(['home.how.1', 'home.how.2', 'home.how.3'] as const).map((key, index) => (
              <li key={key} className="flex items-start gap-3 rounded-xl border border-elevated/70 bg-elevated/30 px-4 py-3">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-bold text-primary">
                  0{index + 1}
                </span>
                <span className="text-sm text-ink/90">{t(key)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

function NotFoundPage(): JSX.Element {
  return (
    <section className="mx-auto max-w-3xl px-6 py-16">
      <div className="cq-card p-10 text-center">
        <p className="text-6xl font-black text-primary/30">404</p>
        <h1 className="mt-2 text-3xl font-semibold text-ink">{t('common.notFoundTitle')}</h1>
        <p className="mx-auto mt-3 max-w-md text-muted">{t('common.notFoundBody')}</p>
        <Link
          to="/"
          className="mt-8 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-semibold text-surface no-underline hover:brightness-110"
        >
          {t('common.notFoundCta' as never)}
        </Link>
      </div>
    </section>
  );
}

export function App(): JSX.Element {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="challenges" element={<CatalogPage />} />
        <Route path="challenges/:challengeId" element={<ChallengePage />} />
        <Route path="challenges/:challengeId/debug" element={<DebugChallengePage />} />
        <Route path="challenges/:challengeId/stego" element={<StegoChallengePage />} />
        <Route path="challenges/:challengeId/qr" element={<QrChallengePage />} />
        <Route path="lessons" element={<LessonsPage />} />
        <Route path="lessons/:lessonId" element={<LessonPage />} />
        <Route path="lore" element={<LorePage />} />
        <Route path="lore/:chapterId" element={<LoreChapterPage />} />
        <Route path="leaderboards" element={<LeaderboardPage />} />
        <Route path="teams" element={<TeamPage />} />
        <Route path="teams/join" element={<JoinTeamPage />} />
        <Route path="teams/:teamId" element={<TeamSettingsPage />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="events/:eventId" element={<EventDetailPage />} />
        <Route path="events/:eventId/results" element={<EventLeaderboardPage />} />

        <Route element={<RequireAuth />}>
          <Route path="events/:eventId/arena" element={<BattleRoyalePage />} />
          <Route path="events/:eventId/spectate" element={<SpectatorView />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="bosses" element={<BossPage />} />
          <Route path="shop" element={<ShopPage />} />
          <Route path="wallet" element={<WalletPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="settings/profile" element={<ProfilePage />} />
          <Route path="settings/sessions" element={<SessionsPage />} />
          <Route path="admin" element={<AdminDashboardPage />} />
          <Route path="admin/challenges/new" element={<ChallengeEditorPage />} />
          <Route path="admin/content" element={<AdminContentPage />} />
          <Route path="admin/users" element={<UsersAdminPage />} />
          <Route path="admin/audit" element={<AuditLogPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
