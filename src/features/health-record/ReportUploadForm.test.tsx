import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { ReportUploadForm } from './ReportUploadForm';

vi.mock('@/lib/ocr', () => ({
  extractReportText: vi.fn(async () => 'PLT 95000 /cumm'),
}));

describe('ReportUploadForm scanning', () => {
  it('scans the selected file and hands the parsed prefill to onUploaded after upload', async () => {
    const u = userEvent.setup();
    const onUploaded = vi.fn();
    renderWithProviders(<ReportUploadForm onUploaded={onUploaded} />);

    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
      'ok.png',
      { type: 'image/png' },
    );
    await u.upload(screen.getByLabelText('Report file'), png);
    await u.click(screen.getByRole('button', { name: /Scan report/ }));
    await u.type(screen.getByLabelText('Test date'), '2026-11-20');
    await u.type(screen.getByLabelText('Lab name'), 'Dhaka Diagnostic');
    await u.click(screen.getByRole('button', { name: 'Upload report' }));

    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    const [, prefill] = onUploaded.mock.calls[0] as [unknown, Record<string, { value: number }>];
    expect(prefill.platelet_count?.value).toBe(95000);
  });

  it('uploads with an empty prefill when the user never scans', async () => {
    const u = userEvent.setup();
    const onUploaded = vi.fn();
    renderWithProviders(<ReportUploadForm onUploaded={onUploaded} />);

    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
      'ok.png',
      { type: 'image/png' },
    );
    await u.upload(screen.getByLabelText('Report file'), png);
    await u.type(screen.getByLabelText('Test date'), '2026-11-20');
    await u.type(screen.getByLabelText('Lab name'), 'Dhaka Diagnostic');
    await u.click(screen.getByRole('button', { name: 'Upload report' }));

    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    const [, prefill] = onUploaded.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(prefill).toEqual({});
  });
});
