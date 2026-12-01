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

  it('rejects an oversized file client-side without calling the API', async () => {
    const u = userEvent.setup();
    renderApp('/health-record');
    const big = new File([new Uint8Array(11 * 1024 * 1024)], 'big.png', { type: 'image/png' });
    await u.upload(screen.getByLabelText('Report file'), big);
    expect(await screen.findByText('Choose a file under 10 MB')).toBeInTheDocument();
  });

  it('uploads a report and lists it, then deletes it after confirming', async () => {
    const u = userEvent.setup();
    renderApp('/health-record');
    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
      'ok.png', { type: 'image/png' },
    );
    await u.upload(screen.getByLabelText('Report file'), png);
    await u.type(screen.getByLabelText('Test date'), '2026-11-20');
    await u.type(screen.getByLabelText('Lab name'), 'Dhaka Diagnostic');
    await u.click(screen.getByRole('button', { name: 'Upload report' }));

    await screen.findByText('Dhaka Diagnostic');
    await u.click(screen.getByRole('button', { name: /Delete/ }));
    await u.click(screen.getByRole('button', { name: 'Delete report' }));
    expect(screen.queryByText('Dhaka Diagnostic')).not.toBeInTheDocument();
  });

  it('enters report values grouped by Blood, Liver and Kidney', async () => {
    const u = userEvent.setup();
    renderApp('/health-record');
    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
      'ok.png', { type: 'image/png' },
    );
    await u.upload(screen.getByLabelText('Report file'), png);
    await u.type(screen.getByLabelText('Test date'), '2026-11-20');
    await u.type(screen.getByLabelText('Lab name'), 'Dhaka Diagnostic');
    await u.click(screen.getByRole('button', { name: 'Upload report' }));
    await screen.findByText('Dhaka Diagnostic');

    await u.click(await screen.findByRole('button', { name: /Add values/ }));
    await u.click(screen.getByRole('checkbox', { name: 'Platelet count' }));
    await u.clear(screen.getByLabelText('Platelet count value'));
    await u.type(screen.getByLabelText('Platelet count value'), '95000');
    await u.click(screen.getByRole('button', { name: 'Save values' }));
    expect(await screen.findByText(/95,000/)).toBeInTheDocument();
    expect(screen.getByText('Blood')).toBeInTheDocument();
  });
});
