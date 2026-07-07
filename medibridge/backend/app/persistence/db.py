"""Persistence layer: SQLAlchemy models + repositories.

Includes ai_conversation_logs (SRS §5.3): every Companion exchange logs which
deterministic tools were invoked, their results, the provider used, and whether
the PII scrub passed — the audit trail behind FR-108.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import Integer, Boolean, Column, DateTime, Float, ForeignKey, String, Text, create_engine
from sqlalchemy.orm import Session, declarative_base, sessionmaker

Base = declarative_base()


def _uuid() -> str:
    return uuid.uuid4().hex


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Patient(Base):
    __tablename__ = "patients"
    id = Column(String, primary_key=True, default=_uuid)
    pseudonymous_id = Column(String, unique=True, nullable=False, default=_uuid)
    name = Column(String)   # never sent to third-party APIs (FR-106)
    phone = Column(String)
    email = Column(String)
    address = Column(String)
    age = Column(Float)
    history_json = Column(Text, default="[]")
    ai_disclosure_acknowledged = Column(Boolean, default=False)  # FR-107
    consents_json = Column(Text, default="{}")  # image_ai / telemedicine (v3 §5.1 pattern)
    created_at = Column(DateTime, default=_now)


class User(Base):
    __tablename__ = "users"
    id = Column(String, primary_key=True, default=_uuid)
    username = Column(String, unique=True, nullable=False, index=True)
    password_hash = Column(String, nullable=False)
    role = Column(String, nullable=False, default="patient")  # patient | doctor
    patient_id = Column(String, ForeignKey("patients.id"), nullable=True)
    created_at = Column(DateTime, default=_now)


class SessionToken(Base):
    __tablename__ = "session_tokens"
    token = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=_now)
    last_used = Column(DateTime, default=_now)      # SRS v6.1 §5.3 inactivity timeout


class DonorProfile(Base):
    """Blood donor profile. Deliberately has NO exact-address column:
    exact location never leaves the server (SRS v3 §3.2 / v6 §5.2)."""
    __tablename__ = "donor_profiles"
    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False, unique=True)
    blood_group = Column(String, nullable=False)   # e.g. O+
    area = Column(String, nullable=False)          # coarse area only, e.g. "Sylhet Sadar"
    contact_via_app = Column(Boolean, default=True)
    available = Column(Boolean, default=True)
    created_at = Column(DateTime, default=_now)


class PrescriptionRow(Base):
    __tablename__ = "prescriptions"
    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    medicines = Column(Text, default="[]")  # confirmed extraction + indications
    source = Column(String, default="image")
    conversation_log_id = Column(String, ForeignKey("ai_conversation_logs.id"), nullable=False)
    created_at = Column(DateTime, default=_now)


class AIConversationLog(Base):
    __tablename__ = "ai_conversation_logs"
    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    session_id = Column(String, nullable=False)
    tool_calls = Column(Text, default="[]")  # jsonb-equivalent: names, args, results
    provider_used = Column(String, nullable=False)
    pii_scrub_passed = Column(Boolean, nullable=False)
    response_time_ms = Column(Integer, default=0)   # SRS v6.1 §5.4
    tokens_used = Column(Integer, default=0)        # SRS v6.1 §5.4
    created_at = Column(DateTime, default=_now)


class TriageResultRow(Base):
    __tablename__ = "triage_results"
    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    verdict = Column(String, nullable=False)
    matched_rules = Column(Text, default="[]")
    conversation_log_id = Column(String, ForeignKey("ai_conversation_logs.id"), nullable=False)  # FR-108
    created_at = Column(DateTime, default=_now)


class LabReportValueRow(Base):
    __tablename__ = "lab_report_values"
    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    findings = Column(Text, default="[]")
    overall_urgency = Column(String, nullable=False)
    conversation_log_id = Column(String, ForeignKey("ai_conversation_logs.id"), nullable=False)  # FR-108
    created_at = Column(DateTime, default=_now)


class CollapseRiskScoreRow(Base):
    __tablename__ = "collapse_risk_scores"
    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    level = Column(String, nullable=False)
    score = Column(Float, nullable=False)
    conversation_log_id = Column(String, ForeignKey("ai_conversation_logs.id"), nullable=False)  # FR-108
    created_at = Column(DateTime, default=_now)


class Donor(Base):
    """Blood donor registry. Privacy rule (v3 §3.2): only a coarse AREA is stored
    and matched — an exact address/location never enters this table."""
    __tablename__ = "donors"
    id = Column(String, primary_key=True, default=_uuid)
    display_name = Column(String, nullable=False)      # first name / nickname only
    blood_group = Column(String, nullable=False)       # A+, O-, ...
    area = Column(String, nullable=False)              # coarse: thana/district
    area_lat = Column(Float, nullable=False)           # area centroid, not home
    area_lon = Column(Float, nullable=False)
    contact_masked = Column(String, nullable=False)    # e.g. 017****5678
    available = Column(Boolean, default=True)
    created_at = Column(DateTime, default=_now)


class TelemedicineSession(Base):
    __tablename__ = "telemedicine_sessions"
    id = Column(String, primary_key=True, default=_uuid)
    patient_id = Column(String, ForeignKey("patients.id"), nullable=False)
    room_name = Column(String, nullable=False)
    record_sharing_consented = Column(Boolean, default=False)  # v3 §5.1
    created_at = Column(DateTime, default=_now)


# --------------------------------------------------------------------------
def make_engine(database_url: str):
    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    engine = create_engine(database_url, connect_args=connect_args)
    Base.metadata.create_all(engine)
    return engine


def make_session_factory(engine) -> sessionmaker:
    return sessionmaker(bind=engine, expire_on_commit=False)


class ConversationLogRepository:
    def __init__(self, session: Session):
        self._s = session

    def create(self, *, patient_id: str, session_id: str, tool_calls: list[dict],
               provider_used: str, pii_scrub_passed: bool,
               response_time_ms: int = 0, tokens_used: int = 0) -> AIConversationLog:
        row = AIConversationLog(
            patient_id=patient_id, session_id=session_id,
            tool_calls=json.dumps(tool_calls), provider_used=provider_used,
            pii_scrub_passed=pii_scrub_passed,
            response_time_ms=response_time_ms, tokens_used=tokens_used,
        )
        self._s.add(row)
        self._s.flush()
        return row

    def list_for_patient(self, patient_id: str, limit: int = 50) -> list[AIConversationLog]:
        return (self._s.query(AIConversationLog)
                .filter_by(patient_id=patient_id)
                .order_by(AIConversationLog.created_at.desc())
                .limit(limit).all())


class MedicalOutputRepository:
    """Persists safety verdicts. Every write REQUIRES a conversation_log_id — the
    schema itself makes an untraced verdict impossible (FR-108)."""

    def __init__(self, session: Session):
        self._s = session

    def save_triage(self, *, patient_id: str, verdict: str, matched_rules: list[str],
                    conversation_log_id: str) -> TriageResultRow:
        row = TriageResultRow(patient_id=patient_id, verdict=verdict,
                              matched_rules=json.dumps(matched_rules),
                              conversation_log_id=conversation_log_id)
        self._s.add(row)
        self._s.flush()
        return row

    def save_lab(self, *, patient_id: str, findings: list[dict], overall: str,
                 conversation_log_id: str) -> LabReportValueRow:
        row = LabReportValueRow(patient_id=patient_id, findings=json.dumps(findings),
                                overall_urgency=overall,
                                conversation_log_id=conversation_log_id)
        self._s.add(row)
        self._s.flush()
        return row

    def save_collapse(self, *, patient_id: str, level: str, score: float,
                      conversation_log_id: str) -> CollapseRiskScoreRow:
        row = CollapseRiskScoreRow(patient_id=patient_id, level=level, score=score,
                                   conversation_log_id=conversation_log_id)
        self._s.add(row)
        self._s.flush()
        return row


class PatientRepository:
    def __init__(self, session: Session):
        self._s = session

    def create(self, **fields) -> Patient:
        patient = Patient(**fields)
        self._s.add(patient)
        self._s.flush()
        return patient

    def get(self, patient_id: str) -> Patient | None:
        return self._s.get(Patient, patient_id)

    def list_all(self) -> list[Patient]:
        return self._s.query(Patient).order_by(Patient.created_at.desc()).all()

    def acknowledge_disclosure(self, patient_id: str) -> None:
        patient = self._s.get(Patient, patient_id)
        if patient:
            patient.ai_disclosure_acknowledged = True

    def set_consent(self, patient_id: str, consent_type: str, granted: bool) -> dict:
        patient = self._s.get(Patient, patient_id)
        if patient is None:
            return {}
        consents = json.loads(patient.consents_json or "{}")
        consents[consent_type] = granted
        patient.consents_json = json.dumps(consents)
        return consents

    def get_consents(self, patient_id: str) -> dict:
        patient = self._s.get(Patient, patient_id)
        return json.loads(patient.consents_json or "{}") if patient else {}
