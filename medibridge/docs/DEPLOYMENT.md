# MediBridge AI — Deployment, API Setup & Upgrade Guide

## 1. Free API setup (10 minutes, no credit card)

| Provider | What it powers | Steps |
|---|---|---|
| **Groq** | Companion chat, doctor summaries, nudges, Whisper voice | console.groq.com → sign up → API Keys → create → paste into `GROQ_API_KEY` |
| **Gemini** | Prescription & lab-report image reading | aistudio.google.com/apikey → create key → `GEMINI_API_KEY` |
| **OpenRouter** | Fallback tier 3 (text) when Groq+Gemini are rate-limited | openrouter.ai/keys → create → `OPENROUTER_API_KEY` |
| Nominatim | Donor area geocoding | No key needed. Offline BD-centroid table used automatically when unreachable |
| Jitsi | Telemedicine rooms | No key needed (meet.jit.si). Self-host later for branding |

```bash
cd backend
cp .env.example .env      # add whichever keys you have
pip install -r requirements.txt
python scripts/migrate_v71.py medibridge.db   # only if upgrading an existing DB
uvicorn app.main:app --reload
```

With zero keys the entire product still runs (offline NLU + Demo Mode extractions) — FR-109.

### Free-tier limits & how the app handles them
Groq ~30 req/min & 14,400/day; Gemini 1,500/day; OpenRouter ~1k/month.
Every external call: 30s timeout → retry with exponential backoff (1s/2s/4s, max 3)
→ per-provider circuit breaker (5 consecutive failures → 30s cooldown)
→ next provider in chain → offline path with explicit "try again / enter manually" message.
Never a silent failure.

## 2. Production deployment

```bash
# behind a TLS-terminating reverse proxy (FR-110)
pip install "uvicorn[standard]" gunicorn
gunicorn app.main:app -k uvicorn.workers.UvicornWorker -w 2 -b 127.0.0.1:8000
```

Caddyfile (TLS 1.3 automatic):
```
medibridge.example.com {
    reverse_proxy 127.0.0.1:8000
    tls { protocols tls1.3 }
}
```

- **At rest (AES-256):** run the SQLite file on an encrypted volume (LUKS) or move
  `DATABASE_URL` to Postgres with `pgcrypto`/disk encryption. The code is engine-agnostic
  via SQLAlchemy — change the URL only.
- **Secrets:** environment variables only; `.env` is git-ignored; nothing hardcoded.
- **Logs:** uvicorn access logs + `ai_conversation_logs` table (tool calls, provider,
  PII-scrub flag, latency ms, tokens) satisfy SRS §8.3 audit logging for AI paths.

## 3. Security process requirements (FR-111, FR-112)
These are organizational, not code. Checklist to adopt:
- **Quarterly audit (FR-111):** run `pip audit`; review auth routes; re-run the PII red-team
  test set; document findings in `docs/audits/<yyyy-qq>.md`.
- **Incident response (FR-112):** owner = Tanvir; steps: revoke exposed keys → rotate
  `SESSION_TIMEOUT_MINUTES=0` to force re-login → export `ai_conversation_logs` for the
  window → notify affected users. Drill annually; record date/results in the same folder.
- **Monitoring (§8):** uptime target 99.9% — use a free ping monitor (e.g., UptimeRobot)
  against `/api/health`; alert if p95 latency > 5s.

## 4. Upgrading free → premium (config-only, SRS launch criterion)
1. Buy Claude API access; enable the no-training data-handling terms (SRS §5.2).
2. Set `ANTHROPIC_API_KEY`, then `AI_PROVIDER=claude`.
3. Restart. No code changes — verified by the test suite running identically against
   `MockProviderService`, which implements the same interface.
4. Re-run `pytest` (includes the red-team deferral set) against the new provider before
   announcing.

## 5. Known remaining limitations
- OpenRouter tier is text-only: vision/audio fall through to Demo Mode when Groq+Gemini
  are both exhausted (documented FR-109 behavior).
- TLS/AES are deployment-layer (§2 above) — the app does not terminate TLS itself.
- Twilio/SMS check-ins from the free-API list are trial-credit only, so they are not wired;
  the nudge engine is the integration point when funded.
- HIPAA/GDPR formal compliance validation (§7.3) requires an external assessor.
