import { beforeEach, expect, test, vi } from 'vitest';
import { acceptSession, api, freshToken, onSignedOut } from './api';

const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const session = (accessToken) => ({ accessToken, expiresIn: 900, user: { id: 'u' } });

beforeEach(() => {
  acceptSession(session('old'));
  onSignedOut(() => {});
});

function mockServer({ refresh }) {
  return vi.spyOn(window, 'fetch').mockImplementation(async (url, { headers }) => {
    if (url.endsWith('/auth/refresh')) return json(200, refresh);
    return headers.authorization === 'Bearer new'
      ? json(200, { url })
      : json(401, { error: { code: 'unauthorized', message: 'Expired' } });
  });
}

test('requests with an expired token share one refresh and are repeated', async () => {
  const fetch = mockServer({ refresh: session('new') });
  const results = await Promise.all([api.get('/a'), api.get('/b')]);
  expect(results).toEqual([{ url: '/api/v1/a' }, { url: '/api/v1/b' }]);
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
});

test('a finished session signs the person out', async () => {
  const signedOut = vi.fn();
  onSignedOut(signedOut);
  mockServer({ refresh: { user: null } });
  await expect(api.get('/a')).rejects.toMatchObject({ status: 401 });
  expect(signedOut).toHaveBeenCalledOnce();
});

test('a server that cannot be reached does not sign anybody out', async () => {
  const signedOut = vi.fn();
  onSignedOut(signedOut);
  vi.spyOn(window, 'fetch').mockRejectedValue(new TypeError('network'));
  await expect(api.get('/a')).rejects.toMatchObject({ code: 'offline' });
  expect(signedOut).not.toHaveBeenCalled();
});

test('the socket gets a new token shortly before the old one ends', async () => {
  mockServer({ refresh: session('new') });
  expect(await freshToken()).toBe('old');
  acceptSession({ ...session('old'), expiresIn: 10 });
  expect(await freshToken()).toBe('new');
});
