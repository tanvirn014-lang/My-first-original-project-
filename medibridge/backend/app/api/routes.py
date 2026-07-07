"""All API routes. Built by a factory so every dependency is injected from the
composition root (main.py). Auth is enforced via a Bearer session token."""
from __future__ import annotations

from dataclasses import dataclass

from fastapi import APIRouter, Depends, File, Header, HTTPException, UploadFile
from sqlalchemy.orm import Session, sessionmaker

from ..ai.provider import AIProviderService, ProviderUnavailableError
from ..ai.tools import ToolRegistry
from ..domain.collapse_risk import CollapseRiskEngine
from ..domain.drug_reference import DrugReferenceService
from ..domain.lab_urgency import LabUrgencyEngine
from ..domain.triage import TriageEngine
from ..persistence.db import PatientRepository
from ..schemas import (ChatRequest, ConfirmLabValuesRequest,
                       ConfirmPrescriptionRequest, DonorMatchRequest,
                       DonorRegisterRequest, LabRequest, LoginRequest,
                       RegisterRequest, TriageRequest, VitalsRequest)
from ..services.auth import AuthedUser, AuthError, AuthService
from ..services.companion import CompanionService
from ..services.donor import DonorService
from ..services.records import (RecordsService, TelemedicineService,
                                VerdictAuditService)

MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB


async def _read_upload(file: UploadFile, expected_prefix: str) -> bytes:
    if file.content_type and not file.content_type.startswith(expected_prefix):
        raise HTTPException(415, f"Expected a {expected_prefix}* file.")
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File too large (max 8 MB).")
    if not data:
        raise HTTPException(400, "Empty file.")
    return data


PRESCRIPTION_SCHEMA = {
    "type": "object",
    "properties": {"medicines": {"type": "array", "items": {
        "type": "object", "properties": {
            "name": {"type": "string"}, "dosage": {"type": "string"},
            "frequency": {"type": "string"}}}}},
}
LAB_IMAGE_SCHEMA = {
    "type": "object",
    "properties": {"values": {"type": "object",
                              "additionalProperties": {"type": "number"}}},
}


@dataclass
class Wiring:
    session_factory: sessionmaker
    provider: AIProviderService
    tools: ToolRegistry
    triage: TriageEngine
    labs: LabUrgencyEngine
    collapse: CollapseRiskEngine
    drugs: DrugReferenceService
    companion: CompanionService
    auth: AuthService
    verdicts: VerdictAuditService
    records: RecordsService
    donors: DonorService
    telemedicine: TelemedicineService


