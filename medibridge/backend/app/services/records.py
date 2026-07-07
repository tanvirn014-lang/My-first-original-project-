"""Records & care services.

- VerdictAuditService: FR-108 for flows OUTSIDE chat (image confirms, manual
  runs while logged in) — every verdict still gets an ai_conversation_logs row.
- RecordsService: patient timeline, doctor AI summary (SRS §4.5 — LLM narrates
  ONLY structured fields), longitudinal nudges (deterministic triggers, LLM/
  template phrasing).
- TelemedicineService: Jitsi room links (SRS §2 row 7).
"""
from __future__ import annotations

import json
import uuid

from sqlalchemy.orm import Session

from ..ai.provider import AIProviderService, ProviderUnavailableError
from ..ai.tools import ToolRegistry
from ..persistence.db import (AIConversationLog, CollapseRiskScoreRow,
                              ConversationLogRepository, LabReportValueRow,
                              MedicalOutputRepository, Patient, PrescriptionRow,
                              TriageResultRow)


class VerdictAuditService:
    """Runs a deterministic tool AND writes the FR-108 trail in one step."""

    def __init__(self, tools: ToolRegistry):
        self._tools = tools

    def run_logged(self, db: Session, patient: Patient, tool_name: str,
                   arguments: dict, source: str) -> tuple[dict, str]:
        record = self._tools.execute(tool_name, arguments)
        log = ConversationLogRepository(db).create(
            patient_id=patient.id, session_id=f"{source}-{uuid.uuid4().hex[:8]}",
            tool_calls=[{"tool_name": record.tool_name, "arguments": record.arguments,
                         "result": record.result}],
            provider_used=source, pii_scrub_passed=True,
        )
        outputs = MedicalOutputRepository(db)
        result = record.result
        if tool_name == "calculate_triage" and "verdict" in result:
            outputs.save_triage(patient_id=patient.id, verdict=result["verdict"],
                                matched_rules=result.get("matched_rules", []),
                                conversation_log_id=log.id)
        elif tool_name == "calculate_lab_urgency" and "overall" in result:
            outputs.save_lab(patient_id=patient.id, findings=result.get("findings", []),
                             overall=result["overall"], conversation_log_id=log.id)
        elif tool_name == "calculate_collapse_risk" and "level" in result:
            outputs.save_collapse(patient_id=patient.id, level=result["level"],
                                  score=result.get("score", 0), conversation_log_id=log.id)
        db.commit()
        return result, log.id


class RecordsService:
    def __init__(self, provider: AIProviderService):
        self._provider = provider

    # ---- timeline ----
    def timeline(self, db: Session, patient_id: str) -> dict:
        triage = db.query(TriageResultRow).filter_by(patient_id=patient_id).order_by(
            TriageResultRow.created_at.desc()).limit(20).all()
        labs = db.query(LabReportValueRow).filter_by(patient_id=patient_id).order_by(
            LabReportValueRow.created_at.desc()).limit(20).all()
        collapse = db.query(CollapseRiskScoreRow).filter_by(patient_id=patient_id).order_by(
            CollapseRiskScoreRow.created_at.desc()).limit(20).all()
        prescriptions = db.query(PrescriptionRow).filter_by(patient_id=patient_id).order_by(
            PrescriptionRow.created_at.desc()).limit(20).all()
        return {
            "triage": [{"verdict": t.verdict, "rules": json.loads(t.matched_rules),
                        "at": t.created_at.isoformat(), "log_id": t.conversation_log_id}
                       for t in triage],
            "labs": [{"overall": l.overall_urgency, "findings": json.loads(l.findings),
                      "at": l.created_at.isoformat(), "log_id": l.conversation_log_id}
                     for l in labs],
            "collapse": [{"level": c.level, "score": c.score, "at": c.created_at.isoformat(),
                          "log_id": c.conversation_log_id} for c in collapse],
            "prescriptions": [{"medicines": json.loads(p.medicines),
                               "at": p.created_at.isoformat()} for p in prescriptions],
        }

    # ---- doctor AI summary (SRS §4.5): narration constrained to structured fields ----
    def doctor_summary(self, db: Session, patient: Patient) -> dict:
        data = self.timeline(db, patient.id)
        facts = {
            "patient_pseudonymous_id": patient.pseudonymous_id,  # never the name (FR-106)
            "age": patient.age,
            "recent_triage_verdicts": [t["verdict"] for t in data["triage"][:5]],
            "recent_lab_overall": [l["overall"] for l in data["labs"][:5]],
            "abnormal_lab_findings": [
                f for l in data["labs"][:5] for f in l["findings"]
                if f.get("urgency") in ("abnormal", "critical")],
            "recent_collapse_levels": [c["level"] for c in data["collapse"][:5]],
            "active_prescriptions": [
                m.get("name") for p in data["prescriptions"][:3]
                for m in p["medicines"]],
        }
        try:
            prose = self._provider.compose_from_structured(
                "Clinical hand-off summary for the treating doctor", facts)
        except ProviderUnavailableError:
            prose = "Summary narration unavailable — structured facts shown below."
        # FR-108-style trace for the summary too
        log = ConversationLogRepository(db).create(
            patient_id=patient.id, session_id=f"summary-{uuid.uuid4().hex[:8]}",
            tool_calls=[{"tool_name": "compose_from_structured",
                         "arguments": {"purpose": "doctor_summary"}, "result": facts}],
            provider_used=getattr(self._provider, "name", "unknown"),
            pii_scrub_passed=True)
        db.commit()
        return {"summary": prose, "structured_facts": facts, "log_id": log.id}

    # ---- longitudinal nudges: deterministic triggers, phrased narration ----
    def nudges(self, db: Session, patient: Patient) -> list[dict]:
        data = self.timeline(db, patient.id)
        nudges: list[dict] = []
        glucose_high = [
            f for l in data["labs"] for f in l["findings"]
            if f.get("test_code", "").startswith("glucose")
            and f.get("urgency") in ("borderline", "abnormal", "critical")]
        if glucose_high:
            nudges.append({"trigger": "glucose_trend",
                           "message": "Your recent glucose reading was above range. A fasting "
                                      "re-test in 1–2 weeks and a doctor review would be a good next step."})
        if any(t["verdict"] in ("red", "orange") for t in data["triage"][:3]):
            nudges.append({"trigger": "recent_urgent_triage",
                           "message": "You had an urgent-level symptom check recently. If you saw a "
                                      "doctor, consider adding their advice here; if not, please do follow up."})
        if data["prescriptions"]:
            nudges.append({"trigger": "prescription_adherence",
                           "message": "You have an active prescription on file. A gentle reminder to "
                                      "take doses as written and complete any antibiotic course."})
        if not nudges:
            nudges.append({"trigger": "baseline",
                           "message": "No follow-ups pending. Logging symptoms early helps the "
                                      "Companion give better guidance."})
        return nudges


class TelemedicineService:
    """Self-hosted-Jitsi-compatible room links (SRS §2 row 7). Room ids are
    unguessable; no PII in the URL."""

    def __init__(self, base_url: str = "https://meet.jit.si"):
        self._base = base_url.rstrip("/")

    def create_room(self, patient: Patient) -> dict:
        room = f"medibridge-{uuid.uuid4().hex[:12]}"
        return {"room": room, "url": f"{self._base}/{room}",
                "note": "Share this link with your doctor. No name or personal detail is in the link."}
