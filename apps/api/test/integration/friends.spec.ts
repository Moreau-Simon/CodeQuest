import { PrismaClient } from '@prisma/client';
import { createTestApp, type TestApp } from '../helpers/app';
import { startTestInfrastructure, type TestInfrastructure } from '../helpers/db';
import { seedChallenge, seedPlayer, seedScore, seedTheme } from '../helpers/leaderboard';
import { createTestPlayer, type TestPlayer } from '../helpers/teams';

/** Audit 2026-11-29 (spéc. §4.3) — liste d'amis et filtre « amis » des classements. */
describe('amis et classement filtré', () => {
  let infra: TestInfrastructure;
  let api: TestApp;
  let prisma: PrismaClient;
  let viewer: TestPlayer;

  beforeAll(async () => {
    infra = await startTestInfrastructure();
    api = await createTestApp(infra);
    prisma = new PrismaClient({ datasources: { db: { url: infra.databaseUrl } } });
    await prisma.$connect();

    viewer = await createTestPlayer(api, prisma, 'friend-viewer');
    const theme = await seedTheme(prisma, 'theme-friends');
    const challenge = await seedChallenge(prisma, theme.id, 'Défi amis');
    const friend = await seedPlayer(prisma, 'friend-ada');
    const stranger = await seedPlayer(prisma, 'friend-stranger');
    const at = new Date('2026-11-20T10:00:00.000Z');
    await seedScore(prisma, { playerId: stranger.id, challenge, score: 500, achievedAt: at });
    await seedScore(prisma, { playerId: friend.id, challenge, score: 300, achievedAt: at });
    await seedScore(prisma, { playerId: viewer.id, challenge, score: 200, achievedAt: at });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await api?.close();
    await infra?.stop();
  });

  it('ajoute, liste et retire un ami par pseudo', async () => {
    const added = await viewer.agent.post('/api/v1/me/friends').send({ pseudonym: 'friend-ada' });
    expect(added.status).toBe(201);
    expect(added.body.pseudonym).toBe('friend-ada');

    const self = await viewer.agent.post('/api/v1/me/friends').send({ pseudonym: 'friend-viewer' });
    expect(self.status).toBe(400);

    const list = await viewer.agent.get('/api/v1/me/friends');
    expect(list.body.map((entry: { pseudonym: string }) => entry.pseudonym)).toEqual(['friend-ada']);
  });

  it('classe uniquement l’appelant et ses amis avec filter=friends', async () => {
    const response = await viewer.agent.get('/api/v1/leaderboards/players?filter=friends');
    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { displayName: string }) => item.displayName)).toEqual([
      'friend-ada',
      'friend-viewer'
    ]);
    expect(response.body.self).toEqual(expect.objectContaining({ rank: 2 }));
  });

  it('exige une session pour le filtre amis', async () => {
    const response = await api.anonymous.get('/api/v1/leaderboards/players?filter=friends');
    expect(response.status).toBe(401);
  });
});