def build_router(w: Wiring) -> APIRouter:
    router = APIRouter(prefix="/api")

    def get_db():
        db = w.session_factory()
        try:
            yield db
        finally:
            db.close()

    def current_user(db: Session = Depends(get_db),
                     authorization: str | None = Header(default=None)) -> AuthedUser:
        token = None
        if authorization and authorization.lower().startswith("bearer "):
            token = authorization[7:]
        authed = w.auth.resolve(db, token)
        if authed is None:
            raise HTTPException(401, "Please log in.")
        return authed

    def current_patient(authed: AuthedUser = Depends(current_user)) -> AuthedUser:
        if authed.patient is None:
            raise HTTPException(403, "This action needs a patient account.")
        return authed

    def current_doctor(authed: AuthedUser = Depends(current_user)) -> AuthedUser:
        if authed.user.role != "doctor":
            raise HTTPException(403, "Doctor account required.")
        return authed

    # ---------------- health / auth ----------------
    @router.get("/health")
    def health():
        names = [p.name for p in getattr(w.provider, "_providers", [w.provider])]
        live = any(n != "mock_offline" for n in names)
        return {"status": "ok", "providers": names, "live_ai": live}

    @router.post("/auth/register")
    def register(body: RegisterRequest, db: Session = Depends(get_db)):
        try:
            token = w.auth.register(db, **body.model_dump())
        except AuthError as exc:
            raise HTTPException(400, str(exc))
        db.commit()
        return _session_payload(db, token)

    @router.post("/auth/login")
    def login(body: LoginRequest, db: Session = Depends(get_db)):
        try:
            token = w.auth.login(db, body.username, body.password)
        except AuthError as exc:
            raise HTTPException(401, str(exc))
        db.commit()
        return _session_payload(db, token)

    def _session_payload(db: Session, token: str) -> dict:
        authed = w.auth.resolve(db, token)
        return {"token": token, "role": authed.user.role,
                "username": authed.user.username,
                "name": authed.patient.name if authed.patient else authed.user.username,
                "patient_id": authed.patient.id if authed.patient else None,
                "ai_disclosure_acknowledged":
                    bool(authed.patient and authed.patient.ai_disclosure_acknowledged)}

    @router.post("/auth/logout")
    def logout(db: Session = Depends(get_db),
               authorization: str | None = Header(default=None)):
        if authorization and authorization.lower().startswith("bearer "):
            w.auth.logout(db, authorization[7:])
            db.commit()
        return {"ok": True}

    @router.get("/auth/me")
    def me(db: Session = Depends(get_db), authed: AuthedUser = Depends(current_user)):
        # Authenticated session check — used on page load to catch a stale/dead
        # token immediately, instead of only failing on the first real action.
        return {"role": authed.user.role, "username": authed.user.username,
                "name": authed.patient.name if authed.patient else authed.user.username,
                "patient_id": authed.patient.id if authed.patient else None,
                "ai_disclosure_acknowledged":
                    bool(authed.patient and authed.patient.ai_disclosure_acknowledged)}

    @router.post("/me/acknowledge-disclosure")
    def acknowledge(db: Session = Depends(get_db),
                    authed: AuthedUser = Depends(current_patient)):
        PatientRepository(db).acknowledge_disclosure(authed.patient.id)  # FR-107
        db.commit()
        return {"ok": True}

    # ---------------- companion ----------------
    @router.post("/companion/chat")
    def companion_chat(body: ChatRequest, db: Session = Depends(get_db),
                       authed: AuthedUser = Depends(current_patient)):
        reply = w.companion.chat(db, authed.patient.id, body.messages, body.session_id)
        return {"text": reply.text, "tool_calls": reply.tool_calls,
                "provider_used": reply.provider_used, "degraded": reply.degraded,
                "pii_scrub_passed": reply.pii_scrub_passed,
                "conversation_log_id": reply.conversation_log_id}

    # ---------------- engines (logged when authenticated as patient) ----------------
    @router.post("/triage/manual")
    def manual_triage(body: TriageRequest, db: Session = Depends(get_db),
                      authed: AuthedUser = Depends(current_patient)):
        result, log_id = w.verdicts.run_logged(db, authed.patient, "calculate_triage",
                                               body.model_dump(), source="manual_entry")
        return {**result, "log_id": log_id}

    @router.post("/labs/manual")
    def manual_labs(body: LabRequest, db: Session = Depends(get_db),
                    authed: AuthedUser = Depends(current_patient)):
        result, log_id = w.verdicts.run_logged(db, authed.patient, "calculate_lab_urgency",
                                               {"values": body.values}, source="manual_entry")
        return {**result, "log_id": log_id}

    @router.post("/collapse-risk/manual")
    def manual_collapse(body: VitalsRequest, db: Session = Depends(get_db),
                        authed: AuthedUser = Depends(current_patient)):
        result, log_id = w.verdicts.run_logged(db, authed.patient, "calculate_collapse_risk",
                                               body.model_dump(), source="manual_entry")
        return {**result, "log_id": log_id}

    @router.get("/drugs/{medicine_id}")
    def drug(medicine_id: str, authed: AuthedUser = Depends(current_user)):
        return w.drugs.lookup_drug_indication(medicine_id).to_dict()

    # ---------------- media: two-phase extract → confirm (audit G-2) ----------------
    @router.post("/prescriptions/extract")
    async def extract_prescription(file: UploadFile = File(...),
                                   authed: AuthedUser = Depends(current_patient)):
        image = await _read_upload(file, "image/")
        try:
            extraction = w.provider.extract_structured_from_image(image, PRESCRIPTION_SCHEMA)
        except ProviderUnavailableError:
            raise HTTPException(503, "Vision extraction is busy — try again shortly or enter medicines manually.")
        return {"extraction": extraction,
                "confirm_required": True,
                "demo_mode": bool(extraction.get("demo_mode"))}

    @router.post("/prescriptions/confirm")
    def confirm_prescription(body: ConfirmPrescriptionRequest,
                             db: Session = Depends(get_db),
                             authed: AuthedUser = Depends(current_patient)):
        import json as _json

        from ..persistence.db import ConversationLogRepository, PrescriptionRow
        enriched = []
        calls = []
        for med in body.medicines:
            indication = w.drugs.lookup_drug_indication(med.get("name", ""))
            calls.append({"tool_name": "lookup_drug_indication",
                          "arguments": {"medicine_id": med.get("name", "")},
                          "result": indication.to_dict()})
            enriched.append({**med, "indication": indication.to_dict()})
        log = ConversationLogRepository(db).create(
            patient_id=authed.patient.id, session_id="prescription-confirm",
            tool_calls=calls, provider_used="reference_table", pii_scrub_passed=True)
        row = PrescriptionRow(patient_id=authed.patient.id,
                              medicines=_json.dumps(enriched),
                              conversation_log_id=log.id)
        db.add(row)
        db.commit()
        return {"saved": True, "medicines": enriched, "log_id": log.id}

    @router.post("/labs/extract-image")
    async def extract_lab_image(file: UploadFile = File(...),
                                authed: AuthedUser = Depends(current_patient)):
        image = await _read_upload(file, "image/")
        try:
            extraction = w.provider.extract_structured_from_image(image, LAB_IMAGE_SCHEMA)
        except ProviderUnavailableError:
            raise HTTPException(503, "Vision extraction is busy — try again shortly or enter values manually.")
        return {"extraction": extraction, "confirm_required": True,
                "demo_mode": bool(extraction.get("demo_mode"))}

    @router.post("/labs/confirm")
    def confirm_lab_values(body: ConfirmLabValuesRequest, db: Session = Depends(get_db),
                           authed: AuthedUser = Depends(current_patient)):
        result, log_id = w.verdicts.run_logged(db, authed.patient, "calculate_lab_urgency",
                                               {"values": body.values},
                                               source="lab_image_confirmed")
        return {**result, "log_id": log_id}

    @router.post("/voice/transcribe")
    async def transcribe(file: UploadFile = File(...), language: str = "bn",
                         authed: AuthedUser = Depends(current_patient)):
        audio = await _read_upload(file, "audio/")
        try:
            text = w.provider.transcribe_audio(audio, language)
        except ProviderUnavailableError:
            raise HTTPException(503, "Transcription is busy — please type your symptoms for now.")
        return {"text": text}

    # ---------------- records / nudges / audit ----------------
    @router.get("/me/timeline")
    def my_timeline(db: Session = Depends(get_db),
                    authed: AuthedUser = Depends(current_patient)):
        return w.records.timeline(db, authed.patient.id)

    @router.get("/me/nudges")
    def my_nudges(db: Session = Depends(get_db),
                  authed: AuthedUser = Depends(current_patient)):
        return {"nudges": w.records.nudges(db, authed.patient)}

    @router.get("/me/audit")
    def my_audit(db: Session = Depends(get_db),
                 authed: AuthedUser = Depends(current_patient)):
        return {"logs": w.companion.audit_trail(db, authed.patient.id)}

    # ---------------- donor ----------------
    @router.post("/donors/register")
    def donor_register(body: DonorRegisterRequest, db: Session = Depends(get_db),
                       authed: AuthedUser = Depends(current_patient)):
        try:
            return w.donors.register(db, authed.patient, **body.model_dump())
        except ValueError as exc:
            raise HTTPException(400, str(exc))

    @router.get("/donors/me")
    def donor_me(db: Session = Depends(get_db),
                 authed: AuthedUser = Depends(current_patient)):
        return {"profile": w.donors.my_profile(db, authed.patient)}

    @router.post("/donors/match")
    def donor_match(body: DonorMatchRequest, db: Session = Depends(get_db),
                    authed: AuthedUser = Depends(current_user)):
        try:
            return {"donors": w.donors.match(db, **body.model_dump())}
        except ValueError as exc:
            raise HTTPException(400, str(exc))

    # ---------------- telemedicine ----------------
    @router.post("/telemedicine/room")
    def telemedicine_room(authed: AuthedUser = Depends(current_patient)):
        return w.telemedicine.create_room(authed.patient)

    # ---------------- doctor portal ----------------
    @router.get("/doctor/patients")
    def doctor_patients(db: Session = Depends(get_db),
                        authed: AuthedUser = Depends(current_doctor)):
        patients = PatientRepository(db).list_all()
        return {"patients": [{"id": p.id, "name": p.name, "age": p.age} for p in patients]}

    @router.get("/doctor/patients/{patient_id}/summary")
    def doctor_summary(patient_id: str, db: Session = Depends(get_db),
                       authed: AuthedUser = Depends(current_doctor)):
        patient = PatientRepository(db).get(patient_id)
        if patient is None:
            raise HTTPException(404, "Patient not found.")
        return w.records.doctor_summary(db, patient)

    @router.get("/doctor/patients/{patient_id}/audit")
    def doctor_audit(patient_id: str, db: Session = Depends(get_db),
                     authed: AuthedUser = Depends(current_doctor)):
        return {"logs": w.companion.audit_trail(db, patient_id)}

    return router
