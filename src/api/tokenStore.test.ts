import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  notifyUnauthorized,
  onUnauthorized,
  setTokens,
} from './tokenStore';

beforeEach(() => {
  localStorage.clear();
});

describe('tokenStore', () => {
  it('stores and returns tokens', () => {
    setTokens({ accessToken: 'a', refreshToken: 'r' });
    expect(getAccessToken()).toBe('a');
    expect(getRefreshToken()).toBe('r');
  });

  it('clears tokens', () => {
    setTokens({ accessToken: 'a', refreshToken: 'r' });
    clearTokens();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it('notifies subscribers once per unauthorized call, and stops after unsubscribe', () => {
    const handler = vi.fn();
    const unsubscribe = onUnauthorized(handler);
    notifyUnauthorized();
    unsubscribe();
    notifyUnauthorized();
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
