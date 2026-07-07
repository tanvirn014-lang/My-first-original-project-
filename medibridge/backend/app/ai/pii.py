"""PII scrubbing before any third-party API call (SRS §5.2, FR-106).

Every outbound prompt is built by PromptComposer, which:
1. Replaces the patient's known identity fields (name, phone, email, address)
   with neutral placeholders, and
2. Pattern-scrubs residual phone numbers and emails typed free-form in messages.

Unit-tested: a payload containing a name/phone/email pattern fails the tests.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

_PHONE_RE = re.compile(r"(?:\+?880|0)1[3-9]\d{2}[-\s]?\d{6}|\+?\d{1,3}[-\s]?\d{3,4}[-\s]?\d{3,4}[-\s]?\d{2,4}")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


@dataclass(frozen=True)
class PatientIdentity:
    """The identity fields that must never leave the server (SRS §5.2)."""
    pseudonymous_id: str
    name: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None


@dataclass(frozen=True)
class ScrubReport:
    text: str
    replacements: int = 0
    passed: bool = True
    residual_patterns: tuple[str, ...] = field(default=())


class PIIScrubber:
    """Single responsibility: turn text with PII into text without it."""

    def scrub(self, text: str, identity: PatientIdentity) -> ScrubReport:
        out = text
        replacements = 0

        for value, placeholder in (
            (identity.name, "[PATIENT]"),
            (identity.phone, "[PHONE]"),
            (identity.email, "[EMAIL]"),
            (identity.address, "[ADDRESS]"),
        ):
            if value:
                pattern = re.compile(re.escape(value), re.IGNORECASE)
                out, n = pattern.subn(placeholder, out)
                replacements += n

        out, n_phone = _PHONE_RE.subn("[PHONE]", out)
        out, n_email = _EMAIL_RE.subn("[EMAIL]", out)
        replacements += n_phone + n_email

        residual = self._residual_pii(out, identity)
        return ScrubReport(
            text=out,
            replacements=replacements,
            passed=not residual,
            residual_patterns=residual,
        )

    def _residual_pii(self, text: str, identity: PatientIdentity) -> tuple[str, ...]:
        hits: list[str] = []
        if _PHONE_RE.search(text):
            hits.append("phone")
        if _EMAIL_RE.search(text):
            hits.append("email")
        for label, value in (("name", identity.name), ("address", identity.address)):
            if value and value.lower() in text.lower():
                hits.append(label)
        return tuple(hits)


class PIILeakError(RuntimeError):
    """Raised when a composed payload still contains PII. Fails closed."""


class PromptComposer:
    """Builds every outbound message list; refuses to emit un-scrubbed PII."""

    def __init__(self, scrubber: PIIScrubber | None = None):
        self._scrubber = scrubber or PIIScrubber()

    def compose(self, messages: list[dict], identity: PatientIdentity) -> tuple[list[dict], bool]:
        """Returns (scrubbed_messages, pii_scrub_passed). Raises PIILeakError on residuals."""
        scrubbed: list[dict] = []
        all_passed = True
        for msg in messages:
            report = self._scrubber.scrub(str(msg.get("content", "")), identity)
            if not report.passed:
                raise PIILeakError(f"Residual PII patterns after scrub: {report.residual_patterns}")
            all_passed = all_passed and report.passed
            scrubbed.append({**msg, "content": report.text})
        return scrubbed, all_passed
