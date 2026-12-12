/**
 * JWT token storage for the real backend (VITE_USE_MOCK=false). Mock mode never touches this.
 */
import type { User } from './types';

const ACCESS_KEY = 'dg.accessToken';
const REFRESH_KEY = 'dg.refreshToken';

const unauthorizedHandlers = new Set<() => void>();

/**
 * The real signed-in user, mirrored here from client.ts's `mapProfileToUser` every time the
 * backend confirms it (login, /users/me, profile updates). Mock-pinned handlers that run in
 * real mode (src/api/mock/staffHandlers.ts's `actorFor`) read this instead of the mock's own
 * fixed demo `currentUser`, so a real admin/staff/authority account is checked by its own role
 * and approval, not the mock citizen's.
 */
let realUser: User | null = null;

export function getRealUser(): User | null {
  return realUser;
}

export function setRealUser(user: User | null): void {
  realUser = user;
}

export function getAccessToken(): string | null {
  try {
    return localStorage.getItem(ACCESS_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function setTokens(tokens: { accessToken: string; refreshToken: string }): void {
  try {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  } catch {
    // storage unavailable
  }
}

export function clearTokens(): void {
  realUser = null;
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    // storage unavailable
  }
}

export function onUnauthorized(handler: () => void): () => void {
  unauthorizedHandlers.add(handler);
  return () => unauthorizedHandlers.delete(handler);
}

export function notifyUnauthorized(): void {
  for (const handler of unauthorizedHandlers) handler();
}
