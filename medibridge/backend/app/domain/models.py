"""Domain value objects. Pure Python — no framework imports (Dependency Rule).

Every safety-relevant classification the system can make is defined here as an
explicit, auditable type. LLMs never produce these values; only the engines in
this package do (SRS §1, FR-108).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum


class TriageVerdict(str, Enum):
    RED = "red"        # Emergency — go to hospital now
    ORANGE = "orange"  # Urgent — see a doctor within hours
    YELLOW = "yellow"  # Semi-urgent — see a doctor within 24-48h
    GREEN = "green"    # Self-care / routine


class LabUrgency(str, Enum):
    CRITICAL = "critical"
    ABNORMAL = "abnormal"
    BORDERLINE = "borderline"
    NORMAL = "normal"


class CollapseRiskLevel(str, Enum):
    HIGH = "high"
    ELEVATED = "elevated"
    LOW = "low"


@dataclass(frozen=True)
class TriageResult:
    verdict: TriageVerdict
    matched_rules: tuple[str, ...]
    explanation_facts: tuple[str, ...]  # facts the LLM is allowed to narrate

    def to_dict(self) -> dict:
        return {
            "verdict": self.verdict.value,
            "matched_rules": list(self.matched_rules),
            "explanation_facts": list(self.explanation_facts),
        }


@dataclass(frozen=True)
class LabFinding:
    test_code: str
    value: float
    unit: str
    urgency: LabUrgency
    reference_low: float
    reference_high: float

    def to_dict(self) -> dict:
        return {
            "test_code": self.test_code,
            "value": self.value,
            "unit": self.unit,
            "urgency": self.urgency.value,
            "reference_range": [self.reference_low, self.reference_high],
        }


@dataclass(frozen=True)
class LabUrgencyResult:
    overall: LabUrgency
    findings: tuple[LabFinding, ...]

    def to_dict(self) -> dict:
        return {
            "overall": self.overall.value,
            "findings": [f.to_dict() for f in self.findings],
        }


@dataclass(frozen=True)
class CollapseRiskResult:
    level: CollapseRiskLevel
    score: int
    contributing_factors: tuple[str, ...]
    clarifying_questions: tuple[str, ...] = field(default=())

    def to_dict(self) -> dict:
        return {
            "level": self.level.value,
            "score": self.score,
            "contributing_factors": list(self.contributing_factors),
            "clarifying_questions": list(self.clarifying_questions),
        }


@dataclass(frozen=True)
class DrugIndication:
    medicine_id: str
    generic_name: str
    commonly_used_for: tuple[str, ...]
    common_cautions: tuple[str, ...]
    found: bool = True

    def to_dict(self) -> dict:
        return {
            "medicine_id": self.medicine_id,
            "generic_name": self.generic_name,
            "commonly_used_for": list(self.commonly_used_for),
            "common_cautions": list(self.common_cautions),
            "found": self.found,
        }
