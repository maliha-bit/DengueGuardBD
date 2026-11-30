"""Home-care guide content (UC15), ported 1:1 from the section/item keys and copy in
src/features/homecare/content.ts and src/locales/{en,bn}.json so the frontend's static
page and this endpoint never disagree about what the sections or dates are.
"""
from __future__ import annotations

from datetime import date

from app.schemas.homecare import HomeCareItem, HomeCareSection

_SOURCE = {"en": "DGHS / WHO", "bn": "DGHS / WHO"}
_REVIEWED_ON = date(2026, 10, 15)


def _section(
    key: str,
    title_en: str,
    title_bn: str,
    intro_en: str,
    intro_bn: str,
    items: list[tuple[str, str, str]],
) -> HomeCareSection:
    return HomeCareSection(
        key=key,
        title={"en": title_en, "bn": title_bn},
        intro={"en": intro_en, "bn": intro_bn},
        items=[HomeCareItem(key=k, text={"en": en, "bn": bn}) for k, en, bn in items],
        source=_SOURCE,
        reviewed_date=_REVIEWED_ON,
    )


HOME_CARE_SECTIONS: list[HomeCareSection] = [
    _section(
        "hydration",
        "Hydration",
        "তরল খাবার",
        "Drinking enough is the most important home treatment. Sip often through the day, "
        "even when not thirsty.",
        "পর্যাপ্ত তরল খাওয়াই বাড়িতে সবচেয়ে গুরুত্বপূর্ণ চিকিৎসা। পিপাসা না লাগলেও সারাদিন বারবার খান।",
        [
            (
                "ors",
                "ORS (oral saline), made exactly as the packet says",
                "খাবার স্যালাইন, প্যাকেটের নিয়ম মেনে বানানো",
            ),
            ("water", "Clean drinking water", "বিশুদ্ধ খাবার পানি"),
            ("coconut", "Coconut water", "ডাবের পানি"),
            ("soup", "Soup, dal water or rice water", "স্যুপ, ডালের পানি বা ভাতের মাড়"),
            ("juice", "Fresh fruit juice", "তাজা ফলের রস"),
        ],
    ),
    _section(
        "fever",
        "Fever relief",
        "জ্বর কমানো",
        "Use paracetamol only. It lowers fever and pain but does not cure dengue.",
        "শুধু প্যারাসিটামল খান। এটি জ্বর ও ব্যথা কমায়, তবে ডেঙ্গু সারায় না।",
        [
            (
                "paracetamol",
                "Paracetamol is the only safe medicine for dengue fever and pain.",
                "ডেঙ্গুর জ্বর ও ব্যথায় প্যারাসিটামলই একমাত্র নিরাপদ ওষুধ।",
            ),
            (
                "dose",
                "Never take more than the pack says. Adults: no more than 4 g (8 x 500 mg) a "
                "day. Children: dose by weight, ask a doctor.",
                "প্যাকেটে লেখা মাত্রার বেশি কখনো নয়। প্রাপ্তবয়স্ক: দিনে ৪ গ্রামের (৫০০ মি.গ্রা.-এর "
                "৮টি) বেশি নয়। শিশু: ওজন অনুযায়ী, ডাক্তারের পরামর্শ নিন।",
            ),
            (
                "sponge",
                "Sponge with normal-temperature water to cool down.",
                "স্বাভাবিক তাপমাত্রার পানি দিয়ে শরীর মুছে দিন।",
            ),
            ("rest", "Rest in bed under a mosquito net.", "মশারির নিচে বিছানায় বিশ্রাম নিন।"),
        ],
    ),
    _section(
        "avoid",
        "Medicines to avoid",
        "যে ওষুধ খাবেন না",
        "These painkillers can cause dangerous bleeding in dengue.",
        "ডেঙ্গুতে এই ব্যথানাশকগুলো বিপজ্জনক রক্তক্ষরণ ঘটাতে পারে।",
        [
            ("ibuprofen", "Ibuprofen", "আইবুপ্রোফেন"),
            ("aspirin", "Aspirin", "অ্যাসপিরিন"),
            (
                "otherNsaids",
                "Other NSAIDs such as diclofenac or naproxen",
                "অন্যান্য NSAID, যেমন ডাইক্লোফেনাক বা ন্যাপ্রোক্সেন",
            ),
            (
                "injections",
                "Injections, steroids or antibiotics unless a doctor prescribes them",
                "ডাক্তারের পরামর্শ ছাড়া ইনজেকশন, স্টেরয়েড বা অ্যান্টিবায়োটিক",
            ),
        ],
    ),
    _section(
        "warning",
        "Warning signs: go to hospital",
        "সতর্কতা লক্ষণ: হাসপাতালে যান",
        "Go to a hospital emergency straight away if you see any of these, especially when "
        "the fever goes down.",
        "এগুলোর কোনোটি দেখলে, বিশেষ করে জ্বর কমার সময়, সঙ্গে সঙ্গে হাসপাতালের জরুরি বিভাগে যান।",
        [
            ("bellyPain", "Severe belly pain", "পেটে তীব্র ব্যথা"),
            ("vomiting", "Vomiting again and again", "বারবার বমি"),
            ("bleeding", "Bleeding from gums or nose", "মাড়ি বা নাক দিয়ে রক্ত পড়া"),
            (
                "drowsiness",
                "Blood in vomit or stool, drowsiness or restlessness",
                "বমি বা পায়খানায় রক্ত, ঝিমুনি বা অস্থিরতা",
            ),
            ("coldSkin", "Cold, clammy hands and feet", "হাত-পা ঠান্ডা ও ভেজা ভেজা"),
            (
                "lowUrine",
                "Very little or no urine for 4 to 6 hours",
                "৪ থেকে ৬ ঘণ্টা খুব কম বা একেবারে প্রস্রাব না হওয়া",
            ),
        ],
    ),
    _section(
        "recovery",
        "Recovery signs",
        "সেরে ওঠার লক্ষণ",
        "Most people get better in about a week. Keep watching until all of these are true.",
        "বেশিরভাগ মানুষ প্রায় এক সপ্তাহে সেরে ওঠেন। এগুলো সব না হওয়া পর্যন্ত নজর রাখুন।",
        [
            ("noFever", "No fever for 2 days without paracetamol", "প্যারাসিটামল ছাড়া ২ দিন জ্বর নেই"),
            ("appetite", "Appetite is coming back", "খাওয়ার রুচি ফিরছে"),
            ("urine", "Passing urine normally", "স্বাভাবিক প্রস্রাব হচ্ছে"),
            ("energy", "Feeling stronger each day", "প্রতিদিন শক্তি বাড়ছে"),
        ],
    ),
]


def get_homecare_sections() -> list[HomeCareSection]:
    return HOME_CARE_SECTIONS
