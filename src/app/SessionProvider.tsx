import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, USE_MOCK } from '@/api/client';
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
  const [isLoggedIn, setLoggedIn] = useState(() =>
    USE_MOCK ? initialLoggedIn() : getAccessToken() !== null,
  );
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (USE_MOCK) return;
    return onUnauthorized(() => {
      setLoggedIn(false);
      setUser(null);
    });
  }, []);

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
  }, []);

  const loginWithCredentials = useCallback(async (input: LoginInput) => {
    const signedInUser = await api.login(input);
    setUser(signedInUser);
    setLoggedIn(true);
  }, []);

  const registerAccount = useCallback(async (input: RegisterInput) => {
    const signedInUser = await api.register(input);
    setUser(signedInUser);
    setLoggedIn(true);
  }, []);

  const value = useMemo(
    () => ({ isLoggedIn, user, signIn, signOut, loginWithCredentials, registerAccount }),
    [isLoggedIn, user, signIn, signOut, loginWithCredentials, registerAccount],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
