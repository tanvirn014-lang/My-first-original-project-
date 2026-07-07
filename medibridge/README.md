# MediBridge AI — v7 (investor-ready build)

**Talks like a companion. Decides like an audit.**

A bilingual (Bangla/English) AI health companion for Bangladesh built on one
architectural promise: **LLM-orchestrated, rule-verified**. The AI converses with
unlimited flexibility, but every medical verdict — triage color, lab urgency,
collapse risk, medicine information — comes from deterministic, unit-tested
engines. Every verdict traces to an audit-log entry (FR-108), verified in CI.

## Quick start

```bash
cd backend
pip install -r requirements.txt        # (on Ubuntu: add --break-system-packages)
rm -f *.db                             # important if upgrading from v6 (schema changed)
uvicorn app.main:app --reload
# open http://127.0.0.1:8000
```

**Demo accounts (seeded automatically):**

| Role | Username | Password |
|---|---|---|
| Patient | `patient` | `demo123` |
| Doctor | `doctor` | `demo123` |

Runs fully offline out of the box (Demo Mode). Add API keys in `backend/.env`
to go live — nothing else changes:

```
AI_PROVIDER=auto          # auto | groq_gemini | claude | mock
GROQ_API_KEY=...          # chat (llama-3.3-70b) + voice (Whisper large-v3)
GEMINI_API_KEY=...        # vision (prescription & lab-report reading)
ANTHROPIC_API_KEY=...     # launch provider (claude-sonnet-4-6)
```

## What's in the product

| Module | What it does | Safety mechanism |
|---|---|---|
| **Companion** | Bilingual symptom chat with follow-up questions and conversation memory; voice notes via Whisper | Verdicts only from `calculate_triage` (32 audited rules); crisis inputs route to 999 + Kaan Pete Roi |
| **Uploads** | Prescription & lab-report photos → AI vision extraction | **You confirm before anything is saved**; medicines explained from a vetted reference table only |
| **Manual tools** | Triage, lab ranges, collapse-risk, medicine lookup with zero AI | The guaranteed FR-109 fallback path |
| **My records** | Verdict timeline + deterministic follow-up nudges | Every entry links to its audit log |
| **Blood donor** | Compatibility-aware matching (real ABO/Rh rules) | Exact address has no database column — privacy by construction |
| **Telemedicine** | One-click private Jitsi rooms | No PII in the URL |
| **Audit trail** | Every AI exchange: tools called, results, provider, PII-scrub status | The regulator answer to "why did the AI say that?" |
| **Doctor portal** | Patient roster + AI clinical summaries | Narration constrained to structured record fields; patients referenced by pseudonymous ID |

## Architecture (the fundable part)

```
Patient ⇄ LLM (any provider, config-swap)        ← flexibility lives here
              │  must call tools for any verdict
              ▼
      ToolRegistry ── the ONLY bridge ──▶ Deterministic engines
              │                            (triage · labs · collapse · drugs)
              ▼
      ai_conversation_logs  ←── every verdict row has a REQUIRED FK here (FR-108,
                                 enforced at the database schema level)
```

- **FR-106**: name/phone/email/address stripped before any external AI call; the
  scrubber fails closed and is unit-tested.
- **FR-107**: one-time AI disclosure, persisted per patient.
- **FR-108**: a verdict without an audit trail is impossible by schema design.
- **FR-109**: provider chain degrades Groq→Claude→offline; manual tools always work.

## Tests

```bash
cd backend && python -m pytest tests/ -v     # 37 tests
```

Covers: rule engines, PII scrub fail-closed, provider fallback, auth guards,
multi-turn conversation → rule-verified verdict (incl. Bangla), crisis routing,
extract→confirm flows, donor compatibility + privacy, doctor summary constraints,
FR-107/FR-108 end-to-end.

## Project layout

```
backend/app/
  domain/        triage.py · lab_urgency.py · collapse_risk.py · drug_reference.py
  ai/            provider.py (Groq/Gemini · Claude · offline) · tools.py · pii.py · nlu.py
  services/      companion.py · auth.py · records.py · donor.py
  persistence/   db.py (FR-108 enforced by schema)
  api/routes.py  all endpoints (Bearer-token auth)
  main.py        composition root — the only place objects are wired
frontend/static/ dependency-free SPA
AUDIT_FINDINGS.md  investor/judge/regulator audit → resolutions
```
