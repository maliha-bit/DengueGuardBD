import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/api/client';
import { renderApp } from '@/test/render';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Register (/register)', () => {
  it('shows an inline error on duplicate email (409)', async () => {
    vi.spyOn(api, 'register').mockRejectedValue(new ApiError('Conflict', 409));
    const u = userEvent.setup();
    renderApp('/register');
    await u.type(await screen.findByLabelText('Full name'), 'Rafi Islam');
    await u.type(screen.getByLabelText('Email'), 'rafi@example.com');
    await u.type(screen.getByLabelText('Password'), 'longenough1');
    await u.type(screen.getByLabelText('Phone'), '01710000000');
    await u.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('That email is already registered.')).toBeInTheDocument();
  });
});
