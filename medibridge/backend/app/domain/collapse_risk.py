"""Deterministic collapse-risk scoring (SRS v4 §3.2, narrated-only by the LLM in v6 §4.3).

Additive, explainable scoring. Borderline vitals produce clarifying questions
that the LLM may ask — asking is allowed, inventing a risk level is not.
The one-tap-only action rule holds: this engine scores; it never acts.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from .models import CollapseRiskLevel, CollapseRiskResult

Vitals = dict  # {"spo2": 94, "heart_rate": 118, "systolic_bp": 88, "temperature_c": 39.4, ...}


@dataclass(frozen=True)
class RiskFactor:
    factor_id: str
    points: int
    description: str
    applies: Callable[[dict], bool]
    clarifying_question: str | None = None
    borderline: Callable[[dict], bool] | None = None


def _get(v: dict, key: str) -> float | None:
    raw = v.get(key)
    return None if raw is None else float(raw)


FACTORS: tuple[RiskFactor, ...] = (
    RiskFactor("C-01", 4, "Oxygen saturation below 90%",
               lambda v: (_get(v, "spo2") or 100) < 90,
               clarifying_question="Your oxygen reading seems low — are you also feeling short of breath right now?",
               borderline=lambda v: 90 <= (_get(v, "spo2") or 100) < 94),
    RiskFactor("C-02", 3, "Systolic blood pressure below 90 mmHg",
               lambda v: (_get(v, "systolic_bp") or 120) < 90,
               clarifying_question="Your blood pressure reading is on the low side — do you feel dizzy or light-headed when standing?",
               borderline=lambda v: 90 <= (_get(v, "systolic_bp") or 120) < 100),
    RiskFactor("C-03", 2, "Heart rate above 120 bpm at rest",
               lambda v: (_get(v, "heart_rate") or 80) > 120,
               clarifying_question="Your heart rate looks fast — were you resting when you measured it?",
               borderline=lambda v: 100 < (_get(v, "heart_rate") or 80) <= 120),
    RiskFactor("C-04", 2, "Temperature above 39.5°C",
               lambda v: (_get(v, "temperature_c") or 37) > 39.5,
               borderline=lambda v: 38.5 < (_get(v, "temperature_c") or 37) <= 39.5),
    RiskFactor("C-05", 2, "Reported fainting or near-fainting today",
               lambda v: bool(v.get("fainted_today"))),
    RiskFactor("C-06", 1, "History of heart disease",
               lambda v: "heart_disease" in {h.lower() for h in v.get("history", [])}),
    RiskFactor("C-07", 1, "History of diabetes",
               lambda v: "diabetes" in {h.lower() for h in v.get("history", [])}),
)

HIGH_THRESHOLD = 5
ELEVATED_THRESHOLD = 3


class CollapseRiskEngine:
    def __init__(self, factors: tuple[RiskFactor, ...] = FACTORS):
        self._factors = factors

    def calculate_collapse_risk(self, vitals: Vitals) -> CollapseRiskResult:
        applied = [f for f in self._factors if f.applies(vitals)]
        score = sum(f.points for f in applied)
        questions = tuple(
            f.clarifying_question
            for f in self._factors
            if f.clarifying_question and f.borderline and f.borderline(vitals) and not f.applies(vitals)
        )
        if score >= HIGH_THRESHOLD:
            level = CollapseRiskLevel.HIGH
        elif score >= ELEVATED_THRESHOLD:
            level = CollapseRiskLevel.ELEVATED
        else:
            level = CollapseRiskLevel.LOW
        return CollapseRiskResult(
            level=level,
            score=score,
            contributing_factors=tuple(f"{f.factor_id}: {f.description} (+{f.points})" for f in applied),
            clarifying_questions=questions,
        )
