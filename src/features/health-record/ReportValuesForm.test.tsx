import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/api/mock/handlers';
import type { LabReport } from '@/api/types';
import { renderWithProviders } from '@/test/render';
import { ReportValuesForm } from './ReportValuesForm';

const report: LabReport = {
  reportId: 'r1',
  testDate: '2026-11-01',
  labName: 'Dhaka Diagnostic',
  originalFilename: 'r.png',
  contentType: 'image/png',
  sizeBytes: 10,
  createdAt: '2026-11-01T00:00:00Z',
  values: [],
};

describe('ReportValuesForm prefill', () => {
  it('shows the check-prefill banner and pre-fills a scanned value', () => {
    renderWithProviders(
      <ReportValuesForm
        report={report}
        prefill={{
          platelet_count: { testType: 'platelet_count', value: 95000, unit: '/µL' },
        }}
      />,
    );
    expect(
      screen.getByText(
        'We read these values from your report. Please check them before saving.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Platelet count' })).toBeChecked();
    expect(screen.getByLabelText('Platelet count value')).toHaveValue('95000');
  });

  it('shows no banner without a prefill', () => {
    renderWithProviders(<ReportValuesForm report={report} />);
    expect(screen.queryByText(/We read these values/)).not.toBeInTheDocument();
  });

  it('does not let a prefill override an already-saved value', () => {
    const saved: LabReport = {
      ...report,
      values: [
        {
          valueId: 'v1',
          testType: 'platelet_count',
          value: 200000,
          unit: '/µL',
          normalRangeLow: 150000,
          normalRangeHigh: 450000,
        },
      ],
    };
    renderWithProviders(
      <ReportValuesForm
        report={saved}
        prefill={{
          platelet_count: { testType: 'platelet_count', value: 95000, unit: '/µL' },
        }}
      />,
    );
    expect(screen.getByLabelText('Platelet count value')).toHaveValue('200000');
  });

  it('does not save a scanned (prefilled) value until the user confirms by clicking Save', async () => {
    const spy = vi.spyOn(mockApi, 'saveLabReportValues');
    const u = userEvent.setup();
    renderWithProviders(
      <ReportValuesForm
        report={report}
        prefill={{
          platelet_count: { testType: 'platelet_count', value: 95000, unit: '/µL' },
        }}
      />,
    );

    // The scanned value is shown for review, but nothing has been persisted yet.
    expect(screen.getByLabelText('Platelet count value')).toHaveValue('95000');
    expect(spy).not.toHaveBeenCalled();

    await u.click(screen.getByRole('button', { name: 'Save values' }));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    const [, values] = spy.mock.calls[0]!;
    expect(values).toEqual([
      expect.objectContaining({ testType: 'platelet_count', value: 95000 }),
    ]);
  });
});
