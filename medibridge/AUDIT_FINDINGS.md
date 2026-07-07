# MediBridge AI — Pre-Pitch Audit (Investor · Competition Judge · Health Regulator)

Three personas reviewed the v6 build. Every finding below is resolved in this release.

## Investor findings

| # | Finding | Severity | Resolution in this release |
|---|---|---|---|
| I-1 | No user accounts — cannot demonstrate retention, per-user data, or a business model | Blocker | Full registration/login (patient + doctor roles), hashed passwords, session tokens, seeded demo accounts for instant pitching |
| I-2 | Half the SRS feature map is invisible in the UI (voice, prescription OCR, lab images, donor matching, telemedicine, doctor summaries, nudges) | Blocker | All modules built end-to-end with working UI flows; premium-API steps run in a clearly labeled Demo Mode so the full product journey is pitchable today |
| I-3 | The Companion feels scripted — one-shot keyword match, no memory, no follow-up questions | High | Conversational layer rebuilt: multi-turn memory, clarifying questions, duration/negation-aware symptom extraction, 3× rule coverage, bilingual keywords. Live LLM providers plug in unchanged |
| I-4 | No doctor-side story — a two-sided health platform needs the professional view | High | Doctor portal: patient roster, AI-composed clinical summaries (constrained to structured data), audit access |
| I-5 | Nothing communicates the moat | Medium | The Safety Trail + audit log ARE the moat (auditable AI). Now surfaced across every module, not just chat |

## Competition-judge findings

| # | Finding | Severity | Resolution |
|---|---|---|---|
| J-1 | "Bug at start": app boots straight into an anonymous demo patient — confusing and unrealistic | Blocker | Proper auth gate; demo credentials one click away |
| J-2 | Uploads promised in README but absent | Blocker | Prescription image, lab-report image, and voice note upload flows with the SRS-mandated confirm-before-save step |
| J-3 | Restrictive symptom understanding (e.g., "diarrhea", "rash", "palpitations" all fell through to GREEN) | High | Rule table expanded (30+ rules incl. pediatric, maternal, mental-health red flags); extraction vocabulary expanded ~6× incl. Bangla |
| J-4 | No graceful story when a module needs a paid API | Medium | Every premium-dependent step shows an explicit "Demo Mode — connects to live API with funding" state instead of failing |

## Government/health-regulator findings

| # | Finding | Severity | Resolution |
|---|---|---|---|
| G-1 | Verdicts reachable without authentication | Blocker | All medical endpoints require a session; role checks on doctor endpoints |
| G-2 | Confirm-step for extracted values (SRS §4.2/§4.4) not implemented | Blocker | Two-phase extract → user-confirms → verdict+save; unconfirmed extractions are never persisted as medical data |
| G-3 | Donor feature must never expose exact location (SRS v3 §3.2) | High | Donor profiles store area-level location only; matching returns area + blood group, never address; exact address field is excluded from the donor API by construction |
| G-4 | Emergency numbers and disclaimers must persist across all modules | Medium | Disclaimer + 999 banner on every safety-relevant surface, not only chat |
| G-5 | Mental-health / self-harm inputs must route to urgent human help, not chatbot advice | High | Dedicated RED rule + crisis-line response (Kaan Pete Roi 09612-119911) that bypasses normal narration |

## The rule-engine question, answered for the pitch deck

"Rule-based = restricted" is the wrong frame. The architecture is **LLM-orchestrated,
rule-verified**: the LLM supplies unlimited conversational flexibility (any phrasing,
any language, follow-up questions); the rules supply the one thing an LLM cannot —
an auditable, reproducible, legally defensible verdict. Competitors that let a model
freehand medical urgency cannot pass FR-108's audit test; this system passes it in CI.
That is the fundable differentiator, and the Safety Trail makes it visible in 10 seconds
of demo time.
