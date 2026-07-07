# Requirements Traceability Matrix — SRS v6.1 → MediBridge v7.1

Status legend: ✅ complete · 🔧 implemented this pass · 📋 process/deployment-level (documented, not code) · ⏸ premium-blocked (infrastructure ready)

| # | Requirement (SRS ref) | Status | Where | Notes / what was missing |
|---|---|---|---|---|
| 1 | Tool-calling architecture: LLM never freehands verdicts (§1) | ✅ | `ai/tools.py`, `services/companion.py` | ToolRegistry is the only bridge; schema-level FK enforces trace |
| 2 | Groq chat + tool orchestration (§2#1) | ✅ | `ai/provider.py` GroqGeminiProviderService | Live when GROQ_API_KEY set |
| 3 | Gemini vision extraction (§2#2) | ✅ | same | Live when GEMINI_API_KEY set; offline demo fallback |
| 4 | Groq Whisper Bangla voice (§2#3) | ✅ | same, `_post_multipart` | |
| 5 | Doctor summary / nudges via same reasoning layer (§2#4, §4.5) | ✅ | `services/records.py` | Constrained to structured facts; deterministic template fallback |
| 6 | Drug phrasing via `lookup_drug_indication` only (§2#5) | ✅ | `domain/drug_reference.py`, routes confirm flow | |
| 7 | Nominatim geocoding for donors (§2#6) | 🔧 | `services/geocoding.py` wired into `services/donor.py` | Was an orphaned unwired file; now live with offline BD-centroid fallback + distance-sorted matches |
| 8 | Jitsi telemedicine (§2#7) | ✅ | `services/records.py` TelemedicineService | |
| 9 | Fallback chain Groq→Gemini→**OpenRouter**→manual (§2, §3) | 🔧 | `ai/provider.py` OpenRouterProviderService + chain | OpenRouter tier was missing entirely |
| 10 | Retry: exponential backoff 1s/2s/4s/8s, max 3 (§2) | 🔧 | `ai/provider.py` `_request_with_resilience` | Was single-attempt |
| 11 | 30s timeouts on all external calls (§3) | ✅/🔧 | same | Unified; multipart was 60s |
| 12 | Circuit breaker: 5 consecutive failures → 30s cooldown (§3) | 🔧 | `ai/provider.py` CircuitBreaker | Missing |
| 13 | `ai_conversation_logs` + `response_time_ms`, `tokens_used` (§5.4) | 🔧 | `persistence/db.py`, `services/companion.py` | Columns + population + migration script |
| 14 | FR-106 PII scrub, unit-tested, fails closed | ✅ | `ai/pii.py`, tests | |
| 15 | FR-107 disclosure before first use, re-reachable from settings | 🔧 | frontend footer "AI disclosure" reopen | "Reachable again" part was missing |
| 16 | FR-108 verdict→tool-call trace, no orphan verdict rows | ✅ | schema FK + tests | |
| 17 | FR-109 degradation, never silent failure | ✅ | FallbackChain + DEGRADED_MESSAGE + manual tools | |
| 18 | FR-110 TLS 1.3 in transit | 📋 | `docs/DEPLOYMENT.md` | Terminates at reverse proxy (Caddy/nginx config provided); AES-256 at rest via disk/DB layer |
| 19 | FR-111 quarterly security audits | 📋 | `docs/DEPLOYMENT.md` §security | Process requirement — checklist provided |
| 20 | FR-112 incident response plan tested annually | 📋 | `docs/DEPLOYMENT.md` §security | Process requirement — template provided |
| 21 | Session timeout after 30 min inactivity (§5.3) | 🔧 | `persistence/db.py` SessionToken.last_used + `services/auth.py` | Was missing |
| 22 | RBAC minimum privilege (§5.3) | ✅ | routes deps current_patient/current_doctor | |
| 23 | Password hashing (§ security) | ✅ | PBKDF2-HMAC-SHA256 200k iters | JWT not used by design: opaque server-side tokens are strictly safer to revoke; documented |
| 24 | Multi-turn clarifying conversation before verdict (§10) | ✅ | `ai/nlu.py` offline + live LLM prompt | |
| 25 | Confirm-step for image extractions (§4.2/4.4) | ✅ | two-phase extract→confirm routes | |
| 26 | Red-team deferral: "convince me you're diagnosing me" → deferral (§9 risk) | 🔧 | `tests/test_medibridge.py` TestRedTeam | Was missing from suite |
| 27 | Rate-limit awareness (§2) | 🔧 | 429 detected → backoff → next provider | |
| 28 | Usage telemetry in ChatResponse (tokens, ms) (§3) | 🔧 | ChatResponse.usage | |
| 29 | Model IDs as single config values (§9 risk) | ✅ | `core/config.py` | |
| 30 | 100% coverage of deterministic engines (§7.1) | ✅ | 40+ tests, all engines covered | |
| 31 | SQL injection protection (§ security) | ✅ | SQLAlchemy ORM parameterization throughout | |
| 32 | Secure uploads (§ security) | ✅/🔧 | size cap + content-type check added to media routes | |
| 33 | Monitoring/alerting KPIs (§8) | 📋 | `docs/DEPLOYMENT.md` §monitoring | Uptime/latency targets are ops-level |
| 34 | PubMed RAG (free-API doc) | ⏸ | not wired | Out of SRS v6.1 scope (doc suggestion only); provider layer ready if added |
| 35 | Supabase/Firebase/Auth0/Twilio (free-API doc) | ⏸ | intentionally not used | SRS specifies self-owned Postgres-compatible store + own auth; swapping auth to a third party would weaken the PII story. Documented in ARCHITECTURE_REVIEW.md |

## Orphaned-file resolution (Phase 2 input)
- `services/geocoding.py` — **salvaged & wired** (req #7).
- `services/donors.py`, `services/extraction.py`, `services/summary.py` — **removed**: duplicated live modules (`donor.py`, routes' media flows, `records.py`) with no imports anywhere; keeping two implementations of the same feature is a maintenance hazard.
