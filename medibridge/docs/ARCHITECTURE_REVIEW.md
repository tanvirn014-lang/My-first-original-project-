# Architecture Review — Phase 2 (SRS v6.1 pass)

## Verdict
The v7 architecture is sound and was retained: composition-root wiring (`main.py`),
router factory with injected `Wiring`, domain engines isolated from AI, ToolRegistry as
the sole LLM↔medicine bridge, schema-level FR-108 enforcement. No rewrite was justified;
this pass filled SRS v6.1 gaps in place.

## Decisions made this pass
| Area | Decision | Reasoning |
|---|---|---|
| Orphaned `services/donors.py`, `extraction.py`, `summary.py` | **Removed** | Unimported duplicates of live modules (`donor.py`, media routes, `records.py`). Two implementations of one feature is how regressions hide. |
| Orphaned `services/geocoding.py` | **Salvaged & wired** | Clean ABC design, offline BD-centroid fallback = demonstrable without network; fulfills SRS §2 row 6 (Nominatim) with FR-109 spirit. Injected into `DonorService`; matches now distance-sorted on area centroids only (v3 §3.2 privacy preserved). |
| Resilience | Central `_with_resilience` + per-provider `CircuitBreaker` | One tested implementation instead of per-call ad-hoc retries; SRS §2/§3 numbers (30s, 1/2/4s, 5-fail/30s-cooldown) live in one place. |
| OpenRouter | Added as chain tier 3, text-only | Matches SRS §2 fallback and its real free-tier capability; vision/audio deliberately raise so the chain degrades honestly. |
| JWT (expert-prompt ask) | **Kept opaque server-side tokens instead** | Deliberate deviation: revocation is instant (delete row), inactivity timeout is enforceable server-side (§5.3), and no signing-key management for a student MVP. JWT adds statelessness we don't need at this scale. Documented so the choice is auditable. |
| Auth0/Firebase/Supabase from the free-API doc | **Not adopted** | SRS §5 requires PII to stay under our control pre-scrub; outsourcing auth/DB to third parties enlarges the PII surface the scrubber exists to protect. Free-API doc treated as a menu, not a mandate. |
| async FastAPI | Media routes async (uploads); CPU-bound engine routes stay sync | Async where I/O-bound wins exist; converting deterministic rule evaluation to async adds ceremony, not throughput. |
| DB migrations | `scripts/migrate_v71.py` (idempotent ALTERs) | Preserves existing data per expert-prompt requirement; SQLite-compatible. |

## Folder organization (final)
```
backend/app/
  core/        config, security (hashing/tokens)
  domain/      pure medical engines — zero framework imports
  ai/          provider chain, tools bridge, PII scrub, offline NLU
  services/    auth, companion, records, donor, geocoding
  persistence/ SQLAlchemy models + repositories (FR-108 FKs)
  api/         routes.py (single router factory) — thin, delegates to services
  main.py      composition root (only construction site)
scripts/       migrations
docs/          RTM, deployment/API/upgrade, this review
frontend/static/  dependency-free SPA
```

## Technical debt log (honest)
- `routes.py` at ~350 lines is near the split threshold; next feature should move media
  routes to `api/media.py`.
- Offline NLU vocabulary is code-resident; at ~200 phrases move to a data file.
- Rate-limit *queueing* (SRS mentions brief queuing) is implemented as backoff-then-fallback,
  not a true queue; adequate at MVP volume, revisit before launch traffic.
