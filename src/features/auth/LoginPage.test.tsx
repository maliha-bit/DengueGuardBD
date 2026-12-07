import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/api/client';
import type { User } from '@/api/types';
import { renderApp } from '@/test/render';

const demoUser: User = {
  userId: 'u1',
  name: { en: 'Demo', bn: 'ডেমো' },
  role: 'citizen',
  divisionId: 'dhaka',
  districtId: 'dhaka-metro',
  email: 'a@b.com',
  phone: '01700000000',
  language: 'en',
  alertDivisions: [],
  notificationPrefs: { appointmentReminders: true, donorRequests: true, reportUpdates: true },
};

const demoAdmin: User = { ...demoUser, userId: 'u-admin', role: 'admin', email: 'admin@b.com' };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Login (/login)', () => {
  it('shows an inline error on wrong credentials (401)', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(new ApiError('Unauthorized', 401));
    const u = userEvent.setup();
    renderApp('/login');
    await u.type(await screen.findByLabelText('Email'), 'a@b.com');
    await u.type(screen.getByLabelText('Password'), 'wrongpass');
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Incorrect email or password.')).toBeInTheDocument();
  });

  it('navigates to the app on success', async () => {
    vi.spyOn(api, 'login').mockResolvedValue(demoUser);
    const u = userEvent.setup();
    renderApp('/login');
    await u.type(await screen.findByLabelText('Email'), 'a@b.com');
    await u.type(screen.getByLabelText('Password'), 'rightpass');
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mosquito Disease Risk Overview' }),
    ).toBeInTheDocument();
  });

  it('sends an admin to their staff portal on login, not the citizen dashboard', async () => {
    vi.spyOn(api, 'login').mockResolvedValue(demoAdmin);
    const u = userEvent.setup();
    renderApp('/login');
    await u.type(await screen.findByLabelText('Email'), 'admin@b.com');
    await u.type(screen.getByLabelText('Password'), 'rightpass');
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect((await screen.findAllByRole('link', { name: 'Approvals' })).length).toBeGreaterThan(0);
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Mosquito Disease Risk Overview' }),
    ).toBeNull();
  });
});
