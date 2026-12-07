import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, USE_MOCK } from '@/api/client';
import { queryKeys } from '@/api/queries';
import type { LoginInput, RegisterInput, User } from '@/api/types';
import { clearTokens, getAccessToken, onUnauthorized } from '@/api/tokenStore';
import { SessionContext } from './session';

const STORAGE_KEY = 'dg.session';

function initialLoggedIn(): boolean {
  if (new URLSearchParams(window.location.search).get('as') === 'guest') return false;
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'guest';
  } catch {
    return true;
  }
}

function persist(loggedIn: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, loggedIn ? 'citizen' : 'guest');
  } catch {
    // storage unavailable
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [isLoggedIn, setLoggedIn] = useState(() =>
    USE_MOCK ? initialLoggedIn() : getAccessToken() !== null,
  );
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (USE_MOCK) return;
    return onUnauthorized(() => {
      setLoggedIn(false);
      setUser(null);
      // Every cached query (fever log, profile, …) belongs to the session that just ended.
      queryClient.clear();
    });
  }, [queryClient]);

  const signIn = useCallback(() => {
    // Real mode needs credentials; RequireLogin routes to /login instead of calling this.
    if (!USE_MOCK) return;
    setLoggedIn(true);
    persist(true);
  }, []);

  const signOut = useCallback(() => {
    if (USE_MOCK) {
      setLoggedIn(false);
      persist(false);
      return;
    }
    void api.logout();
    clearTokens();
    setUser(null);
    setLoggedIn(false);
    // Don't leave the signed-out user's cached data (fever log, profile, …) for whoever
    // uses this device next.
    queryClient.clear();
  }, [queryClient]);

  const loginWithCredentials = useCallback(
    async (input: LoginInput) => {
      // Clear first: a previous session's cached data must not linger under the new user.
      queryClient.clear();
      const signedInUser = await api.login(input);
      setUser(signedInUser);
      setLoggedIn(true);
      // Seed immediately so the topbar shows the real user without a stale cached 401 error
      // from the guest-mode useCurrentUser() call lingering until something else refetches it.
      queryClient.setQueryData(queryKeys.me, signedInUser);
      return signedInUser;
    },
    [queryClient],
  );

  const registerAccount = useCallback(
    async (input: RegisterInput) => {
      queryClient.clear();
      const signedInUser = await api.register(input);
      setUser(signedInUser);
      setLoggedIn(true);
      queryClient.setQueryData(queryKeys.me, signedInUser);
    },
    [queryClient],
  );

  const value = useMemo(
    () => ({ isLoggedIn, user, signIn, signOut, loginWithCredentials, registerAccount }),
    [isLoggedIn, user, signIn, signOut, loginWithCredentials, registerAccount],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
