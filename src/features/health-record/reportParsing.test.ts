import { describe, expect, it } from 'vitest';
import { parseReportText } from './reportParsing';

const FIXTURES: Array<[string, string, Partial<Record<string, number>>]> = [
  ['PLT abbreviation', 'PLT: 95,000 /cumm (150,000-450,000)', { platelet_count: 95000 }],
  ['Platelets full word', 'Platelets  110000 /uL  Normal 150000-450000', { platelet_count: 110000 }],
  ['Platelet in lakh', 'Platelet Count 1.2 lakh/cumm', { platelet_count: 120000 }],
  ['HCT abbreviation', 'HCT 42 % (36-50)', { haematocrit: 42 }],
  ['PCV synonym', 'PCV 55 % Ref: 36-50', { haematocrit: 55 }],
  ['WBC with x10^3', 'WBC 11.5 x10^3/uL (4-11)', { wbc: 11500 }],
  ['White blood cell full name', 'White Blood Cell Count 6000 /cumm', { wbc: 6000 }],
  ['Hb abbreviation', 'Hb 13.2 g/dL (12-17)', { haemoglobin: 13.2 }],
  ['Haemoglobin full word', 'Haemoglobin: 9.8 g/dL Low', { haemoglobin: 9.8 }],
  ['SGPT for ALT', 'SGPT (ALT) 42 U/L (7-56)', { alt: 42 }],
  ['SGOT for AST', 'SGOT (AST) 1200 U/L (10-40)', { ast: 1200 }],
  ['Bilirubin', 'Total Bilirubin 0.9 mg/dL (0.1-1.2)', { bilirubin: 0.9 }],
  ['S. Creatinine', 'S. Creatinine 2.6 mg/dL (0.6-1.3)', { creatinine: 2.6 }],
  ['Creatinine full word', 'Creatinine: 1.0 mg/dL', { creatinine: 1.0 }],
  ['Urea', 'Urea 18 mg/dL (7-20)', { urea: 18 }],
];

describe('parseReportText', () => {
  it.each(FIXTURES)('parses: %s', (_label, text, expected) => {
    const result = parseReportText(text);
    for (const [testType, value] of Object.entries(expected)) {
      expect(result[testType as keyof typeof result]?.value).toBeCloseTo(value as number, 3);
    }
  });

  it('SGOT never maps to alt and SGPT never maps to ast', () => {
    expect(parseReportText('SGOT 50 U/L').ast).toBeDefined();
    expect(parseReportText('SGOT 50 U/L').alt).toBeUndefined();
    expect(parseReportText('SGPT 50 U/L').alt).toBeDefined();
    expect(parseReportText('SGPT 50 U/L').ast).toBeUndefined();
  });

  it('normalises /cumm to /µL without rescaling the value', () => {
    const result = parseReportText('WBC 7200 /cumm');
    expect(result.wbc?.value).toBe(7200);
    expect(result.wbc?.unit).toBe('/µL');
  });

  it('normalises printed ranges alongside the value', () => {
    const result = parseReportText('ALT 42 U/L (7-56)');
    expect(result.alt?.normalRangeLow).toBe(7);
    expect(result.alt?.normalRangeHigh).toBe(56);
  });

  it('ignores unmatched lines without throwing', () => {
    expect(() => parseReportText('Patient Name: John Doe\nLab: Dhaka Diagnostic')).not.toThrow();
  });

  it('later matching line wins over an earlier one for the same test type', () => {
    const result = parseReportText('Normal range for Urea is 7-20 mg/dL\nUrea 25 mg/dL');
    expect(result.urea?.value).toBe(25);
  });
});
