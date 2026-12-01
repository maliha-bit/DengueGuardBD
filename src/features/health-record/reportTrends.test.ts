import { describe, expect, it } from 'vitest';
import type { LabReport } from '@/api/types';
import { buildTrends } from './reportTrends';

function value(testType: string, value: number, low: number, high: number) {
  return { valueId: 'v', testType, value, unit: 'x', normalRangeLow: low, normalRangeHigh: high } as never;
}

describe('buildTrends', () => {
  it('skips a report missing the test type when computing change', () => {
    const reports: LabReport[] = [
      { reportId: 'r1', testDate: '2026-10-01', labName: 'L', originalFilename: 'a', contentType: 'image/png', sizeBytes: 1, createdAt: '2026-10-01T00:00:00Z', values: [value('alt', 20, 7, 56)] },
      { reportId: 'r2', testDate: '2026-10-15', labName: 'L', originalFilename: 'a', contentType: 'image/png', sizeBytes: 1, createdAt: '2026-10-15T00:00:00Z', values: [value('creatinine', 1.0, 0.6, 1.3)] },
      { reportId: 'r3', testDate: '2026-11-01', labName: 'L', originalFilename: 'a', contentType: 'image/png', sizeBytes: 1, createdAt: '2026-11-01T00:00:00Z', values: [value('alt', 35, 7, 56)] },
    ];
    const groups = buildTrends(reports);
    const liver = groups.find((g) => g.category === 'liver')!;
    const alt = liver.series.find((s) => s.testType === 'alt')!;
    expect(alt.points[0]!.changeFromPrevious).toBeNull();
    expect(alt.points[1]!.changeFromPrevious).toBe(15);
  });
});
