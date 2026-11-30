import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeaderboardPage } from './LeaderboardPage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

const board = {
  scope: 'global',
  scopeId: '00000000-0000-0000-0000-000000000000',
  period: 'all',
  subjectType: 'player',
  items: [
    {
      rank: 1,
      subjectId: 'p1',
      displayName: 'alice',
      score: 350,
      achievedAt: '2026-11-16T10:00:00.000Z'
    },
    {
      rank: 2,
      subjectId: 'p2',
      displayName: 'bob',
      score: 300,
      achievedAt: '2026-11-16T09:00:00.000Z'
    }
  ],
  nextCursor: null,
  self: {
    rank: 2,
    subjectId: 'p2',
    displayName: 'bob',
    score: 300,
    achievedAt: '2026-11-16T09:00:00.000Z'
  }
};

function renderPage(): void {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <LeaderboardPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('classements (T100)', () => {
  it('affiche le classement des joueurs et la position personnelle', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(board)));

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Classements' })).toBeInTheDocument();
    expect(await screen.findByText('alice')).toBeInTheDocument();
    expect(screen.getByText('bob')).toBeInTheDocument();
    expect(screen.getByText(/Votre position/)).toBeInTheDocument();
    expect(screen.getByText(/Rang 2/)).toBeInTheDocument();

    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('alice');
    expect(rows[2]).toHaveTextContent('bob');
  });

  it('bascule vers le classement des équipes', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith('/api/v1/leaderboards/teams')) {
        return Promise.resolve(
          jsonResponse({
            ...board,
            subjectType: 'team',
            items: [
              {
                rank: 1,
                subjectId: 'team-1',
                displayName: 'Équipe alpha',
                score: 900,
                achievedAt: '2026-11-16T08:00:00.000Z'
              }
            ],
            self: null
          })
        );
      }
      return Promise.resolve(jsonResponse(board));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();
    await screen.findByText('alice');

    fireEvent.click(screen.getByRole('tab', { name: 'Équipes' }));

    expect(await screen.findByText('Équipe alpha')).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/leaderboards/teams'),
        expect.anything()
      )
    );
  });
});

describe('filtre « amis » (audit 2026-11-29)', () => {
  it('filtre le classement sur les amis et permet d’en ajouter', async () => {
    const { useSessionStore } = await import('../../stores/session');
    useSessionStore.setState({
      status: 'authenticated',
      user: {
        id: 'p2',
        pseudonym: 'bob',
        email: 'bob@example.com',
        emailVerified: true,
        level: 1,
        xp: 0,
        avatarUrl: null,
        preferredLanguage: 'python',
        preferences: {},
        badges: []
      }
    });
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/v1/me/friends' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({ userId: 'p1', pseudonym: 'alice', since: '2026-11-30T10:00:00.000Z' }, 201)
        );
      }
      if (url === '/api/v1/me/friends') return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse(board));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Mes amis uniquement' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('filter=friends'))).toBe(true)
    );

    fireEvent.change(await screen.findByLabelText('Pseudo à ajouter'), { target: { value: 'alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => url === '/api/v1/me/friends' && init?.method === 'POST'
        )
      ).toBe(true)
    );
    useSessionStore.setState({ status: 'unauthenticated', user: null });
  });
});
