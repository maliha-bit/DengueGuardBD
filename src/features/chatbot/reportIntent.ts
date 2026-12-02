/** "Explain my latest report" intent (FR45/FR46 chatbot surface), checked the same way as
 * red flags: normalised, case-insensitive, English and Bangla. */
import { normalizeForMatch } from '@/lib/language';

const PATTERNS = [/explain.*report/i, /report.*explain/i, /রিপোর্ট.*ব্যাখ্যা/, /ব্যাখ্যা.*রিপোর্ট/];

export function isExplainReportIntent(text: string): boolean {
  const normalized = normalizeForMatch(text);
  return PATTERNS.some((pattern) => pattern.test(normalized));
}
