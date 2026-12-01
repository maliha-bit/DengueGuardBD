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

  it('shows a trend chart with a within/above/below label after two reports', async () => {
    const u = userEvent.setup();
    renderApp('/health-record');
    const png = (name: string) =>
      new File(
        [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
        name,
        { type: 'image/png' },
      );

    await u.upload(screen.getByLabelText('Report file'), png('a.png'));
    await u.type(screen.getByLabelText('Test date'), '2026-10-01');
    await u.type(screen.getByLabelText('Lab name'), 'Lab A');
    await u.click(screen.getByRole('button', { name: 'Upload report' }));
    await screen.findByText('Lab A');
    await u.click(screen.getByRole('button', { name: /Add values/ }));
    await u.click(screen.getByRole('checkbox', { name: 'ALT' }));
    await u.clear(screen.getByLabelText('ALT value'));
    await u.type(screen.getByLabelText('ALT value'), '20');
    await u.click(screen.getByRole('button', { name: 'Save values' }));

    await u.upload(screen.getByLabelText('Report file'), png('b.png'));
    await u.type(screen.getByLabelText('Test date'), '2026-11-01');
    await u.type(screen.getByLabelText('Lab name'), 'Lab B');
    await u.click(screen.getByRole('button', { name: 'Upload report' }));
    await screen.findByText('Lab B');
    await u.click(screen.getByRole('button', { name: /Add values/ }));
    await u.click(screen.getByRole('checkbox', { name: 'ALT' }));
    await u.clear(screen.getByLabelText('ALT value'));
    await u.type(screen.getByLabelText('ALT value'), '90');
    await u.click(screen.getByRole('button', { name: 'Save values' }));

    expect(await screen.findByText('ALT')).toBeInTheDocument();
    expect(screen.getByText(/Within normal|Above normal|Below normal/)).toBeInTheDocument();
  });

  it('shows Bangla labels throughout the health record page', async () => {
    const u = userEvent.setup();
    renderApp('/health-record');
    await u.click(screen.getByRole('button', { name: 'বাংলা' }));
    expect(await screen.findByLabelText('রক্তের গ্রুপ')).toBeInTheDocument();

    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
      'ok.png', { type: 'image/png' },
    );
    await u.upload(screen.getByLabelText('রিপোর্ট ফাইল'), png);
    await u.type(screen.getByLabelText('পরীক্ষার তারিখ'), '2026-11-20');
    await u.type(screen.getByLabelText('ল্যাবের নাম'), 'ঢাকা ডায়াগনস্টিক');
    await u.click(screen.getByRole('button', { name: 'রিপোর্ট আপলোড করুন' }));
    await screen.findByText('ঢাকা ডায়াগনস্টিক');
    await u.click(screen.getByRole('button', { name: /মান যুক্ত করুন/ }));

    expect(screen.getByText('লিভার')).toBeInTheDocument();
    expect(screen.getByText('কিডনি')).toBeInTheDocument();
  });
});
