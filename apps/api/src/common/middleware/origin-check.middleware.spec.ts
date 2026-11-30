import type { NextFunction, Request, Response } from 'express';
import { createOriginCheck } from './origin-check.middleware';

describe('createOriginCheck (CSRF)', () => {
  const check = createOriginCheck(['http://localhost:5173', 'https://codequest.example/app']);

  function run(method: string, headers: Record<string, string>) {
    const next = jest.fn() as unknown as NextFunction;
    const json = jest.fn();
    const response = { status: jest.fn().mockReturnValue({ json }) } as unknown as Response;
    check({ method, headers } as unknown as Request, response, next);
    return { next, response, json };
  }

  it('laisse passer les lectures et les origines autorisées', () => {
    expect(run('GET', { origin: 'https://evil.example' }).next).toHaveBeenCalled();
    expect(run('POST', { origin: 'http://localhost:5173' }).next).toHaveBeenCalled();
    expect(run('DELETE', { referer: 'https://codequest.example/settings' }).next).toHaveBeenCalled();
    expect(run('POST', {}).next).toHaveBeenCalled();
    expect(
      run('POST', { origin: 'http://localhost:8080', host: 'localhost:8080' }).next
    ).toHaveBeenCalled();
  });

  it('refuse une écriture depuis une autre origine', () => {
    const { next, response, json } = run('POST', { origin: 'https://evil.example' });
    expect(next).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CSRF_ORIGIN_REJECTED' }));
    expect(run('PATCH', { referer: 'not a url' }).next).not.toHaveBeenCalled();
  });
});
