import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <Consumer />
        </SessionProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('status')).toHaveTextContent('in');
    await u.click(screen.getByText('sign-out'));
    expect(screen.getByTestId('status')).toHaveTextContent('out');
    await u.click(screen.getByText('sign-in'));
    expect(screen.getByTestId('status')).toHaveTextContent('in');
  });

  it('real mode: a 401 from the API client logs the session out and clears the query cache', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    const tokenStore = await import('../api/tokenStore');
    tokenStore.setTokens({ accessToken: 'tok', refreshToken: 'r' });
    const { SessionProvider: RealSessionProvider } = await import('./SessionProvider');
    const { useSession: useRealSession } = await import('./session');
    const { queryKeys } = await import('../api/queries');

    function RealConsumer() {
      const { isLoggedIn } = useRealSession();
      return <span data-testid="real-status">{isLoggedIn ? 'in' : 'out'}</span>;
    }

    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.feverLog, [{ entryId: 'leftover' }]);
    render(
      <QueryClientProvider client={queryClient}>
        <RealSessionProvider>
          <RealConsumer />
        </RealSessionProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('real-status')).toHaveTextContent('in');

    act(() => {
      tokenStore.notifyUnauthorized();
    });

    expect(screen.getByTestId('real-status')).toHaveTextContent('out');
    expect(queryClient.getQueryData(queryKeys.feverLog)).toBeUndefined();
  });

  it('real mode: signOut clears the query cache (no leaking data to the next user on a shared device)', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    const { SessionProvider: RealSessionProvider } = await import('./SessionProvider');
    const { useSession: useRealSession } = await import('./session');
    const { queryKeys } = await import('../api/queries');

    function RealConsumer() {
      const { signOut } = useRealSession();
      return <button onClick={signOut}>sign-out</button>;
    }

    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.feverLog, [{ entryId: 'leftover' }]);
    const u = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <RealSessionProvider>
          <RealConsumer />
        </RealSessionProvider>
      </QueryClientProvider>,
    );
    await u.click(screen.getByText('sign-out'));
    expect(queryClient.getQueryData(queryKeys.feverLog)).toBeUndefined();
  });

  it('real mode: loginWithCredentials stores the returned user, flips isLoggedIn, and seeds the me cache', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    const clientModule = await import('../api/client');
    vi.spyOn(clientModule.api, 'login').mockResolvedValue(demoUser);
    const { SessionProvider: RealSessionProvider } = await import('./SessionProvider');
    const { useSession: useRealSession } = await import('./session');
    const { queryKeys } = await import('../api/queries');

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

    const queryClient = new QueryClient();
    const u = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <RealSessionProvider>
          <RealConsumer />
        </RealSessionProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('real-status')).toHaveTextContent('out');
    await u.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('real-status')).toHaveTextContent('in'));
    expect(queryClient.getQueryData(queryKeys.me)).toEqual(demoUser);
  });
});
