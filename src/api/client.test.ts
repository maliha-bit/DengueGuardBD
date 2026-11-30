import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, http } from './client';
import { getAccessToken, onUnauthorized, setTokens } from './tokenStore';

function okJsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('VITE_USE_MOCK', 'false');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('client.ts real-mode fetch behavior', () => {
  it('attaches the Authorization header when a token is present', async () => {
    setTokens({ accessToken: 'tok123', refreshToken: 'r' });
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse({}));
    await http('/whatever');
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok123' });
  });

  it('clears tokens and notifies unauthorized handlers on a 401', async () => {
    setTokens({ accessToken: 'tok123', refreshToken: 'r' });
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 401 }));
    const handler = vi.fn();
    onUnauthorized(handler);
    await expect(http('/whatever')).rejects.toBeInstanceOf(ApiError);
    expect(getAccessToken()).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
