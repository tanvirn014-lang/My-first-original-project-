"""Authentication service (resolves audit findings I-1, J-1, G-1).

Patients register with a profile (the PII fields the scrubber protects);
doctors register with a role flag. Sessions are opaque server-side tokens.
"""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.orm import Session

from ..core.security import hash_password, new_session_token, verify_password
from ..persistence.db import Patient, PatientRepository, SessionToken, User


class AuthError(Exception):
    pass


@dataclass(frozen=True)
class AuthedUser:
    user: User
    patient: Patient | None


class AuthService:
    def register(self, db: Session, *, username: str, password: str, role: str = "patient",
                 name: str = "", age: float | None = None, phone: str = "",
                 email: str = "", address: str = "") -> str:
        username = username.strip().lower()
        if len(username) < 3 or len(password) < 6:
            raise AuthError("Username needs 3+ characters and password 6+ characters.")
        if role not in ("patient", "doctor"):
            raise AuthError("Role must be patient or doctor.")
        if db.query(User).filter_by(username=username).first():
            raise AuthError("That username is already taken.")

        patient_id = None
        if role == "patient":
            patient = PatientRepository(db).create(
                name=name or username, age=age, phone=phone or None,
                email=email or None, address=address or None)
            patient_id = patient.id

        user = User(username=username, password_hash=hash_password(password),
                    role=role, patient_id=patient_id)
        db.add(user)
        db.flush()
        return self._issue_token(db, user)

    def login(self, db: Session, username: str, password: str) -> str:
        user = db.query(User).filter_by(username=username.strip().lower()).first()
        if user is None or not verify_password(password, user.password_hash):
            raise AuthError("Invalid username or password.")
        return self._issue_token(db, user)

    def logout(self, db: Session, token: str) -> None:
        row = db.get(SessionToken, token)
        if row:
            db.delete(row)

    def resolve(self, db: Session, token: str | None,
                timeout_minutes: int = 30) -> AuthedUser | None:
        if not token:
            return None
        row = db.get(SessionToken, token)
        if row is None:
            return None
        # SRS v6.1 §5.3: automatic timeout after inactivity.
        from datetime import datetime, timedelta, timezone
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        last = row.last_used or row.created_at
        if last is not None and now - last > timedelta(minutes=timeout_minutes):
            db.delete(row)
            db.commit()
            return None
        row.last_used = now
        db.commit()
        user = db.get(User, row.user_id)
        if user is None:
            return None
        patient = db.get(Patient, user.patient_id) if user.patient_id else None
        return AuthedUser(user=user, patient=patient)

    @staticmethod
    def _issue_token(db: Session, user: User) -> str:
        token = new_session_token()
        db.add(SessionToken(token=token, user_id=user.id))
        db.flush()
        return token


def seed_demo_accounts(db: Session) -> None:
    """Two demo accounts so the pitch starts in one click."""
    auth = AuthService()
    if not db.query(User).filter_by(username="patient").first():
        auth.register(db, username="patient", password="demo123", role="patient",
                      name="Tanvir Demo", age=24, phone="01712345678",
                      email="demo@example.com", address="Zindabazar, Sylhet")
    if not db.query(User).filter_by(username="doctor").first():
        auth.register(db, username="doctor", password="demo123", role="doctor",
                      name="Dr. Demo")
    db.commit()
