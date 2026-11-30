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

describe('users/me wiring', () => {
  const profileReadFixture = {
    userId: 'u1',
    name: { en: 'Rafi', bn: 'রাফি' },
    email: 'rafi@example.com',
    phone: '01700000000',
    role: 'citizen',
    divisionId: 'dhaka',
    districtId: 'dhaka-metro',
    alertDivisions: [],
    language: 'en',
  };

  it('getCurrentUser maps ProfileRead to User, defaulting notificationPrefs', async () => {
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse(profileReadFixture));
    const { api } = await import('./client');
    const user = await api.getCurrentUser();
    expect(user.notificationPrefs).toEqual({
      appointmentReminders: true,
      donorRequests: true,
      reportUpdates: true,
    });
    expect(user.email).toBe(profileReadFixture.email);
  });

  it('updateProfile sends nameEn/nameBn (both = input.name) and no email field, via PATCH', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse(profileReadFixture));
    const { api } = await import('./client');
    await api.updateProfile({
      name: 'Rafi',
      email: 'ignored@x.com',
      phone: '01700000000',
      divisionId: 'dhaka',
      districtId: 'dhaka-metro',
    });
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe('PATCH');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ nameEn: 'Rafi', nameBn: 'Rafi' });
    expect(body.email).toBeUndefined();
  });
});
