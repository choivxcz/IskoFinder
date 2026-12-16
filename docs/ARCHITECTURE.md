# Architecture

## Data flow

```
sources ─► connectors ─► announcements ─► extraction ─► grounding ─► de-duplication ─► scholarship record
 (RSS, page, web search,     (raw text,        (Claude or    (evidence check,   (fingerprint, URL,      │
  Facebook Graph, manual)     content hash)     heuristics)   provenance)        title similarity)      ▼
                                                                                    status engine ─► matching ─► notifications
                                                                                                        │
                                                         review queue (verify, correct, merge) ◄────────┘
```

| Stage | Code | Key rules |
|---|---|---|
| Scheduling | `services/scheduler.py` | Claims due sources by moving `next_scan_at` forward first, so a crash can't make a source scan in a loop. Failures back off; "unavailable" (no credentials) waits a full interval. |
| Fetching | `services/connectors.py` | Public http(s) only, private and loopback addresses blocked (SSRF guard), robots.txt respected, 3 MB cap, same-host links to depth 1. Facebook uses the Graph API only. |
| Ingest | `services/pipeline.py` `ingest` | Idempotent by content hash. A keyword filter drops non-scholarship posts before any model call. |
| Extraction | `services/extraction.py` | Claude structured output (`claude-opus-5-5`, refusal fallback enabled), or a regex extractor. The prompt treats page text as untrusted data and asks for verbatim evidence. |
| Grounding | `extraction.ground` | Every field's evidence quote must appear in the source text: then it is `EXPLICIT`, otherwise `AI_INTERPRETED`. URLs not in the text are dropped, and out-of-range GWA, percent and date values are rejected. Missing fields stay empty and are shown as "not disclosed". |
| De-duplication | `services/dedupe.py` | Same fingerprint (title without years), same canonical URL, or title similarity of 0.75 or more from the same provider. A match more than 90 days after the last cycle becomes a new application period. Inside a cycle it fills gaps, and disagreements are recorded as conflicts. |
| Status | `services/status.py` | Pure function. A staff override wins. Conflicts or impossible dates give UNVERIFIED. Otherwise the status follows the dates: CLOSED, UPCOMING, CLOSING_SOON (7 days or less), OPEN, ONGOING, RENEWAL, UNKNOWN. An "accepting applications" claim older than a year doesn't count. |
| Verification | `pipeline._auto_verify`, admin review | Auto-verified only when the provider is official, the URL is on its domain, there are no conflicts, and the record is at least 70% complete. Everything else waits in the review queue. |
| Matching | `services/matching.py` | Rules of the same kind are ORed, different kinds are ANDed. Each check is MATCH, NO_MATCH, MISSING or VERIFY. An AI-interpreted rule can never produce a hard pass or fail; it becomes VERIFY. Results are QUALIFIED, LIKELY_QUALIFIED, NEEDS_MORE_INFORMATION, UNVERIFIED_REQUIREMENTS or NOT_QUALIFIED. The percentage is profile compatibility, not a chance of winning. |
| Notifications | `services/notify.py` | Deduplicated per user and event. Respects preferences. Sent in-app, by Expo push and by SMTP email. |
| Assistant | `services/assistant.py` | Retrieval (intent filters, BM25, match tier) feeds only the retrieved records to Claude. Citations to records it wasn't given are dropped. Without a key it lists the records themselves. |
| Knowledge graph | `services/graph.py`, `/graph` | Students, scholarships, providers, regions, provinces, towns, courses and levels as nodes. It surfaces region-wide grants that never name the student's province, broader course families (STEM, Engineering), sibling programs from providers the student already matches, and nationwide programs for the student's level. |

## Security and privacy

The full security write-up, with each control and the remaining gaps, is in [SECURITY.md](SECURITY.md).

- **Authentication:** bcrypt with a SHA-256 prehash. JWT sessions in an httpOnly SameSite=Lax cookie on the web and a Bearer token in SecureStore on mobile.
- **Roles:** STUDENT, VERIFIER, ADMIN. Source management, users and the audit log are admin-only.
- **Rate limits** on registration, login and chat. Security headers on every response; `no-store` on personal endpoints.
- **Encryption:** financial fields are encrypted with Fernet. They are processed only with recorded consent, and consent can be withdrawn, which deletes the data.
- **Data rights:** export and account deletion, both audited.
- **Prompt-injection defence:** scraped text is passed as data, never as instructions. Outputs are schema-constrained and checked against the source text.

## Front ends

- **Web:** Next.js App Router. Motion uses GSAP + Lenis (`src/lib/motion.ts`). The signature moments are the landing-page extraction demo, the match reveal after onboarding, score rings and the force-directed graph. Everything respects `prefers-reduced-motion`.
- **Mobile:** Expo Router native stack and native tabs. Press feedback and progress fills use Reanimated CSS transitions; list entrances use layout animations; haptics fire on commits.

## Deliberate shortcuts

Each one is marked `shortcut:` in the code:

| Shortcut | Upgrade when |
|---|---|
| In-process asyncio scheduler instead of Celery | Discovery needs more than one worker. Set `SCHEDULER_ENABLED=false` on extra API replicas. |
| BM25 lexical retrieval instead of embeddings | Paraphrased questions start missing records |
| Directory geo, course and benefit filters run in Python | The catalogue grows past a few thousand records |
| Mobile uses the system font | Brand-font parity matters on phones |

## Testing

`backend/tests` has 109 tests:

- Status rules
- De-duplication
- Extraction grounding, including a fabricated-LLM output
- Matching
- The pipeline: idempotency, merges, conflicts, new cycles, notifications, backoff
- The API: auth, RBAC, consent, export and delete, filters, tracker, admin workflow, assistant citations, graph

The 10 synthetic scenarios run through the same pipeline as real announcements.
