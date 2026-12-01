"""Home-care guide content (UC15), ported 1:1 from the section/item keys and copy in
src/features/homecare/content.ts and src/locales/{en,bn}.json so the frontend's static
page and this endpoint never disagree about what the sections or dates are.
"""
from __future__ import annotations

from datetime import date

from app.models.enums import Disease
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


DENGUE_HOME_CARE_SECTIONS: list[HomeCareSection] = [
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


CHIKUNGUNYA_HOME_CARE_SECTIONS: list[HomeCareSection] = [
    _section(
        "hydration",
        "Hydration",
        "তরল খাবার",
        "Drink enough fluids and rest. This does not cure chikungunya but helps you recover.",
        "পর্যাপ্ত তরল পান করুন ও বিশ্রাম নিন। এটি চিকুনগুনিয়া সারায় না, তবে সুস্থ হতে সাহায্য করে।",
        [
            (
                "ors",
                "ORS (oral saline), made exactly as the packet says",
                "খাবার স্যালাইন, প্যাকেটের নিয়ম মেনে বানানো",
            ),
            ("water", "Clean drinking water", "বিশুদ্ধ খাবার পানি"),
            ("coconut", "Coconut water", "ডাবের পানি"),
            ("juice", "Fresh fruit juice", "তাজা ফলের রস"),
        ],
    ),
    _section(
        "fever",
        "Fever and joint pain relief",
        "জ্বর ও গিরায় ব্যথা কমানো",
        "Use paracetamol only for fever and joint pain until a doctor says otherwise.",
        "ডাক্তার অন্য কিছু না বলা পর্যন্ত জ্বর ও গিরার ব্যথায় শুধু প্যারাসিটামল খান।",
        [
            (
                "paracetamol",
                "Paracetamol is the safest medicine for fever and joint pain in the first "
                "days of illness.",
                "অসুস্থতার প্রথম দিনগুলোতে জ্বর ও গিরার ব্যথায় প্যারাসিটামলই সবচেয়ে নিরাপদ ওষুধ।",
            ),
            (
                "rest",
                "Rest the affected joints and elevate them if swollen.",
                "ব্যথাযুক্ত গিরাগুলো বিশ্রাম দিন, ফোলা থাকলে উঁচু করে রাখুন।",
            ),
            (
                "compress",
                "A cool compress can ease joint swelling and pain.",
                "ঠান্ডা সেঁক গিরার ফোলা ও ব্যথা কমাতে সাহায্য করতে পারে।",
            ),
        ],
    ),
    _section(
        "avoid",
        "Medicines to avoid",
        "যে ওষুধ খাবেন না",
        "Avoid these until a doctor has ruled out dengue, since early chikungunya and dengue "
        "look alike and these painkillers can cause dangerous bleeding in dengue.",
        "ডাক্তার ডেঙ্গু বাতিল না করা পর্যন্ত এগুলো এড়িয়ে চলুন, কারণ শুরুতে চিকুনগুনিয়া ও ডেঙ্গু একই "
        "রকম দেখায় এবং এই ব্যথানাশকগুলো ডেঙ্গুতে বিপজ্জনক রক্তক্ষরণ ঘটাতে পারে।",
        [
            ("ibuprofen", "Ibuprofen", "আইবুপ্রোফেন"),
            ("aspirin", "Aspirin", "অ্যাসপিরিন"),
            (
                "otherNsaids",
                "Other NSAIDs such as diclofenac or naproxen",
                "অন্যান্য NSAID, যেমন ডাইক্লোফেনাক বা ন্যাপ্রোক্সেন",
            ),
        ],
    ),
    _section(
        "warning",
        "Warning signs: go to hospital",
        "সতর্কতা লক্ষণ: হাসপাতালে যান",
        "Go to a hospital emergency straight away if you see any of these.",
        "এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালের জরুরি বিভাগে যান।",
        [
            (
                "highFever",
                "High fever that does not come down with paracetamol",
                "প্যারাসিটামলেও না কমা উচ্চ জ্বর",
            ),
            (
                "severeJointPain",
                "Joint pain so severe the person cannot move or walk",
                "এত তীব্র গিরার ব্যথা যে নড়াচড়া বা হাঁটা যাচ্ছে না",
            ),
            (
                "rash",
                "A spreading rash with blistering or bleeding",
                "ছড়িয়ে পড়া ফুসকুড়ি, যার সঙ্গে ফোসকা বা রক্তক্ষরণ আছে",
            ),
            (
                "confusion",
                "Confusion or difficulty staying awake",
                "বিভ্রান্তি বা জেগে থাকতে অসুবিধা",
            ),
        ],
    ),
    _section(
        "recovery",
        "Recovery signs",
        "সেরে ওঠার লক্ষণ",
        "Fever usually settles in about a week; joint pain can take longer. Keep watching "
        "until these are true.",
        "জ্বর সাধারণত প্রায় এক সপ্তাহে কমে যায়; গিরার ব্যথা কমতে বেশি সময় লাগতে পারে। এগুলো না হওয়া "
        "পর্যন্ত নজর রাখুন।",
        [
            ("noFever", "No fever for 2 days without paracetamol", "প্যারাসিটামল ছাড়া ২ দিন জ্বর নেই"),
            ("jointsEasing", "Joint pain and swelling are easing", "গিরার ব্যথা ও ফোলা কমে আসছে"),
            ("energy", "Feeling stronger each day", "প্রতিদিন শক্তি বাড়ছে"),
        ],
    ),
]

MALARIA_HOME_CARE_SECTIONS: list[HomeCareSection] = [
    _section(
        "hydration",
        "Hydration",
        "তরল খাবার",
        "Drink enough fluids while you recover and complete your malaria treatment.",
        "সুস্থ হওয়ার সময় এবং ম্যালেরিয়ার চিকিৎসা সম্পূর্ণ করার সময় পর্যাপ্ত তরল পান করুন।",
        [
            (
                "ors",
                "ORS (oral saline), made exactly as the packet says",
                "খাবার স্যালাইন, প্যাকেটের নিয়ম মেনে বানানো",
            ),
            ("water", "Clean drinking water", "বিশুদ্ধ খাবার পানি"),
            ("juice", "Fresh fruit juice", "তাজা ফলের রস"),
            ("soup", "Soup, dal water or rice water", "স্যুপ, ডালের পানি বা ভাতের মাড়"),
        ],
    ),
    _section(
        "fever",
        "Fever and chills relief",
        "জ্বর ও কাঁপুনি কমানো",
        "Use paracetamol for fever and complete the full course of antimalarial medicine a "
        "doctor prescribes.",
        "জ্বরের জন্য প্যারাসিটামল খান এবং ডাক্তারের দেওয়া অ্যান্টিম্যালেরিয়াল ওষুধের সম্পূর্ণ কোর্স শেষ করুন।",
        [
            (
                "paracetamol",
                "Paracetamol helps with fever and body ache.",
                "প্যারাসিটামল জ্বর ও শরীর ব্যথায় সাহায্য করে।",
            ),
            (
                "fullCourse",
                "Finish every dose of the prescribed antimalarial, even after you feel better.",
                "ভালো লাগলেও ডাক্তারের দেওয়া অ্যান্টিম্যালেরিয়াল ওষুধের প্রতিটি মাত্রা শেষ করুন।",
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
        "What to avoid",
        "যা এড়িয়ে চলবেন",
        "Do not stop or skip doses of antimalarial medicine, and avoid self-medicating.",
        "অ্যান্টিম্যালেরিয়াল ওষুধ বন্ধ বা মাত্রা বাদ দেবেন না, এবং নিজে নিজে ওষুধ খাবেন না।",
        [
            (
                "stoppingEarly",
                "Stopping antimalarial medicine early, even if you feel better",
                "ভালো লাগলেও অ্যান্টিম্যালেরিয়াল ওষুধ আগেভাগে বন্ধ করা",
            ),
            (
                "selfMedicating",
                "Taking leftover or someone else's antimalarial medicine without a test",
                "পরীক্ষা না করিয়ে অবশিষ্ট বা অন্য কারও অ্যান্টিম্যালেরিয়াল ওষুধ খাওয়া",
            ),
            (
                "unprescribedInjections",
                "Injections or IV fluids unless a doctor prescribes them",
                "ডাক্তারের পরামর্শ ছাড়া ইনজেকশন বা শিরায় তরল",
            ),
        ],
    ),
    _section(
        "warning",
        "Warning signs: go to hospital",
        "সতর্কতা লক্ষণ: হাসপাতালে যান",
        "Go to a hospital emergency straight away if you see any of these — severe malaria "
        "can worsen quickly.",
        "এগুলোর কোনোটি দেখলে সঙ্গে সঙ্গে হাসপাতালের জরুরি বিভাগে যান — তীব্র ম্যালেরিয়া দ্রুত খারাপ হতে পারে।",
        [
            (
                "chillsAndHighFever",
                "Repeated chills with very high fever that does not settle",
                "বারবার কাঁপুনির সঙ্গে খুব উচ্চ জ্বর যা কমছে না",
            ),
            (
                "confusion",
                "Confusion, fits, or difficulty staying awake",
                "বিভ্রান্তি, খিঁচুনি, বা জেগে থাকতে অসুবিধা",
            ),
            (
                "veryLittleUrine",
                "Very little or no urine for 4 to 6 hours",
                "৪ থেকে ৬ ঘণ্টা খুব কম বা একেবারে প্রস্রাব না হওয়া",
            ),
            (
                "recentTravel",
                "Recent travel to Bandarban, Rangamati or Khagrachari with ongoing fever",
                "বান্দরবান, রাঙ্গামাটি বা খাগড়াছড়িতে সাম্প্রতিক ভ্রমণ এবং চলমান জ্বর",
            ),
        ],
    ),
    _section(
        "recovery",
        "Recovery signs",
        "সেরে ওঠার লক্ষণ",
        "Most people recover within a few days of starting treatment. Keep watching until "
        "these are true.",
        "চিকিৎসা শুরুর কয়েক দিনের মধ্যে অধিকাংশ মানুষ সেরে ওঠেন। এগুলো না হওয়া পর্যন্ত নজর রাখুন।",
        [
            ("noFever", "No fever for 2 days without paracetamol", "প্যারাসিটামল ছাড়া ২ দিন জ্বর নেই"),
            ("appetite", "Appetite is coming back", "খাওয়ার রুচি ফিরছে"),
            ("energy", "Feeling stronger each day", "প্রতিদিন শক্তি বাড়ছে"),
        ],
    ),
]

HOME_CARE_SECTIONS_BY_DISEASE: dict[Disease, list[HomeCareSection]] = {
    Disease.dengue: DENGUE_HOME_CARE_SECTIONS,
    Disease.chikungunya: CHIKUNGUNYA_HOME_CARE_SECTIONS,
    Disease.malaria: MALARIA_HOME_CARE_SECTIONS,
}


def get_homecare_sections(disease: Disease = Disease.dengue) -> list[HomeCareSection]:
    return HOME_CARE_SECTIONS_BY_DISEASE[disease]
