import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi } from '@/api/mock/handlers';
import { currentUser } from '@/api/mock/seed';
import { setDesktop } from '@/test/media';
import { renderApp } from '@/test/render';

describe('User menu: demo role switcher', () => {
  it('switches between the citizen and donor demo accounts', async () => {
    setDesktop(true);
    const u = userEvent.setup();
    renderApp('/');
    const [chip] = await screen.findAllByRole('button', { name: /Citizen — open account menu/ });
    await u.click(chip!);
    const menu = await screen.findByRole('dialog', { name: 'Account' });
    expect(within(menu).getByRole('radio', { name: 'Citizen' })).toBeChecked();
    // Every demo account, including the staff portals, can be chosen.
    expect(within(menu).getByRole('radio', { name: 'Hospital staff' })).toBeEnabled();
    expect(within(menu).getByRole('radio', { name: 'Administrator' })).toBeEnabled();

    await u.click(within(menu).getByRole('radio', { name: 'Donor' }));
    expect(await screen.findByText('Demo role: Donor')).toBeInTheDocument();
    expect(currentUser.role).toBe('donor');
    expect(currentUser.userId).toBe('u-demo-2');
    expect(
      (await screen.findAllByRole('button', { name: /Donor — open account menu/ })).length,
    ).toBeGreaterThan(0);
  });

  it('does not show a staff portal link for a citizen', async () => {
    setDesktop(true);
    const u = userEvent.setup();
    renderApp('/');
    const [chip] = await screen.findAllByRole('button', { name: /Citizen — open account menu/ });
    await u.click(chip!);
    const menu = await screen.findByRole('dialog', { name: 'Account' });
    expect(within(menu).queryByRole('link', { name: 'Open staff portal' })).toBeNull();
  });

  it('shows a staff portal link pointing at the admin portal for an admin', async () => {
    setDesktop(true);
    const u = userEvent.setup();
    await mockApi.setDemoRole('admin');
    renderApp('/staff/admin');
    const [chip] = await screen.findAllByRole('button', {
      name: /Administrator — open account menu/,
    });
    await u.click(chip!);
    const menu = await screen.findByRole('dialog', { name: 'Account' });
    const portalLink = within(menu).getByRole('link', { name: 'Open staff portal' });
    expect(portalLink).toHaveAttribute('href', '/staff/admin');
  });
});
