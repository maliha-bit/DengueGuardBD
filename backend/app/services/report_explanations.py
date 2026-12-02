"""Rule-based, bilingual lab-report explanations (FR45/FR46). Never names a medicine or a
dose and never diagnoses: every normal explanation ends with a "see a doctor" disclaimer,
and an urgent explanation replaces the normal one entirely when a danger threshold is hit.
"""
from app.models.enums import (
    REPORT_VALUE_CATEGORY,
    Disease,
    RangeStatus,
    ReportValueType,
)
from app.models.lab_reports import LabReport
from app.schemas.lab_reports import ReportExplanationRead, ReportExplanationSection
from app.services.danger_thresholds import check_danger

DISCLAIMER = {
    "en": "This is not a diagnosis. Please show this report to a doctor.",
    "bn": "এটি কোনো রোগ নির্ণয় নয়। অনুগ্রহ করে এই রিপোর্ট একজন ডাক্তারকে দেখান।",
}

URGENT_MESSAGE = {
    "en": "One or more of your results needs urgent attention. Go to a hospital now.",
    "bn": "আপনার রিপোর্টের ফলাফলে জরুরি মনোযোগ দরকার। এখনই হাসপাতালে যান।",
}

TEST_INFO: dict[ReportValueType, dict[str, str]] = {
    ReportValueType.platelet_count: {
        "en": "Platelets help your blood clot.",
        "bn": "প্লাটিলেট আপনার রক্ত জমাট বাঁধতে সাহায্য করে।",
    },
    ReportValueType.haematocrit: {
        "en": "Haematocrit shows how concentrated your blood is.",
        "bn": "হেমাটোক্রিট দেখায় আপনার রক্ত কতটা ঘন।",
    },
    ReportValueType.wbc: {
        "en": "White blood cells help your body fight infection.",
        "bn": "শ্বেত রক্তকণিকা শরীরকে সংক্রমণের বিরুদ্ধে লড়তে সাহায্য করে।",
    },
    ReportValueType.haemoglobin: {
        "en": "Haemoglobin carries oxygen in your blood.",
        "bn": "হিমোগ্লোবিন আপনার রক্তে অক্সিজেন বহন করে।",
    },
    ReportValueType.alt: {
        "en": "ALT is a liver enzyme that checks for liver stress.",
        "bn": "ALT একটি লিভার এনজাইম, যা লিভারের উপর চাপ পরীক্ষা করে।",
    },
    ReportValueType.ast: {
        "en": "AST is a liver enzyme that checks for liver stress.",
        "bn": "AST একটি লিভার এনজাইম, যা লিভারের উপর চাপ পরীক্ষা করে।",
    },
    ReportValueType.bilirubin: {
        "en": "Bilirubin shows how well your liver is clearing waste.",
        "bn": "বিলিরুবিন দেখায় আপনার লিভার কতটা ভালোভাবে বর্জ্য পরিষ্কার করছে।",
    },
    ReportValueType.creatinine: {
        "en": "Creatinine shows how well your kidneys filter waste.",
        "bn": "ক্রিয়েটিনিন দেখায় আপনার কিডনি কতটা ভালোভাবে বর্জ্য ছাঁকছে।",
    },
    ReportValueType.urea: {
        "en": "Urea is another marker of how well your kidneys are working.",
        "bn": "ইউরিয়া আপনার কিডনি কতটা ভালোভাবে কাজ করছে তার আরেকটি মাপকাঠি।",
    },
}

STATUS_TEXT = {
    RangeStatus.within: {"en": "is within the normal range.", "bn": "স্বাভাবিক সীমার মধ্যে আছে।"},
    RangeStatus.above: {"en": "is above the normal range.", "bn": "স্বাভাবিক সীমার উপরে আছে।"},
    RangeStatus.below: {"en": "is below the normal range.", "bn": "স্বাভাবিক সীমার নিচে আছে।"},
}

