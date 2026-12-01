import { Writable } from 'node:stream';
import { createLogger } from './logger';

function captureLogs() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    }
  });
  return { stream, entries: () => lines.map((line) => JSON.parse(line)) };
}

describe('logger', () => {
  it('masque les champs sensibles (FR-113)', () => {
    const { stream, entries } = captureLogs();
    const log = createLogger(stream, 'info');

    log.info(
      {
        password: 'super-secret',
        email: 'joueur@example.com',
        user: { token: 'abc', email: 'autre@example.com' },
        req: { headers: { authorization: 'Bearer xyz', cookie: 'access_token=xyz' } }
      },
      'connexion'
    );

    const [entry] = entries();
    expect(entry.password).toBe('[REDACTED]');
    expect(entry.email).toBe('[REDACTED]');
    expect(entry.user.token).toBe('[REDACTED]');
    expect(entry.user.email).toBe('[REDACTED]');
    expect(entry.req.headers.authorization).toBe('[REDACTED]');
    expect(entry.req.headers.cookie).toBe('[REDACTED]');
    expect(entry.msg).toBe('connexion');
  });

  it('masque les jetons posés par `set-cookie` dans les réponses journalisées (écart B-8)', () => {
    const { stream, entries } = captureLogs();
    const log = createLogger(stream, 'info');

    // Forme produite par pino-http : `res.headers` contient les en-têtes de réponse.
    log.info(
      {
        res: {
          statusCode: 200,
          headers: {
            'content-type': 'application/json',
            'set-cookie': ['access_token=eyJ.secret.jwt; HttpOnly', 'refresh_token=opaque; HttpOnly']
          }
        },
        accessToken: 'eyJ.autre.jwt',
        session: { refreshToken: 'opaque-2', accessToken: 'eyJ.encore' }
      },
      'request completed'
    );

    const [entry] = entries();
    expect(entry.res.headers['set-cookie']).toBe('[REDACTED]');
    expect(entry.res.headers['content-type']).toBe('application/json');
    expect(entry.accessToken).toBe('[REDACTED]');
    expect(entry.session.refreshToken).toBe('[REDACTED]');
    expect(entry.session.accessToken).toBe('[REDACTED]');
    expect(JSON.stringify(entry)).not.toMatch(/eyJ|opaque/);
  });

  it('conserve les champs non sensibles', () => {
    const { stream, entries } = captureLogs();
    const log = createLogger(stream, 'info');
    log.info({ submissionId: 'sub-1', verdict: 'passed' }, 'soumission');
    const [entry] = entries();
    expect(entry.submissionId).toBe('sub-1');
    expect(entry.verdict).toBe('passed');
  });
});
