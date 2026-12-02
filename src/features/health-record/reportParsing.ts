/** Parses OCR'd/extracted report text into candidate test values (FR43). Output only ever
 * prefills `ReportValuesForm` — the user reviews and confirms every field before anything is
 * saved. Tolerant of OCR noise: matches case-insensitively, scans line by line, and the last
 * matching line for a test type wins (a report's legend/reference line often repeats the
 * test name before the actual result row). */
import type { ReportValueType } from '@/api/types';

export interface ParsedReportValue {
  testType: ReportValueType;
  value: number;
  unit: string;
  normalRangeLow?: number;
  normalRangeHigh?: number;
}

/** Name variants per test type, covering the abbreviations and synonyms real Bangladeshi lab
 * slips use (PLT/Platelets, HCT/PCV, SGPT=ALT, SGOT=AST, S. Creatinine, …). */
const NAME_PATTERNS: Record<ReportValueType, RegExp> = {
  platelet_count: /platelet|\bplt\b/i,
  haematocrit: /ha?ematocrit|\bhct\b|\bpcv\b/i,
  wbc: /\bwbc\b|white\s*blood\s*cell/i,
  haemoglobin: /ha?emoglobin|\bhb\b/i,
  alt: /\bsgpt\b|\balt\b/i,
  ast: /\bsgot\b|\bast\b/i,
  bilirubin: /bilirubin/i,
  creatinine: /creatinine/i,
  urea: /\burea\b/i,
};

const VALUE_RE = /\d[\d,]*\.?\d*/;
const UNIT_RE = /^\s*([/a-zA-Zµμ%^0-9.-]*)/;
const RANGE_RE = /(\d[\d,]*\.?\d*)\s*(?:-|–|to)\s*(\d[\d,]*\.?\d*)/i;

const toNumber = (raw: string) => parseFloat(raw.replace(/,/g, ''));

/** Applies the spec's unit-normalisation rules: `/cumm` relabels only, `lakh` and `x10^3/uL`
 * (and variants) rescale the value as well as relabelling. Anything else passes through. */
function normalizeUnit(rawUnit: string, rawValue: number): { unit: string; value: number } {
  const token = rawUnit.trim();
  if (/lakh/i.test(token)) return { unit: '/µL', value: rawValue * 100000 };
  if (/x\s*10\^?3/i.test(token)) return { unit: '/µL', value: rawValue * 1000 };
  if (/cumm/i.test(token)) return { unit: '/µL', value: rawValue };
  return { unit: token, value: rawValue };
}

function extractFromLine(line: string, pattern: RegExp): Omit<ParsedReportValue, 'testType'> | null {
  const nameMatch = pattern.exec(line);
  if (!nameMatch) return null;

  const afterName = line.slice(nameMatch.index + nameMatch[0].length);
  const valueMatch = VALUE_RE.exec(afterName);
  if (!valueMatch) return null;
  const rawValue = toNumber(valueMatch[0]);

  const afterValue = afterName.slice(valueMatch.index + valueMatch[0].length);
  const unitMatch = UNIT_RE.exec(afterValue);
  const rawUnit = unitMatch?.[1] ?? '';
  const { unit, value } = normalizeUnit(rawUnit, rawValue);

  const rangeMatch = RANGE_RE.exec(line);
  const normalRangeLow = rangeMatch ? toNumber(rangeMatch[1] ?? '') : undefined;
  const normalRangeHigh = rangeMatch ? toNumber(rangeMatch[2] ?? '') : undefined;

  return { value, unit, normalRangeLow, normalRangeHigh };
}

export function parseReportText(text: string): Partial<Record<ReportValueType, ParsedReportValue>> {
  const result: Partial<Record<ReportValueType, ParsedReportValue>> = {};
  for (const line of text.split(/\r?\n/)) {
    for (const [testType, pattern] of Object.entries(NAME_PATTERNS) as Array<
      [ReportValueType, RegExp]
    >) {
      const extracted = extractFromLine(line, pattern);
      if (extracted) result[testType] = { testType, ...extracted };
    }
  }
  return result;
}
