import { useNavigate } from 'react-router-dom';
import { USE_MOCK } from '@/api/client';
import { useSession } from './session';

/**
 * A "log in" button's onClick + label key: mock mode signs in instantly (as before); real mode
 * has no credentials to sign in with, so it routes to the real login page instead.
 */
export function useLoginAction() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const labelKey: 'session.logInDemo' | 'session.logIn' = USE_MOCK
    ? 'session.logInDemo'
    : 'session.logIn';
  return {
    labelKey,
    login: USE_MOCK ? signIn : () => navigate('/login'),
  };
}
