/** Frontend port of backend/app/services/danger_thresholds.py and report_explanations.py,
 * used by the chatbot's "Explain my latest report" in mock mode (GitHub Pages has no
 * backend). Thresholds and copy must stay numerically/behaviourally consistent with the
 * backend — see Review Focus item 5 in the Day 3 plan. Never names a medicine or a dose,
 * never diagnoses, and always ends in the doctor disclaimer. The five threshold numbers are
 * a first-pass safety net and must be reviewed and confirmed by a licensed doctor before
 * being relied on for real patient-safety decisions. */
import type {
  Disease,
  LabReport,
  LocalizedText,
  ReportExplanation,
  ReportExplanationSection,
  ReportValueCategory,
  ReportValueType,
} from '@/api/types';
import { REPORT_VALUE_CATEGORY } from './reportTrends';

export const PLATELET_CRITICAL_LOW = 20_000;
export const PLATELET_DROP_RATIO = 0.5;
export const HAEMATOCRIT_RISE_RATIO = 0.2;
export const LIVER_ENZYME_CRITICAL = 1000;
export const CREATININE_CRITICAL = 2.0;

type DangerFlag = 'platelet_low' | 'platelet_drop' | 'haematocrit_rise' | 'liver_enzyme_high' | 'creatinine_high';

/** Most recent value per test type from reports earlier than `before` (sparse lookup — a
 * report that doesn't measure a type is skipped for that type, same rule as reportTrends.ts). */
export function previousValues(
  reports: LabReport[],
  before: LabReport,
): Partial<Record<ReportValueType, number>> {
  const earlier = reports
    .filter((r) => r.reportId !== before.reportId && r.testDate < before.testDate)
    .sort((a, b) => a.testDate.localeCompare(b.testDate));
  const result: Partial<Record<ReportValueType, number>> = {};
  for (const r of earlier) {
    for (const v of r.values) result[v.testType] = v.value;
  }
  return result;
}

export function checkDanger(
  report: LabReport,
  previous: Partial<Record<ReportValueType, number>>,
): DangerFlag[] {
  const flags: DangerFlag[] = [];
  const byType: Partial<Record<ReportValueType, number>> = {};
  for (const v of report.values) byType[v.testType] = v.value;

  const platelet = byType.platelet_count;
  if (platelet !== undefined) {
    if (platelet < PLATELET_CRITICAL_LOW) flags.push('platelet_low');
    const prevPlatelet = previous.platelet_count;
    if (prevPlatelet && prevPlatelet > 0 && platelet <= prevPlatelet * (1 - PLATELET_DROP_RATIO)) {
      flags.push('platelet_drop');
    }
  }

  const haematocrit = byType.haematocrit;
  if (haematocrit !== undefined) {
    const prevHaematocrit = previous.haematocrit;
    if (
      prevHaematocrit &&
      prevHaematocrit > 0 &&
      haematocrit >= prevHaematocrit * (1 + HAEMATOCRIT_RISE_RATIO)
    ) {
      flags.push('haematocrit_rise');
    }
  }

  if ((byType.alt ?? 0) >= LIVER_ENZYME_CRITICAL || (byType.ast ?? 0) >= LIVER_ENZYME_CRITICAL) {
    flags.push('liver_enzyme_high');
  }

  if ((byType.creatinine ?? 0) > CREATININE_CRITICAL) {
    flags.push('creatinine_high');
  }

  return flags;
}

const DISCLAIMER: LocalizedText = {
  en: 'This is not a diagnosis. Please show this report to a doctor.',
  bn: 'এটি কোনো রোগ নির্ণয় নয়। অনুগ্রহ করে এই রিপোর্ট একজন ডাক্তারকে দেখান।',
};

const URGENT_MESSAGE: LocalizedText = {
  en: 'One or more of your results needs urgent attention. Go to a hospital now.',
  bn: 'আপনার রিপোর্টের ফলাফলে জরুরি মনোযোগ দরকার। এখনই হাসপাতালে যান।',
};

const TEST_INFO: Record<ReportValueType, LocalizedText> = {
  platelet_count: { en: 'Platelets help your blood clot.', bn: 'প্লাটিলেট আপনার রক্ত জমাট বাঁধতে সাহায্য করে।' },
  haematocrit: { en: 'Haematocrit shows how concentrated your blood is.', bn: 'হেমাটোক্রিট দেখায় আপনার রক্ত কতটা ঘন।' },
  wbc: { en: 'White blood cells help your body fight infection.', bn: 'শ্বেত রক্তকণিকা শরীরকে সংক্রমণের বিরুদ্ধে লড়তে সাহায্য করে।' },
  haemoglobin: { en: 'Haemoglobin carries oxygen in your blood.', bn: 'হিমোগ্লোবিন আপনার রক্তে অক্সিজেন বহন করে।' },
  alt: { en: 'ALT is a liver enzyme that checks for liver stress.', bn: 'ALT একটি লিভার এনজাইম, যা লিভারের উপর চাপ পরীক্ষা করে।' },
  ast: { en: 'AST is a liver enzyme that checks for liver stress.', bn: 'AST একটি লিভার এনজাইম, যা লিভারের উপর চাপ পরীক্ষা করে।' },
  bilirubin: { en: 'Bilirubin shows how well your liver is clearing waste.', bn: 'বিলিরুবিন দেখায় আপনার লিভার কতটা ভালোভাবে বর্জ্য পরিষ্কার করছে।' },
  creatinine: { en: 'Creatinine shows how well your kidneys filter waste.', bn: 'ক্রিয়েটিনিন দেখায় আপনার কিডনি কতটা ভালোভাবে বর্জ্য ছাঁকছে।' },
  urea: { en: 'Urea is another marker of how well your kidneys are working.', bn: 'ইউরিয়া আপনার কিডনি কতটা ভালোভাবে কাজ করছে তার আরেকটি মাপকাঠি।' },
};

