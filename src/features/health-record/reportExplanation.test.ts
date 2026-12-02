import { describe, expect, it } from 'vitest';
import type { LabReport } from '@/api/types';
import { buildReportExplanation } from './reportExplanation';

function report(id: string, testDate: string, values: LabReport['values']): LabReport {
  return {
    reportId: id,
    testDate,
    labName: 'L',
    originalFilename: 'f',
    contentType: 'image/png',
    sizeBytes: 1,
    createdAt: testDate,
    values,
  };
}

describe('buildReportExplanation', () => {
  it('returns urgent for a danger threshold and no sections', () => {
    const r = report('r1', '2026-11-01', [
      { valueId: 'v1', testType: 'creatinine', value: 2.6, unit: 'mg/dL', normalRangeLow: 0.6, normalRangeHigh: 1.3 },
    ]);
    const result = buildReportExplanation([r], 'r1', null);
    expect(result.urgent).toBe(true);
    expect(result.sections).toEqual([]);
    expect(result.guidance).toBeNull();
    expect(result.urgentMessage?.en.toLowerCase()).toContain('hospital');
  });

  it('never includes a medicine name and always includes the disclaimer', () => {
    const r = report('r1', '2026-11-01', [
      { valueId: 'v1', testType: 'alt', value: 30, unit: 'U/L', normalRangeLow: 7, normalRangeHigh: 56 },
    ]);
    const result = buildReportExplanation([r], 'r1', 'dengue');
    const blob = JSON.stringify(result).toLowerCase();
    for (const word of ['paracetamol', 'ibuprofen', 'aspirin', 'nsaid', 'diclofenac', 'naproxen']) {
      expect(blob).not.toContain(word);
    }
    expect(result.disclaimer.en.toLowerCase()).toContain('doctor');
  });

  it('reports change from the previous value of the same test type', () => {
    const r1 = report('r1', '2026-10-01', [
      { valueId: 'v1', testType: 'alt', value: 30, unit: 'U/L', normalRangeLow: 7, normalRangeHigh: 56 },
    ]);
    const r2 = report('r2', '2026-11-01', [
      { valueId: 'v2', testType: 'alt', value: 45, unit: 'U/L', normalRangeLow: 7, normalRangeHigh: 56 },
    ]);
    const result = buildReportExplanation([r1, r2], 'r2', null);
    expect(result.sections[0]?.changeFromPrevious).toBe(15);
  });

  it('has no change from previous for the first-ever report', () => {
    const r = report('r1', '2026-11-01', [
      { valueId: 'v1', testType: 'alt', value: 30, unit: 'U/L', normalRangeLow: 7, normalRangeHigh: 56 },
    ]);
    const result = buildReportExplanation([r], 'r1', null);
    expect(result.sections[0]?.changeFromPrevious).toBeNull();
  });

  it('throws NOT_FOUND for a report id not in the given list (covers cross-user)', () => {
    expect(() => buildReportExplanation([], 'missing', null)).toThrow('NOT_FOUND');
  });
});
