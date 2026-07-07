"""Deterministic emergency triage engine (SRS v2 §5.1, unchanged authority in v6 §4.1).

Design notes (SOLID):
- SRP: this module classifies symptoms. It knows nothing about LLMs, HTTP, or storage.
- OCP: rules are data (TriageRule instances), so adding a rule never means editing
  the evaluation algorithm.
- The engine is the ONLY component allowed to produce a TriageVerdict.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from .models import TriageResult, TriageVerdict

SymptomInput = dict  # {"symptoms": set[str]/list[str], "age": int, "history": list[str], ...}


@dataclass(frozen=True)
class TriageRule:
    rule_id: str
    verdict: TriageVerdict
    description: str
    predicate: Callable[[dict], bool]


def _has(symptoms: set[str], *names: str) -> bool:
    return any(n in symptoms for n in names)


def _normalise(payload: SymptomInput) -> dict:
    symptoms = {s.strip().lower().replace(" ", "_") for s in payload.get("symptoms", [])}
    history = {h.strip().lower().replace(" ", "_") for h in payload.get("history", [])}
    return {
        "symptoms": symptoms,
        "history": history,
        "age": int(payload.get("age", 30)),
        "duration_hours": float(payload.get("duration_hours", 0) or 0),
    }


# --- Rule table (data, not code paths) ------------------------------------
RULES: tuple[TriageRule, ...] = (
    TriageRule("R-01", TriageVerdict.RED, "Chest pain with breathing difficulty",
               lambda c: _has(c["symptoms"], "chest_pain") and _has(c["symptoms"], "shortness_of_breath", "breathing_difficulty")),
    TriageRule("R-02", TriageVerdict.RED, "Signs of stroke (face droop / arm weakness / slurred speech)",
               lambda c: _has(c["symptoms"], "face_drooping", "arm_weakness", "slurred_speech", "one_sided_weakness")),
    TriageRule("R-03", TriageVerdict.RED, "Unconsciousness or unresponsiveness",
               lambda c: _has(c["symptoms"], "unconscious", "unresponsive", "fainted_and_not_waking")),
    TriageRule("R-04", TriageVerdict.RED, "Severe uncontrolled bleeding",
               lambda c: _has(c["symptoms"], "severe_bleeding", "uncontrolled_bleeding")),
    TriageRule("R-05", TriageVerdict.RED, "Seizure, first-time or prolonged",
               lambda c: _has(c["symptoms"], "seizure", "convulsions")),
    TriageRule("R-06", TriageVerdict.ORANGE, "Chest pain without breathing difficulty",
               lambda c: _has(c["symptoms"], "chest_pain")),
    TriageRule("R-07", TriageVerdict.ORANGE, "High fever in an infant or elderly patient",
               lambda c: _has(c["symptoms"], "high_fever", "fever_over_103") and (c["age"] < 2 or c["age"] > 65)),
    TriageRule("R-08", TriageVerdict.ORANGE, "Persistent vomiting with signs of dehydration",
               lambda c: _has(c["symptoms"], "persistent_vomiting") and _has(c["symptoms"], "dehydration", "dizziness", "no_urination")),
    TriageRule("R-09", TriageVerdict.ORANGE, "Diabetic with very high or very low sugar symptoms",
               lambda c: "diabetes" in c["history"] and _has(c["symptoms"], "confusion", "excessive_thirst", "sweating_and_shaking")),
    TriageRule("R-10", TriageVerdict.YELLOW, "Fever lasting more than 72 hours",
               lambda c: _has(c["symptoms"], "fever", "high_fever") and c["duration_hours"] >= 72),
    TriageRule("R-11", TriageVerdict.YELLOW, "Moderate abdominal pain without red-flag signs",
               lambda c: _has(c["symptoms"], "abdominal_pain", "stomach_pain")),
    TriageRule("R-12", TriageVerdict.YELLOW, "Persistent cough beyond two weeks",
               lambda c: _has(c["symptoms"], "cough") and c["duration_hours"] >= 24 * 14),
    # --- expanded coverage (audit finding J-3) ---
    TriageRule("R-13", TriageVerdict.RED, "Possible self-harm or suicide risk — urgent human help",
               lambda c: _has(c["symptoms"], "self_harm", "suicidal_thoughts")),
    TriageRule("R-14", TriageVerdict.RED, "Severe allergic reaction (swelling of face/throat, hives with breathing trouble)",
               lambda c: _has(c["symptoms"], "face_swelling", "throat_swelling", "anaphylaxis")),
    TriageRule("R-15", TriageVerdict.RED, "Pregnancy with heavy bleeding or severe abdominal pain",
               lambda c: _has(c["symptoms"], "pregnancy") and _has(c["symptoms"], "heavy_bleeding", "severe_abdominal_pain")),
    TriageRule("R-16", TriageVerdict.RED, "Vomiting blood or black stool",
               lambda c: _has(c["symptoms"], "vomiting_blood", "black_stool", "blood_in_stool_heavy")),
    TriageRule("R-17", TriageVerdict.RED, "Severe dehydration in a child (no urination, lethargy)",
               lambda c: c["age"] < 12 and _has(c["symptoms"], "diarrhea", "persistent_vomiting") and _has(c["symptoms"], "no_urination", "lethargy")),
    TriageRule("R-18", TriageVerdict.RED, "Sudden worst-ever headache",
               lambda c: _has(c["symptoms"], "worst_headache", "thunderclap_headache")),
    TriageRule("R-19", TriageVerdict.ORANGE, "Palpitations with dizziness or fainting",
               lambda c: _has(c["symptoms"], "palpitations") and _has(c["symptoms"], "dizziness", "fainting")),
    TriageRule("R-20", TriageVerdict.ORANGE, "Snake bite, animal bite, or significant burn",
               lambda c: _has(c["symptoms"], "snake_bite", "animal_bite", "burn")),
    TriageRule("R-21", TriageVerdict.ORANGE, "Blood in urine or severe pain while urinating",
               lambda c: _has(c["symptoms"], "blood_in_urine") or (_has(c["symptoms"], "painful_urination") and _has(c["symptoms"], "fever", "high_fever"))),
    TriageRule("R-22", TriageVerdict.ORANGE, "Dengue-pattern fever (fever with severe body ache, rash, or bleeding gums)",
               lambda c: _has(c["symptoms"], "fever", "high_fever") and _has(c["symptoms"], "severe_body_ache", "rash", "bleeding_gums")),
    TriageRule("R-23", TriageVerdict.ORANGE, "Asthma symptoms not relieved by usual inhaler",
               lambda c: _has(c["symptoms"], "wheezing", "asthma_flare") and _has(c["symptoms"], "inhaler_not_working", "shortness_of_breath")),
    TriageRule("R-24", TriageVerdict.ORANGE, "Diabetic with foot wound or infection signs",
               lambda c: "diabetes" in c["history"] and _has(c["symptoms"], "wound", "foot_wound", "infected_wound")),
    TriageRule("R-25", TriageVerdict.YELLOW, "Diarrhea beyond 48 hours or with mild dehydration",
               lambda c: _has(c["symptoms"], "diarrhea") and (c["duration_hours"] >= 48 or _has(c["symptoms"], "dizziness"))),
    TriageRule("R-26", TriageVerdict.YELLOW, "Painful urination without fever",
               lambda c: _has(c["symptoms"], "painful_urination")),
    TriageRule("R-27", TriageVerdict.YELLOW, "Spreading or painful rash",
               lambda c: _has(c["symptoms"], "rash", "skin_rash")),
    TriageRule("R-28", TriageVerdict.YELLOW, "Ear pain or discharge",
               lambda c: _has(c["symptoms"], "ear_pain", "ear_discharge")),
    TriageRule("R-29", TriageVerdict.YELLOW, "Persistent headache beyond 24 hours",
               lambda c: _has(c["symptoms"], "headache") and c["duration_hours"] >= 24),
    TriageRule("R-30", TriageVerdict.YELLOW, "Low mood or anxiety affecting daily life",
               lambda c: _has(c["symptoms"], "low_mood", "anxiety", "cant_sleep_weeks")),
    TriageRule("R-31", TriageVerdict.YELLOW, "Back pain with leg numbness or tingling",
               lambda c: _has(c["symptoms"], "back_pain") and _has(c["symptoms"], "leg_numbness", "tingling")),
    TriageRule("R-32", TriageVerdict.YELLOW, "Persistent vomiting without dehydration signs",
               lambda c: _has(c["symptoms"], "persistent_vomiting")),
)

_DEFAULT = TriageRule("R-00", TriageVerdict.GREEN, "No urgent-pattern match; routine self-care guidance", lambda c: True)

_SEVERITY_ORDER = [TriageVerdict.RED, TriageVerdict.ORANGE, TriageVerdict.YELLOW, TriageVerdict.GREEN]


class TriageEngine:
    """Evaluates the full rule table and returns the most severe matched verdict."""

    def __init__(self, rules: tuple[TriageRule, ...] = RULES):
        self._rules = rules

    def calculate_triage(self, payload: SymptomInput) -> TriageResult:
        ctx = _normalise(payload)
        matched = [r for r in self._rules if r.predicate(ctx)] or [_DEFAULT]
        matched.sort(key=lambda r: _SEVERITY_ORDER.index(r.verdict))
        top = matched[0]
        same_verdict = [r for r in matched if r.verdict == top.verdict]
        return TriageResult(
            verdict=top.verdict,
            matched_rules=tuple(r.rule_id for r in same_verdict),
            explanation_facts=tuple(r.description for r in same_verdict),
        )
