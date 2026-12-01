import type { ReportValueType } from '@/api/types';
import { readAsArrayBuffer, sniffContentType } from '@/lib/file';

export { REPORT_VALUE_CATEGORY } from './reportTrends';

export const MAX_REPORT_BYTES = 10 * 1024 * 1024;
export const ALLOWED_REPORT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

export type ReportFileError = 'type' | 'size';

/** Only JPG, PNG or PDF up to 10 MB, verified by content — never by extension alone. */
export async function validateReportFile(file: File): Promise<ReportFileError | null> {
  if (file.size > MAX_REPORT_BYTES) return 'size';
  const buffer = await readAsArrayBuffer(file.slice(0, 8));
  const contentType = sniffContentType(buffer);
  if (contentType === null || !(ALLOWED_REPORT_TYPES as readonly string[]).includes(contentType)) {
    return 'type';
  }
  return null;
}

/** General adult reference ranges, used only to pre-fill the values form — editable by the
 * user (or, on Day 3, by OCR). Same values used in backend/app/seed/seed.py's demo data. */
export const DEFAULT_NORMAL_RANGE: Record<ReportValueType, [number, number]> = {
  platelet_count: [150000, 450000],
  haematocrit: [36, 50],
  wbc: [4000, 11000],
  haemoglobin: [12, 17],
  alt: [7, 56],
  ast: [10, 40],
  bilirubin: [0.1, 1.2],
  creatinine: [0.6, 1.3],
  urea: [7, 20],
};

export const DEFAULT_UNIT: Record<ReportValueType, string> = {
  platelet_count: '/µL',
  haematocrit: '%',
  wbc: '/µL',
  haemoglobin: 'g/dL',
  alt: 'U/L',
  ast: 'U/L',
  bilirubin: 'mg/dL',
  creatinine: 'mg/dL',
  urea: 'mg/dL',
};