const STATUS_TEXT: Record<'within' | 'above' | 'below', LocalizedText> = {
  within: { en: 'is within the normal range.', bn: 'স্বাভাবিক সীমার মধ্যে আছে।' },
  above: { en: 'is above the normal range.', bn: 'স্বাভাবিক সীমার উপরে আছে।' },
  below: { en: 'is below the normal range.', bn: 'স্বাভাবিক সীমার নিচে আছে।' },
};

const GUIDANCE_BY_DISEASE: Record<Disease | 'none', LocalizedText> = {
  dengue: {
    en: 'Rest and keep drinking fluids often, even when not thirsty. Watch for warning signs: severe belly pain, repeated vomiting, bleeding, drowsiness, cold clammy skin or very little urine, and go to a hospital straight away if any appear.',
    bn: 'বিশ্রাম নিন এবং পিপাসা না লাগলেও বারবার তরল খান। সতর্কতা লক্ষণের দিকে নজর রাখুন: পেটে তীব্র ব্যথা, বারবার বমি, রক্তক্ষরণ, ঝিমুনি, ঠান্ডা ভেজা ত্বক বা খুব কম প্রস্রাব — এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালে যান।',
  },
  chikungunya: {
    en: 'Rest the affected joints and keep drinking fluids. Watch for warning signs: joint pain so severe you cannot move, high fever that will not come down, a spreading rash, or confusion, and go to a hospital straight away if any appear.',
    bn: 'ব্যথাযুক্ত গিরাগুলো বিশ্রাম দিন এবং তরল খেতে থাকুন। সতর্কতা লক্ষণের দিকে নজর রাখুন: এত তীব্র গিরার ব্যথা যে নড়তে পারছেন না, না কমা উচ্চ জ্বর, ছড়িয়ে পড়া র‍্যাশ, বা বিভ্রান্তি — এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালে যান।',
  },
  malaria: {
    en: 'Rest and keep drinking fluids while you recover. Watch for warning signs: repeated chills with very high fever, confusion or fits, or very little urine for several hours, and go to a hospital straight away if any appear.',
    bn: 'সুস্থ হওয়ার সময় বিশ্রাম নিন এবং তরল খেতে থাকুন। সতর্কতা লক্ষণের দিকে নজর রাখুন: বারবার কাঁপুনির সঙ্গে খুব উচ্চ জ্বর, বিভ্রান্তি বা খিঁচুনি, বা কয়েক ঘণ্টা খুব কম প্রস্রাব — এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালে যান।',
  },
  none: {
    en: 'Rest and keep drinking fluids. Watch for any symptom that suddenly gets much worse, and go to a hospital straight away if that happens.',
    bn: 'বিশ্রাম নিন এবং তরল খেতে থাকুন। কোনো লক্ষণ হঠাৎ অনেক বেড়ে গেলে সতর্ক থাকুন, এবং তা হলে সঙ্গে সঙ্গে হাসপাতালে যান।',
  },
};

function statusOf(value: number, low: number, high: number): 'within' | 'above' | 'below' {
  if (value > high) return 'above';
  if (value < low) return 'below';
  return 'within';
}

export function buildReportExplanation(
  reports: LabReport[],
  reportId: string,
  disease: Disease | null,
): ReportExplanation {
  const report = reports.find((r) => r.reportId === reportId);
  if (!report) throw new Error('NOT_FOUND');

  const previous = previousValues(reports, report);
  const flags = checkDanger(report, previous);
  if (flags.length > 0) {
    return {
      reportId: report.reportId,
      urgent: true,
      urgentMessage: URGENT_MESSAGE,
      sections: [],
      guidance: null,
      disclaimer: DISCLAIMER,
    };
  }

  const sections: ReportExplanationSection[] = report.values.map((v) => {
    const status = statusOf(v.value, v.normalRangeLow, v.normalRangeHigh);
    const previousValue = previous[v.testType];
    const changeFromPrevious = previousValue === undefined ? null : v.value - previousValue;
    const category: ReportValueCategory = REPORT_VALUE_CATEGORY[v.testType];
    return {
      testType: v.testType,
      category,
      status,
      changeFromPrevious,
      text: {
        en: `${TEST_INFO[v.testType].en} Your result ${STATUS_TEXT[status].en}`,
        bn: `${TEST_INFO[v.testType].bn} আপনার ফলাফল ${STATUS_TEXT[status].bn}`,
      },
    };
  });

  return {
    reportId: report.reportId,
    urgent: false,
    urgentMessage: null,
    sections,
    guidance: GUIDANCE_BY_DISEASE[disease ?? 'none'],
    disclaimer: DISCLAIMER,
  };
}
