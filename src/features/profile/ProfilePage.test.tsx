import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi } from '@/api/mock/handlers';
import { renderApp } from '@/test/render';

describe('Profile (/profile)', () => {
  it('shows the current account details', async () => {
    renderApp('/profile');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Profile' }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText('Full name')).toHaveValue('Ayesha Rahman');
    expect(screen.getByLabelText('Email')).toHaveValue('ayesha.rahman@example.com');
    expect(screen.getByLabelText('Phone')).toHaveValue('01711000000');
  });

  it('saves changes to name, email and phone', async () => {
    const u = userEvent.setup();
    renderApp('/profile');
    await screen.findByLabelText('Full name');

    await u.clear(screen.getByLabelText('Full name'));
    await u.type(screen.getByLabelText('Full name'), 'Nusrat Jahan');
    await u.clear(screen.getByLabelText('Email'));
    await u.type(screen.getByLabelText('Email'), 'nusrat@example.com');
    await u.clear(screen.getByLabelText('Phone'));
    await u.type(screen.getByLabelText('Phone'), '01911223344');
    await u.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Profile updated.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('nusrat@example.com');
  });

  it('rejects an invalid phone number', async () => {
    const u = userEvent.setup();
    renderApp('/profile');
    await screen.findByLabelText('Full name');

    await u.clear(screen.getByLabelText('Phone'));
    await u.type(screen.getByLabelText('Phone'), '12345');
    await u.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('Enter a valid Bangladeshi mobile number.'),
    ).toBeInTheDocument();
  });

  it('rejects the wrong current password, then accepts the right one', async () => {
    const u = userEvent.setup();
    renderApp('/profile');
    await screen.findByLabelText('Full name');

    await u.type(screen.getByLabelText('Current password'), 'WrongPass1');
    await u.type(screen.getByLabelText('New password'), 'NewPass123');
    await u.type(screen.getByLabelText('Confirm new password'), 'NewPass123');
    await u.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText('Current password is incorrect.')).toBeInTheDocument();

    await u.clear(screen.getByLabelText('Current password'));
    await u.type(screen.getByLabelText('Current password'), 'Passw0rd!');
    await u.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText('Password updated.')).toBeInTheDocument();
  });

  it('rejects mismatched new passwords', async () => {
    const u = userEvent.setup();
    renderApp('/profile');
    await screen.findByLabelText('Full name');

    await u.type(screen.getByLabelText('Current password'), 'Passw0rd!');
    await u.type(screen.getByLabelText('New password'), 'NewPass123');
    await u.type(screen.getByLabelText('Confirm new password'), 'Other12345');
    await u.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
  });

  it('toggles a notification preference', async () => {
    const u = userEvent.setup();
    renderApp('/profile');
    const toggle = await screen.findByRole('switch', { name: /Appointment reminders/ });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    await u.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
  });

  it('shows the fever log summary and an empty symptom-check card', async () => {
    renderApp('/profile');
    const feverCard = (
      await screen.findByRole('heading', { level: 3, name: 'Fever log' })
    ).closest('section') as HTMLElement;
    expect(await within(feverCard).findByText(/38\.6°C/)).toBeInTheDocument();
    expect(within(feverCard).getByText('3 entries logged')).toBeInTheDocument();

    const triageCard = screen
      .getByRole('heading', { level: 3, name: 'Last symptom check' })
      .closest('section') as HTMLElement;
    expect(await within(triageCard).findByText('No symptom check yet')).toBeInTheDocument();
    expect(within(triageCard).getByRole('link', { name: 'Check symptoms' })).toHaveAttribute(
      'href',
      '/symptoms',
    );

    const checklistCard = screen
      .getByRole('heading', { level: 3, name: 'Prevention checklist' })
      .closest('section') as HTMLElement;
    expect(await within(checklistCard).findByText('0 / 8 done')).toBeInTheDocument();
  });

  it('hides the health record for staff accounts', async () => {
    await mockApi.setDemoRole('admin');
    renderApp('/profile');
    await screen.findByLabelText('Full name');
    expect(
      screen.getByText('Health records are shown for citizen accounts, not staff accounts.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 3, name: 'Fever log' }),
    ).not.toBeInTheDocument();
  });

  it('links to the health record page for reports', async () => {
    renderApp('/profile');
    expect(
      await screen.findByRole('link', { name: /Open health record|View reports/ }),
    ).toHaveAttribute('href', '/health-record');
  });

  it('replaying the intro sends the user home (jsdom has no WebGL, so it stays skipped)', async () => {
    const u = userEvent.setup();
    renderApp('/profile');
    await u.click(await screen.findByRole('button', { name: 'Replay intro' }));

    expect(
      await screen.findByText("Your device's settings skip the animated intro."),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mosquito Disease Risk Overview' }),
    ).toBeInTheDocument();
  });
});
