import { describe, expect, it } from 'vitest';
import { HealthStore, HealthStoreError } from './healthStore';

describe('HealthStore: health profile', () => {
  it('returns an all-null default profile, then saves and returns it', () => {
    const store = new HealthStore();
    expect(store.getHealthProfile('u1')).toEqual({
      bloodGroup: null,
      diseaseBeingTreated: null,
      updatedAt: null,
    });

    const now = new Date('2026-11-20T00:00:00Z');
    const saved = store.saveHealthProfile(
      'u1',
      { bloodGroup: 'O+', diseaseBeingTreated: 'dengue' },
      now,
    );
    expect(saved.bloodGroup).toBe('O+');
    expect(store.getHealthProfile('u1').bloodGroup).toBe('O+');
  });
});

describe('HealthStore: lab reports', () => {
  const upload = (store: HealthStore, userId: string) =>
    store.addLabReport(userId, {
      file: 'data:image/png;base64,xxx',
      originalFilename: 'report.png',
      contentType: 'image/png',
      sizeBytes: 10,
      testDate: '2026-11-20',
      labName: 'Dhaka Diagnostic',
    });

  it('lists only the owner reports, newest testDate first', () => {
    const store = new HealthStore();
    upload(store, 'u1');
    const second = store.addLabReport('u1', {
      file: 'x', originalFilename: 'b.png', contentType: 'image/png', sizeBytes: 1,
      testDate: '2026-11-25', labName: 'Lab B',
    });
    upload(store, 'u2');

    const mine = store.listLabReports('u1');
    expect(mine).toHaveLength(2);
    expect(mine[0]!.reportId).toBe(second.reportId);
  });

  it('sets and replaces report values', () => {
    const store = new HealthStore();
    const report = upload(store, 'u1');
    store.saveLabReportValues('u1', report.reportId, [
      { testType: 'alt', value: 42, unit: 'U/L', normalRangeLow: 7, normalRangeHigh: 56 },
      { testType: 'ast', value: 30, unit: 'U/L', normalRangeLow: 10, normalRangeHigh: 40 },
    ]);
    expect(store.listLabReports('u1')[0]!.values).toHaveLength(2);

    store.saveLabReportValues('u1', report.reportId, [
      { testType: 'alt', value: 50, unit: 'U/L', normalRangeLow: 7, normalRangeHigh: 56 },
    ]);
    expect(store.listLabReports('u1')[0]!.values).toHaveLength(1);
  });

  it('throws NOT_FOUND when another user sets values or deletes', () => {
    const store = new HealthStore();
    const report = upload(store, 'u1');
    expect(() => store.saveLabReportValues('u2', report.reportId, [])).toThrow(HealthStoreError);
    expect(() => store.deleteLabReport('u2', report.reportId)).toThrow(HealthStoreError);
    expect(store.listLabReports('u1')).toHaveLength(1);
  });

  it('deletes a report and returns its file data URL only to the owner', () => {
    const store = new HealthStore();
    const report = upload(store, 'u1');
    expect(store.getReportFileDataUrl('u1', report.reportId)).toBe(
      'data:image/png;base64,xxx',
    );
    store.deleteLabReport('u1', report.reportId);
    expect(store.listLabReports('u1')).toHaveLength(0);
    expect(() => store.getReportFileDataUrl('u1', report.reportId)).toThrow(HealthStoreError);
  });
});
