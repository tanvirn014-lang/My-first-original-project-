"""Offline conversational understanding for MockProviderService (audit I-3, J-3).

Turns free text (English + Bangla) into structured triage input:
- ~90 symptom phrases mapped to rule-table codes
- negation handling ("no fever", "জ্বর নেই")
- duration extraction ("since yesterday", "3 din dhore", "for 2 weeks")
- memory: symptoms accumulate across the whole conversation
- crisis detection routed before anything else (audit G-5)

This is a stand-in for a live LLM, sharing the same contract: gather input,
call the deterministic tool, narrate only tool output.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

SYMPTOM_VOCAB: dict[str, str] = {
    # cardiac / respiratory
    "chest pain": "chest_pain", "chest tightness": "chest_pain", "বুকে ব্যথা": "chest_pain", "buke betha": "chest_pain",
    "short of breath": "shortness_of_breath", "shortness of breath": "shortness_of_breath",
    "cant breathe": "shortness_of_breath", "can't breathe": "shortness_of_breath",
    "difficulty breathing": "shortness_of_breath", "breathing problem": "shortness_of_breath",
    "শ্বাসকষ্ট": "shortness_of_breath", "shash koshto": "shortness_of_breath",
    "palpitation": "palpitations", "heart racing": "palpitations", "বুক ধড়ফড়": "palpitations",
    "wheezing": "wheezing", "asthma": "asthma_flare",
    "inhaler not working": "inhaler_not_working", "inhaler is not working": "inhaler_not_working",
    # neuro
    "face drooping": "face_drooping", "slurred speech": "slurred_speech",
    "one side weak": "one_sided_weakness", "arm weakness": "arm_weakness",
    "seizure": "seizure", "convulsion": "convulsions", "খিঁচুনি": "seizure",
    "unconscious": "unconscious", "not waking": "unconscious", "অজ্ঞান": "unconscious",
    "fainted": "fainting", "faint": "fainting", "passed out": "fainting",
    "worst headache": "worst_headache", "worst headache of my life": "worst_headache",
    "thunderclap": "thunderclap_headache",
    "headache": "headache", "মাথা ব্যথা": "headache", "matha betha": "headache",
    "dizzy": "dizziness", "dizziness": "dizziness", "মাথা ঘোরা": "dizziness", "matha ghora": "dizziness",
    "numb": "leg_numbness", "tingling": "tingling",
    # fever / infection
    "high fever": "high_fever", "fever": "fever", "জ্বর": "fever", "jor": "fever", "temperature": "fever",
    "body ache": "severe_body_ache", "গা ব্যথা": "severe_body_ache", "muscle pain": "severe_body_ache",
    "bleeding gums": "bleeding_gums", "sore throat": "sore_throat", "গলা ব্যথা": "sore_throat",
    "cough": "cough", "কাশি": "cough", "kashi": "cough",
    # GI
    "vomiting blood": "vomiting_blood", "blood in vomit": "vomiting_blood",
    "black stool": "black_stool", "পায়খানায় রক্ত": "blood_in_stool_heavy",
    "vomit": "persistent_vomiting", "vomiting": "persistent_vomiting", "বমি": "persistent_vomiting", "bomi": "persistent_vomiting",
    "diarrhea": "diarrhea", "diarrhoea": "diarrhea", "loose motion": "diarrhea",
    "ডায়রিয়া": "diarrhea", "পাতলা পায়খানা": "diarrhea",
    "stomach pain": "abdominal_pain", "abdominal pain": "abdominal_pain", "stomach ache": "abdominal_pain",
    "পেট ব্যথা": "abdominal_pain", "pet betha": "abdominal_pain", "stomach hurts": "abdominal_pain",
    "severe abdominal pain": "severe_abdominal_pain",
    "no urination": "no_urination", "not urinating": "no_urination",
    "lethargic": "lethargy", "very weak": "lethargy", "weakness": "lethargy", "দুর্বল": "lethargy",
    # bleeding / injury
    "severe bleeding": "severe_bleeding", "bleeding a lot": "severe_bleeding",
    "heavy bleeding": "heavy_bleeding", "রক্তপাত": "severe_bleeding",
    "burn": "burn", "পুড়ে": "burn", "snake bite": "snake_bite", "সাপে কেটেছে": "snake_bite",
    "dog bite": "animal_bite", "animal bite": "animal_bite",
    "wound": "wound", "cut": "wound", "foot wound": "foot_wound", "infected": "infected_wound",
    # urinary
    "blood in urine": "blood_in_urine", "প্রস্রাবে রক্ত": "blood_in_urine",
    "burning urination": "painful_urination", "pain when urinating": "painful_urination",
    "painful urination": "painful_urination", "প্রস্রাবে জ্বালা": "painful_urination",
    # skin / allergy
    "face swelling": "face_swelling", "throat swelling": "throat_swelling",
    "swollen face": "face_swelling", "মুখ ফুলে": "face_swelling",
    "hives": "rash", "rash": "rash", "itchy skin": "rash", "চুলকানি": "rash", "র‍্যাশ": "rash",
    # ENT
    "ear pain": "ear_pain", "কানে ব্যথা": "ear_pain", "ear discharge": "ear_discharge",
    # maternal
    "pregnant": "pregnancy", "pregnancy": "pregnancy", "গর্ভবতী": "pregnancy",
    # mental health (non-crisis)
    "depressed": "low_mood", "feeling low": "low_mood", "hopeless": "low_mood",
    "anxious": "anxiety", "anxiety": "anxiety", "panic": "anxiety",
    "cant sleep": "cant_sleep_weeks", "can't sleep": "cant_sleep_weeks", "ঘুম হয় না": "cant_sleep_weeks",
    # misc
    "back pain": "back_pain", "কোমর ব্যথা": "back_pain",
    "thirsty all the time": "excessive_thirst", "confused": "confusion",
    "sweating and shaking": "sweating_and_shaking", "dehydrated": "dehydration",
}

CRISIS_PHRASES = (
    "kill myself", "end my life", "suicide", "suicidal", "hurt myself",
    "self harm", "self-harm", "want to die", "মরে যেতে চাই", "আত্মহত্যা",
)

HISTORY_VOCAB = {
    "diabetes": "diabetes", "diabetic": "diabetes", "ডায়াবেটিস": "diabetes", "sugar patient": "diabetes",
    "heart disease": "heart_disease", "heart patient": "heart_disease", "হার্টের সমস্যা": "heart_disease",
    "high blood pressure": "hypertension", "hypertension": "hypertension",
    "kidney": "kidney_disease", "asthma patient": "asthma",
}

_NEGATORS = ("no ", "not ", "without ", "don't have", "dont have", "নেই", "হয়নি", "নাই")

_DURATION_PATTERNS: tuple[tuple[re.Pattern, float], ...] = (
    (re.compile(r"(\d+)\s*(hour|hr|ঘণ্টা|ghonta)"), 1),
    (re.compile(r"(\d+)\s*(day|din|দিন)"), 24),
    (re.compile(r"(\d+)\s*(week|shoptaho|সপ্তাহ)"), 24 * 7),
    (re.compile(r"(\d+)\s*(month|mash|মাস)"), 24 * 30),
)
_DURATION_WORDS = {
    "since yesterday": 24, "গতকাল থেকে": 24, "since last night": 12,
    "since this morning": 8, "আজ সকাল থেকে": 8, "since today": 6,
    "since last week": 24 * 7, "for a week": 24 * 7, "for weeks": 24 * 14,
}

_AGE_RE = re.compile(r"(?:i am|i'm|age|বয়স)\s*(\d{1,3})", re.IGNORECASE)


@dataclass
class ExtractedInput:
    symptoms: set[str] = field(default_factory=set)
    history: set[str] = field(default_factory=set)
    duration_hours: float = 0
    age: int | None = None
    crisis: bool = False


def _phrase_negated(text: str, phrase: str) -> bool:
    idx = text.find(phrase)
    if idx < 0:
        return False
    window = text[max(0, idx - 18):idx + len(phrase) + 8]
    return any(neg in window for neg in _NEGATORS)


def extract(messages: list[dict]) -> ExtractedInput:
    """Accumulates structured input from EVERY user turn (conversation memory)."""
    result = ExtractedInput()
    for msg in messages:
        if msg.get("role") != "user":
            continue
        text = str(msg.get("content", "")).lower()

        if any(p in text for p in CRISIS_PHRASES):
            result.crisis = True

        for phrase, code in sorted(SYMPTOM_VOCAB.items(), key=lambda kv: -len(kv[0])):
            if phrase in text and not _phrase_negated(text, phrase):
                result.symptoms.add(code)
        for phrase, code in HISTORY_VOCAB.items():
            if phrase in text and not _phrase_negated(text, phrase):
                result.history.add(code)

        for pattern, factor in _DURATION_PATTERNS:
            m = pattern.search(text)
            if m:
                result.duration_hours = max(result.duration_hours, int(m.group(1)) * factor)
        for phrase, hours in _DURATION_WORDS.items():
            if phrase in text:
                result.duration_hours = max(result.duration_hours, hours)

        m = _AGE_RE.search(text)
        if m and 0 < int(m.group(1)) < 120:
            result.age = int(m.group(1))
    return result


def clarifying_question(extracted: ExtractedInput) -> str | None:
    """One good follow-up before triaging, when it would change the verdict."""
    s = extracted.symptoms
    if "chest_pain" in s and "shortness_of_breath" not in s:
        return ("Thanks for telling me. One important question — does the chest pain "
                "come with any breathlessness, sweating, or pain spreading to your arm or jaw?")
    if ("fever" in s or "high_fever" in s) and extracted.duration_hours == 0:
        return ("I see. How long has the fever been going on — since today, yesterday, "
                "or longer? And any rash, severe body ache, or bleeding gums with it?")
    if "diarrhea" in s and not (s & {"dizziness", "no_urination", "lethargy"}):
        return ("Okay. Two quick checks: how long has this been going on, and are you "
                "keeping fluids down — any dizziness or reduced urination?")
    if "headache" in s and extracted.duration_hours == 0 and "worst_headache" not in s:
        return ("Got it. Is this a usual kind of headache, or the worst you've ever had? "
                "And since when?")
    return None
