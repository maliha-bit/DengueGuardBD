import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '@/test/render';

describe('Health record (/health-record)', () => {
  it('saves blood group and disease being treated', async () => {
    const u = userEvent.setup();
    renderApp('/health-record');
    await u.selectOptions(await screen.findByLabelText('Blood group'), 'O+');
    await u.selectOptions(screen.getByLabelText('Disease being treated'), 'chikungunya');
    await u.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Health profile saved.')).toBeInTheDocument();
  });
});
