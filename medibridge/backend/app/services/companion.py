"""CompanionService: the one place the safety pipeline is orchestrated.

Flow per SRS §1/§5:
  1. Build PatientIdentity, PII-scrub every message (FR-106; fails closed).
  2. Call the active provider's chat_with_tools with the deterministic registry.
  3. Log the exchange to ai_conversation_logs with the full tool-call trail.
  4. Persist any triage/lab/collapse verdict WITH the log id (FR-108).
  5. Provider exhaustion → structured degraded response, never a crash (FR-109).
"""
from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from ..ai.pii import PatientIdentity, PIILeakError, PromptComposer
from ..ai.provider import AIProviderService, AllProvidersExhaustedError
from ..ai.tools import ToolRegistry
from ..persistence.db import (ConversationLogRepository, MedicalOutputRepository,
                              Patient, PatientRepository)

DISCLAIMER = "This is guidance, not a diagnosis — please consult a doctor."

DEGRADED_MESSAGE = (
    "The AI Companion is temporarily busy. Please try again shortly, or use "
    "manual entry: the symptom checker and lab forms work without the AI."
)


@dataclass(frozen=True)
class CompanionReply:
    text: str
    tool_calls: list[dict] = field(default_factory=list)
    provider_used: str = "none"
    degraded: bool = False
    pii_scrub_passed: bool = True
    conversation_log_id: str | None = None


class CompanionService:
    def __init__(self, provider: AIProviderService, tools: ToolRegistry,
                 composer: PromptComposer | None = None):
        self._provider = provider
        self._tools = tools
        self._composer = composer or PromptComposer()

    @staticmethod
    def _identity(patient: Patient) -> PatientIdentity:
        return PatientIdentity(
            pseudonymous_id=patient.pseudonymous_id,
            name=patient.name, phone=patient.phone,
            email=patient.email, address=patient.address,
        )

    def chat(self, session: Session, patient_id: str, messages: list[dict],
             session_id: str | None = None) -> CompanionReply:
        session_id = session_id or uuid.uuid4().hex
        patients = PatientRepository(session)
        patient = patients.get(patient_id)
        if patient is None:
            return CompanionReply(text="Patient not found.", degraded=True)

        try:
            scrubbed, scrub_passed = self._composer.compose(messages, self._identity(patient))
        except PIILeakError:
            # Fail closed: never send a payload that still contains PII.
            return CompanionReply(
                text="For your privacy, please remove personal details like phone "
                     "numbers or emails from your message and try again.",
                degraded=True, pii_scrub_passed=False,
            )

        try:
            response = self._provider.chat_with_tools(scrubbed, self._tools,
                                                      patient.pseudonymous_id)
        except AllProvidersExhaustedError:
            return CompanionReply(text=DEGRADED_MESSAGE, degraded=True)

        tool_calls = [
            {"tool_name": r.tool_name, "arguments": r.arguments, "result": r.result}
            for r in response.tool_calls
        ]
        log = ConversationLogRepository(session).create(
            patient_id=patient.id, session_id=session_id, tool_calls=tool_calls,
            provider_used=response.provider_used, pii_scrub_passed=scrub_passed,
        )
        self._persist_verdicts(session, patient.id, tool_calls, log.id)
        session.commit()

        text = response.text
        if tool_calls and DISCLAIMER not in text:
            text = f"{text}\n\n{DISCLAIMER}"
        return CompanionReply(text=text, tool_calls=tool_calls,
                              provider_used=response.provider_used,
                              pii_scrub_passed=scrub_passed,
                              conversation_log_id=log.id)

    @staticmethod
    def _persist_verdicts(session: Session, patient_id: str,
                          tool_calls: list[dict], log_id: str) -> None:
        outputs = MedicalOutputRepository(session)
        for call in tool_calls:
            result = call["result"]
            name = call["tool_name"]
            if name == "calculate_triage" and "verdict" in result:
                outputs.save_triage(patient_id=patient_id, verdict=result["verdict"],
                                    matched_rules=result.get("matched_rules", []),
                                    conversation_log_id=log_id)
            elif name == "calculate_lab_urgency" and "overall" in result:
                outputs.save_lab(patient_id=patient_id,
                                 findings=result.get("findings", []),
                                 overall=result["overall"], conversation_log_id=log_id)
            elif name == "calculate_collapse_risk" and "level" in result:
                outputs.save_collapse(patient_id=patient_id, level=result["level"],
                                      score=result.get("score", 0),
                                      conversation_log_id=log_id)

    def audit_trail(self, session: Session, patient_id: str) -> list[dict]:
        logs = ConversationLogRepository(session).list_for_patient(patient_id)
        return [
            {"id": log.id, "session_id": log.session_id,
             "provider_used": log.provider_used,
             "pii_scrub_passed": log.pii_scrub_passed,
             "tool_calls": json.loads(log.tool_calls),
             "created_at": log.created_at.isoformat()}
            for log in logs
        ]
