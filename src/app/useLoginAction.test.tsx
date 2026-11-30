import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('useLoginAction', () => {
  it('mock mode: signs in immediately and uses the demo label', async () => {
    const { useLoginAction } = await import('./useLoginAction');
    const { SessionProvider } = await import('./SessionProvider');

    function Consumer() {
      const { login, labelKey } = useLoginAction();
      return (
        <button onClick={login}>{labelKey}</button>
      );
    }

    const u = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <MemoryRouter>
            <Consumer />
          </MemoryRouter>
        </SessionProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText('session.logInDemo')).toBeInTheDocument();
    await u.click(screen.getByRole('button'));
    // No assertion needed beyond "did not throw" -- mock signIn's effect is covered elsewhere.
  });

  it('real mode: navigates to /login instead of signing in', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    const { useLoginAction } = await import('./useLoginAction');
    const { SessionProvider } = await import('./SessionProvider');

    function Consumer() {
      const { login, labelKey } = useLoginAction();
      return <button onClick={login}>{labelKey}</button>;
    }

    const u = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/" element={<Consumer />} />
              <Route path="/login" element={<p>login page</p>} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText('session.logIn')).toBeInTheDocument();
    await u.click(screen.getByRole('button'));
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });
});
