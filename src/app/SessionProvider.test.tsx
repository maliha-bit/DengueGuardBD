import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/api/types';
import { SessionProvider } from './SessionProvider';
import { useSession } from './session';

function Consumer() {
  const { isLoggedIn, signIn, signOut } = useSession();
  return (
    <div>
      <span data-testid="status">{isLoggedIn ? 'in' : 'out'}</span>
      <button onClick={signIn}>sign-in</button>
      <button onClick={signOut}>sign-out</button>
    </div>
  );
}

const demoUser: User = {
  userId: 'u1',
  name: { en: 'Demo', bn: 'ডেমো' },
  role: 'citizen',
  divisionId: 'dhaka',
  districtId: 'dhaka-metro',
  email: 'demo@example.com',
  phone: '01700000000',
  language: 'en',
  alertDivisions: [],
  notificationPrefs: {
    appointmentReminders: true,
    donorRequests: true,
    reportUpdates: true,
  },
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('SessionProvider', () => {
  it('mock mode: signIn/signOut behave exactly as before', async () => {
    const u = userEvent.setup();
    render(
      <SessionProvider>
        <Consumer />
      </SessionProvider>,
    );
    expect(screen.getByTestId('status')).toHaveTextContent('in');
    await u.click(screen.getByText('sign-out'));
    expect(screen.getByTestId('status')).toHaveTextContent('out');
    await u.click(screen.getByText('sign-in'));
    expect(screen.getByTestId('status')).toHaveTextContent('in');
  });

  it('real mode: a 401 from the API client logs the session out', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    const tokenStore = await import('../api/tokenStore');
    tokenStore.setTokens({ accessToken: 'tok', refreshToken: 'r' });
    const { SessionProvider: RealSessionProvider } = await import('./SessionProvider');
    const { useSession: useRealSession } = await import('./session');

    function RealConsumer() {
      const { isLoggedIn } = useRealSession();
      return <span data-testid="real-status">{isLoggedIn ? 'in' : 'out'}</span>;
    }

    render(
      <RealSessionProvider>
        <RealConsumer />
      </RealSessionProvider>,
    );
    expect(screen.getByTestId('real-status')).toHaveTextContent('in');

    act(() => {
      tokenStore.notifyUnauthorized();
    });

    expect(screen.getByTestId('real-status')).toHaveTextContent('out');
  });

  it('real mode: loginWithCredentials stores the returned user and flips isLoggedIn', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    const clientModule = await import('../api/client');
    vi.spyOn(clientModule.api, 'login').mockResolvedValue(demoUser);
    const { SessionProvider: RealSessionProvider } = await import('./SessionProvider');
    const { useSession: useRealSession } = await import('./session');

    function RealConsumer() {
      const { isLoggedIn, loginWithCredentials } = useRealSession();
      return (
        <div>
          <span data-testid="real-status">{isLoggedIn ? 'in' : 'out'}</span>
          <button onClick={() => void loginWithCredentials({ email: 'a@b.com', password: 'x' })}>
            login
          </button>
        </div>
      );
    }

    const u = userEvent.setup();
    render(
      <RealSessionProvider>
        <RealConsumer />
      </RealSessionProvider>,
    );
    expect(screen.getByTestId('real-status')).toHaveTextContent('out');
    await u.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('real-status')).toHaveTextContent('in'));
  });
});