_DENGUE_GUIDANCE = {
    "en": (
        "Rest and keep drinking fluids often, even when not thirsty. Watch for warning "
        "signs: severe belly pain, repeated vomiting, bleeding, drowsiness, cold clammy "
        "skin or very little urine, and go to a hospital straight away if any appear."
    ),
    "bn": (
        "বিশ্রাম নিন এবং পিপাসা না লাগলেও বারবার তরল খান। সতর্কতা লক্ষণের দিকে নজর রাখুন: "
        "পেটে তীব্র ব্যথা, বারবার বমি, রক্তক্ষরণ, ঝিমুনি, ঠান্ডা ভেজা ত্বক বা খুব কম প্রস্রাব — "
        "এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালে যান।"
    ),
}
_CHIKUNGUNYA_GUIDANCE = {
    "en": (
        "Rest the affected joints and keep drinking fluids. Watch for warning signs: "
        "joint pain so severe you cannot move, high fever that will not come down, a "
        "spreading rash, or confusion, and go to a hospital straight away if any appear."
    ),
    "bn": (
        "ব্যথাযুক্ত গিরাগুলো বিশ্রাম দিন এবং তরল খেতে থাকুন। সতর্কতা লক্ষণের দিকে নজর রাখুন: "
        "এত তীব্র গিরার ব্যথা যে নড়তে পারছেন না, না কমা উচ্চ জ্বর, ছড়িয়ে পড়া র‍্যাশ, বা "
        "বিভ্রান্তি — এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালে যান।"
    ),
}
_MALARIA_GUIDANCE = {
    "en": (
        "Rest and keep drinking fluids while you recover. Watch for warning signs: "
        "repeated chills with very high fever, confusion or fits, or very little urine "
        "for several hours, and go to a hospital straight away if any appear."
    ),
    "bn": (
        "সুস্থ হওয়ার সময় বিশ্রাম নিন এবং তরল খেতে থাকুন। সতর্কতা লক্ষণের দিকে নজর রাখুন: "
        "বারবার কাঁপুনির সঙ্গে খুব উচ্চ জ্বর, বিভ্রান্তি বা খিঁচুনি, বা কয়েক ঘণ্টা খুব কম "
        "প্রস্রাব — এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালে যান।"
    ),
}
_NO_DISEASE_GUIDANCE = {
    "en": (
        "Rest and keep drinking fluids. Watch for any symptom that suddenly gets much "
        "worse, and go to a hospital straight away if that happens."
    ),
    "bn": (
        "বিশ্রাম নিন এবং তরল খেতে থাকুন। কোনো লক্ষণ হঠাৎ অনেক বেড়ে গেলে সতর্ক থাকুন, এবং "
        "তা হলে সঙ্গে সঙ্গে হাসপাতালে যান।"
    ),
}

GUIDANCE_BY_DISEASE: dict[Disease | None, dict[str, str]] = {
    Disease.dengue: _DENGUE_GUIDANCE,
    Disease.chikungunya: _CHIKUNGUNYA_GUIDANCE,
    Disease.malaria: _MALARIA_GUIDANCE,
    None: _NO_DISEASE_GUIDANCE,
}


def _status(value: float, low: float, high: float) -> RangeStatus:
    if value > high:
        return RangeStatus.above
    if value < low:
        return RangeStatus.below
    return RangeStatus.within


def build_explanation(
    report: LabReport,
    previous: dict[ReportValueType, float],
    disease: Disease | None,
) -> ReportExplanationRead:
    if check_danger(report, previous):
        return ReportExplanationRead(
            report_id=report.id or "",
            urgent=True,
            urgent_message=URGENT_MESSAGE,
            sections=[],
            guidance=None,
            disclaimer=DISCLAIMER,
        )

    sections: list[ReportExplanationSection] = []
    for value in report.values:
        status = _status(value.value, value.normal_range_low, value.normal_range_high)
        previous_value = previous.get(value.test_type)
        change = None if previous_value is None else value.value - previous_value
        info = TEST_INFO[value.test_type]
        status_text = STATUS_TEXT[status]
        sections.append(
            ReportExplanationSection(
                test_type=value.test_type,
                category=REPORT_VALUE_CATEGORY[value.test_type],
                status=status,
                change_from_previous=change,
                text={
                    "en": f"{info['en']} Your result {status_text['en']}",
                    "bn": f"{info['bn']} আপনার ফলাফল {status_text['bn']}",
                },
            )
        )

    return ReportExplanationRead(
        report_id=report.id or "",
        urgent=False,
        urgent_message=None,
        sections=sections,
        guidance=GUIDANCE_BY_DISEASE[disease],
        disclaimer=DISCLAIMER,
    )
