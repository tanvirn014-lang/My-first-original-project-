"""Doctor AI summary & longitudinal nudges (SRS §4.5).

The LLM's input is exactly the structured fields it may discuss (source_data),
composed here from the audit tables. On provider exhaustion, a deterministic
template renders the same fields (FR-109) — the content set never changes,
only the phrasing quality.
"""
from __future__ import annotations

import json

from sqlalchemy.orm import Session

from ..ai.provider import AIProviderService, AllProvidersExhaustedError
from ..ai.tools import ToolRegistry
from ..persistence.db import (CollapseRiskScoreRow, LabReportValueRow,
                              TriageResultRow)

COMPOSE_PREFIX = "[[COMPOSE]]"  # providers treat this as: prose from this JSON only


def _recent(session: Session, model, patient_id: str, limit: int = 5):
    return (session.query(model).filter_by(patient_id=patient_id)
            .order_by(model.created_at.desc()).limit(limit).all())


class SummaryService:
    def __init__(self, provider: AIProviderService, tools: ToolRegistry):
        self._provider = provider
        self._tools = tools

    def _source_data(self, session: Session, patient_id: str) -> dict:
        triage = _recent(session, TriageResultRow, patient_id)
        labs = _recent(session, LabReportValueRow, patient_id)
        collapse = _recent(session, CollapseRiskScoreRow, patient_id)
        return {
            "triage_events": [
                {"verdict": t.verdict, "rules": json.loads(t.matched_rules),
                 "at": t.created_at.strftime("%Y-%m-%d %H:%M")} for t in triage],
            "lab_events": [
                {"overall": l.overall_urgency,
                 "findings": json.loads(l.findings),
                 "at": l.created_at.strftime("%Y-%m-%d %H:%M")} for l in labs],
            "collapse_events": [
                {"level": c.level, "score": c.score,
                 "at": c.created_at.strftime("%Y-%m-%d %H:%M")} for c in collapse],
        }

    def _compose(self, task: str, source: dict, patient_context_id: str) -> tuple[str, str]:
        prompt = (f"{COMPOSE_PREFIX} Task: {task}. Discuss ONLY the fields in this "
                  f"JSON, invent nothing: {json.dumps(source)}")
        try:
            response = self._provider.chat_with_tools(
                [{"role": "user", "content": prompt}], self._tools, patient_context_id)
            return response.text, response.provider_used
        except AllProvidersExhaustedError:
            return self._template(task, source), "template_fallback"

    @staticmethod
    def _template(task: str, source: dict) -> str:
        lines = [f"{task} (auto-generated from recorded events):"]
        for t in source.get("triage_events", []):
            lines.append(f"- {t['at']}: triage {t['verdict'].upper()} (rules {', '.join(t['rules'])})")
        for l in source.get("lab_events", []):
            lines.append(f"- {l['at']}: labs overall {l['overall'].upper()}, {len(l['findings'])} value(s) reviewed")
        for c in source.get("collapse_events", []):
            lines.append(f"- {c['at']}: collapse risk {c['level'].upper()} (score {c['score']:g})")
        if len(lines) == 1:
            lines.append("- No recorded events yet.")
        return "\n".join(lines)

    def doctor_summary(self, session: Session, patient_id: str,
                       patient_context_id: str) -> dict:
        source = self._source_data(session, patient_id)
        text, provider = self._compose(
            "Concise clinical hand-off summary for the reviewing doctor",
            source, patient_context_id)
        return {"summary": text, "source_data": source, "provider_used": provider}

    def nudges(self, session: Session, patient_id: str,
               patient_context_id: str) -> dict:
        source = self._source_data(session, patient_id)
        has_events = any(source.values()) and any(v for v in source.values())
        if not any(len(v) for v in source.values()):
            return {"nudges": ["No health events recorded yet — try the symptom "
                               "checker or upload a lab report to start your timeline."],
                    "provider_used": "none"}
        text, provider = self._compose(
            "Two friendly, specific follow-up nudges for the patient based only "
            "on these recorded events (e.g. recheck a borderline value, keep a "
            "doctor appointment). Plain language, no diagnosis",
            source, patient_context_id)
        nudges = [line.strip("-• ").strip() for line in text.split("\n") if line.strip()]
        return {"nudges": nudges[:4], "provider_used": provider}
