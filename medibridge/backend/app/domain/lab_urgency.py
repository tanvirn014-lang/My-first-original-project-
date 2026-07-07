"""Deterministic lab-report urgency engine (SRS v2 §5.2, unchanged in v6 §4.2).

Reference ranges are data. The engine classifies each value against its range
and critical thresholds; the LLM may only narrate the returned findings.
"""
from __future__ import annotations

from dataclasses import dataclass

from .models import LabFinding, LabUrgency, LabUrgencyResult


@dataclass(frozen=True)
class ReferenceRange:
    test_code: str
    display_name: str
    unit: str
    low: float
    high: float
    critical_low: float | None = None
    critical_high: float | None = None


REFERENCE_RANGES: dict[str, ReferenceRange] = {
    r.test_code: r
    for r in (
        ReferenceRange("glucose_fasting", "Fasting glucose", "mg/dL", 70, 100, critical_low=50, critical_high=250),
        ReferenceRange("glucose_random", "Random glucose", "mg/dL", 70, 140, critical_low=50, critical_high=300),
        ReferenceRange("hba1c", "HbA1c", "%", 4.0, 5.6, critical_high=10.0),
        ReferenceRange("hemoglobin", "Hemoglobin", "g/dL", 12.0, 17.5, critical_low=7.0),
        ReferenceRange("wbc", "White blood cells", "x10^9/L", 4.0, 11.0, critical_low=1.0, critical_high=30.0),
        ReferenceRange("platelets", "Platelets", "x10^9/L", 150, 450, critical_low=20),
        ReferenceRange("creatinine", "Creatinine", "mg/dL", 0.6, 1.3, critical_high=4.0),
        ReferenceRange("potassium", "Potassium", "mmol/L", 3.5, 5.1, critical_low=2.5, critical_high=6.5),
        ReferenceRange("sodium", "Sodium", "mmol/L", 135, 145, critical_low=120, critical_high=160),
        ReferenceRange("alt", "ALT (liver enzyme)", "U/L", 7, 56, critical_high=500),
        ReferenceRange("tsh", "TSH", "mIU/L", 0.4, 4.0),
    )
}

_BORDERLINE_MARGIN = 0.10  # within 10% outside the range counts as borderline

_SEVERITY_ORDER = [LabUrgency.CRITICAL, LabUrgency.ABNORMAL, LabUrgency.BORDERLINE, LabUrgency.NORMAL]


class LabUrgencyEngine:
    def __init__(self, ranges: dict[str, ReferenceRange] = REFERENCE_RANGES):
        self._ranges = ranges

    def _classify(self, ref: ReferenceRange, value: float) -> LabUrgency:
        if ref.critical_low is not None and value <= ref.critical_low:
            return LabUrgency.CRITICAL
        if ref.critical_high is not None and value >= ref.critical_high:
            return LabUrgency.CRITICAL
        if ref.low <= value <= ref.high:
            return LabUrgency.NORMAL
        span = ref.high - ref.low
        if ref.low - _BORDERLINE_MARGIN * span <= value <= ref.high + _BORDERLINE_MARGIN * span:
            return LabUrgency.BORDERLINE
        return LabUrgency.ABNORMAL

    def calculate_lab_urgency(self, values: dict[str, float]) -> LabUrgencyResult:
        """values: {test_code: numeric value}. Unknown codes are skipped (never guessed)."""
        findings: list[LabFinding] = []
        for code, raw in values.items():
            ref = self._ranges.get(str(code).strip().lower())
            if ref is None:
                continue
            value = float(raw)
            findings.append(
                LabFinding(
                    test_code=ref.test_code,
                    value=value,
                    unit=ref.unit,
                    urgency=self._classify(ref, value),
                    reference_low=ref.low,
                    reference_high=ref.high,
                )
            )
        overall = min(
            (f.urgency for f in findings),
            key=_SEVERITY_ORDER.index,
            default=LabUrgency.NORMAL,
        )
        return LabUrgencyResult(overall=overall, findings=tuple(findings))
