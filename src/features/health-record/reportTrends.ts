/**
 * Trend computation (FR44), ported 1:1 from backend/app/services/report_trends.py so the
 * frontend mock layer (GitHub Pages mode, no backend) reaches the same grouping, status and
 * change-since-previous as the real backend — same convention as
 * backend/app/services/triage.py / src/features/triage/rules.ts.
 */
import type {
  LabReport,
  LabReportValue,
  RangeStatus,
  ReportValueCategory,
  ReportValueType,
  TrendGroup,
  TrendPoint,
  TrendSeries,
} from '@/api/types';

/** Fixed per-category order, matching the backend's ReportValueType enum declaration order. */
export const REPORT_VALUE_CATEGORY: Record<ReportValueType, ReportValueCategory> = {
  platelet_count: 'blood',
  haematocrit: 'blood',
  wbc: 'blood',
  haemoglobin: 'blood',
  alt: 'liver',
  ast: 'liver',
  bilirubin: 'liver',
  creatinine: 'kidney',
  urea: 'kidney',
};

const CATEGORY_ORDER: ReportValueCategory[] = ['blood', 'liver', 'kidney'];
const TYPE_ORDER = Object.keys(REPORT_VALUE_CATEGORY) as ReportValueType[];

function status(value: number, low: number, high: number): RangeStatus {
  if (value > high) return 'above';
  if (value < low) return 'below';
  return 'within';
}

export function buildTrends(reports: LabReport[]): TrendGroup[] {
  const byType = new Map<ReportValueType, Array<{ report: LabReport; value: LabReportValue }>>();
  const sorted = [...reports].sort((a, b) => a.testDate.localeCompare(b.testDate));
  for (const report of sorted) {
    for (const value of report.values) {
      const entries = byType.get(value.testType) ?? [];
      entries.push({ report, value });
      byType.set(value.testType, entries);
    }
  }

  const groups: TrendGroup[] = [];
  for (const category of CATEGORY_ORDER) {
    const series: TrendSeries[] = [];
    for (const testType of TYPE_ORDER) {
      if (REPORT_VALUE_CATEGORY[testType] !== category) continue;
      const entries = byType.get(testType);
      if (!entries || entries.length === 0) continue;

      const points: TrendPoint[] = [];
      let previousValue: number | null = null;
      let latest: LabReportValue | undefined;
      for (const { report, value } of entries) {
        const changeFromPrevious = previousValue === null ? null : value.value - previousValue;
        points.push({
          reportId: report.reportId,
          testDate: report.testDate,
          value: value.value,
          status: status(value.value, value.normalRangeLow, value.normalRangeHigh),
          changeFromPrevious,
        });
        previousValue = value.value;
        latest = value;
      }
      if (!latest) continue;
      series.push({
        testType,
        unit: latest.unit,
        normalRangeLow: latest.normalRangeLow,
        normalRangeHigh: latest.normalRangeHigh,
        points,
      });
    }
    if (series.length > 0) groups.push({ category, series });
  }
  return groups;
}
