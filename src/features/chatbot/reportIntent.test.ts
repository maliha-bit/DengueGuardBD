import { describe, expect, it } from 'vitest';
import { isExplainReportIntent } from './reportIntent';

describe('isExplainReportIntent', () => {
  it('matches English and Bangla phrasings', () => {
    expect(isExplainReportIntent('Can you explain my latest report?')).toBe(true);
    expect(isExplainReportIntent('explain my report')).toBe(true);
    expect(isExplainReportIntent('please explain my lab report')).toBe(true);
    expect(isExplainReportIntent('আমার রিপোর্ট ব্যাখ্যা করো')).toBe(true);
    expect(isExplainReportIntent('রিপোর্টটা বুঝিয়ে দিন, ব্যাখ্যা করুন')).toBe(true);
  });

  it('does not match unrelated questions', () => {
    expect(isExplainReportIntent('what is dengue')).toBe(false);
    expect(isExplainReportIntent('where can I get an NS1 test')).toBe(false);
  });
});
