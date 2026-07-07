"""Prescription & lab-report image understanding (SRS §4.2, §4.4).

Flow: consent gate (v3 §5.1 pattern, FR reuse) → provider vision extraction →
patient CONFIRMS/edits the extracted values → only then do the deterministic
tools run and results persist with a full FR-108 trail.

The extraction itself never produces a medical verdict — it only produces
structured candidates for the patient to confirm.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from ..ai.provider import AIProviderService, AllProvidersExhaustedError
from ..ai.tools import ToolRegistry
from ..persistence.db import (ConversationLogRepository, MedicalOutputRepository,
                              PatientRepository)

PRESCRIPTION_SCHEMA = {
    "type": "object",
    "properties": {
        "medicines": {"type": "array", "items": {
            "type": "object",
            "properties": {"name": {"type": "string"}, "dose": {"type": "string"},
                           "frequency": {"type": "string"}},
        }},
        "doctor_notes": {"type": "string"},
    },
}

LAB_SCHEMA = {
    "type": "object",
    "properties": {
        "values": {"type": "object",
                   "description": "test_code -> numeric value; known codes: "
                                  "glucose_fasting, glucose_random, hba1c, hemoglobin, "
                                  "wbc, platelets, creatinine, potassium, sodium, alt, tsh",
                   "additionalProperties": {"type": "number"}},
    },
}

CONSENT_REQUIRED_MESSAGE = (
    "Image analysis needs your one-time consent to share the image with an AI "
    "service. Nothing is analyzed until you agree."
)


class ExtractionService:
    def __init__(self, provider: AIProviderService, tools: ToolRegistry):
        self._provider = provider
        self._tools = tools

    def _consented(self, session: Session, patient_id: str) -> bool:
        return PatientRepository(session).get_consents(patient_id).get("image_ai", False)

    def extract_prescription(self, session: Session, patient_id: str,
                             image_bytes: bytes) -> dict:
        if not self._consented(session, patient_id):
            return {"ok": False, "consent_required": True, "error": CONSENT_REQUIRED_MESSAGE}
        try:
            data = self._provider.extract_structured_from_image(image_bytes, PRESCRIPTION_SCHEMA)
        except AllProvidersExhaustedError:
            return {"ok": False, "degraded": True,
                    "error": "Image analysis is busy — try again shortly, or type the medicine names manually."}
        medicines = data.get("medicines") or []
        return {"ok": True, "demo": bool(data.get("_offline_demo")),
                "medicines": medicines, "doctor_notes": data.get("doctor_notes", ""),
                "confirm_note": "Please check the extracted medicines before continuing — nothing is saved yet."}

    def confirm_prescription(self, session: Session, patient_id: str,
                             medicine_names: list[str], session_id: str) -> dict:
        """Patient-confirmed list → vetted reference lookups, fully logged."""
        records = [self._tools.execute("lookup_drug_indication", {"medicine_id": name})
                   for name in medicine_names[:10]]
        log = ConversationLogRepository(session).create(
            patient_id=patient_id, session_id=session_id,
            tool_calls=[{"tool_name": r.tool_name, "arguments": r.arguments,
                         "result": r.result} for r in records],
            provider_used="patient_confirmed_entry", pii_scrub_passed=True,
        )
        session.commit()
        return {"ok": True, "conversation_log_id": log.id,
                "indications": [r.result for r in records]}

    def extract_lab(self, session: Session, patient_id: str, image_bytes: bytes) -> dict:
        if not self._consented(session, patient_id):
            return {"ok": False, "consent_required": True, "error": CONSENT_REQUIRED_MESSAGE}
        try:
            data = self._provider.extract_structured_from_image(image_bytes, LAB_SCHEMA)
        except AllProvidersExhaustedError:
            return {"ok": False, "degraded": True,
                    "error": "Image analysis is busy — try again shortly, or enter the values manually below."}
        return {"ok": True, "demo": bool(data.get("_offline_demo")),
                "values": data.get("values") or {},
                "confirm_note": "Please verify these values against your report before continuing — nothing is saved yet."}

    def confirm_lab(self, session: Session, patient_id: str,
                    values: dict[str, float], session_id: str) -> dict:
        """Patient-confirmed values → deterministic urgency engine, FR-108 trail."""
        record = self._tools.execute("calculate_lab_urgency", {"values": values})
        log = ConversationLogRepository(session).create(
            patient_id=patient_id, session_id=session_id,
            tool_calls=[{"tool_name": record.tool_name, "arguments": record.arguments,
                         "result": record.result}],
            provider_used="patient_confirmed_entry", pii_scrub_passed=True,
        )
        MedicalOutputRepository(session).save_lab(
            patient_id=patient_id, findings=record.result.get("findings", []),
            overall=record.result.get("overall", "normal"), conversation_log_id=log.id)
        session.commit()
        return {"ok": True, "conversation_log_id": log.id, **record.result}
