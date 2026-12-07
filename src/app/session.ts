import { createContext, useContext } from 'react';
import type { LoginInput, RegisterInput, User } from '@/api/types';

/**
 * Mock mode: the demo user starts logged in; add `?as=guest` to the URL to start as a guest,
 * and `signIn`/`signOut` just flip that flag. Real mode: `isLoggedIn` reflects whether a JWT
 * is stored, `signIn` is a no-op placeholder (real sign-in needs credentials — see
 * `loginWithCredentials`), and `signOut`/`loginWithCredentials`/`registerAccount` talk to the
 * backend.
 */
export interface SessionValue {
  isLoggedIn: boolean;
  user: User | null;
  signIn: () => void;
  signOut: () => void;
  loginWithCredentials: (input: LoginInput) => Promise<User>;
  registerAccount: (input: RegisterInput) => Promise<void>;
}

export const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}
