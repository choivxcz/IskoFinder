# IskoFinder: project overview

IskoFinder helps Filipino students find scholarships they can actually apply to. It gathers scholarship announcements from the web, turns each one into a structured record, checks every student's profile against the requirements, and tells them where they stand, what is open now and what deadlines are coming.

For deeper detail, see [ARCHITECTURE.md](ARCHITECTURE.md) (the pipeline rule by rule), [DEPLOY.md](DEPLOY.md) (hosting) and [DESIGN.md](DESIGN.md) (visual design).

## 1. The problem and the answer

Scholarship information in the Philippines is scattered across government pages, school sites, foundation news posts and local government announcements. It is often vague ("for deserving students"), out of date, or limited to one province or town without saying so clearly. Students waste time on programs they can't apply to and miss ones they could.

IskoFinder:

1. **Finds** announcements automatically, on a schedule, from sources an admin approves, plus live web searches for a student's town or a program name.
2. **Reads** each one with AI (or a rule-based fallback) and extracts the facts: who it is for, where, what it pays, when it opens and closes, what to submit.
3. **Checks the facts.** Every extracted value must be backed by a quote from the source. Anything the AI had to infer is marked as interpreted and never treated as certain.
4. **Matches** each student against every program and explains the result requirement by requirement.
5. **Shows each student only what fits their area**: nationwide programs plus those for their region, province, city/town and barangay. Searching another place shows that place's programs too.
6. **Keeps humans in charge.** Records that can't be auto-verified go to a review queue; staff can correct, verify, merge or archive them.

## 2. Who uses it

| Role | What they do |
|---|---|
| **Visitor** | Browse and search the public directory, read a scholarship's page. |
| **Student** | Everything above, plus: a profile, personal matches with reasons, saved scholarships and an application tracker, deadline and new-match notifications, the AI assistant, the knowledge graph, data export and account deletion. |
| **Verifier** | Works the review queue: verifies, corrects and merges records. |
| **Admin** | Everything a verifier does, plus managing sources, users and roles, and reading the audit log. |

## 3. System at a glance

```
              ┌──────────── Web (Next.js) ────────────┐      ┌──── Mobile (Expo) ────┐
 students ──► │ pages, /api/* proxy adds client IP +  │      │ native tabs, push,    │
 & staff      │ shared secret                         │      │ token in SecureStore  │
              └──────────────────┬────────────────────┘      └──────────┬────────────┘
                                 ▼                                       ▼
                     ┌──────────────── Backend API (FastAPI) ────────────────┐
                     │ auth · scholarships · me · admin · cron tick          │
                     │ services: pipeline, extraction, matching, status,     │
                     │ dedupe, assistant, graph, notify, scheduler           │
                     └───────┬───────────────────────┬───────────────────────┘
                             ▼                       ▼
                  PostgreSQL (Neon) /          Claude or Gemini (extraction, assistant)
                  SQLite locally               Tavily / Gemini search (web search)
                                               public web pages and RSS feeds
```

## 4. Backend (`backend/`)

**Stack:** Python 3.14, FastAPI, SQLAlchemy 2, Alembic migrations, Pydantic 2, httpx, BeautifulSoup, feedparser, PyJWT, bcrypt, cryptography (Fernet).

### API (`app/api/`, about 57 endpoints, all under `/api`)

| Module | Covers |
|---|---|
| `auth.py` | Register, log in, log out (revokes the token), current user. |
| `scholarships.py` | The directory: filters (place, level, course, status, benefits), search, sort, paging; scholarship detail; town and name web searches; popular searches; stats; activity feed; the assistant chat; reference data. |
| `me.py` | Profile and financial profile (with consent), dashboard, recommendations, saved scholarships and tracker, documents checklist, notifications and preferences, knowledge graph, data export, account deletion. |
| `admin.py` | Overview, sources (add, edit, scan now), review queue (verify, correct, merge, archive), users and roles, audit log. |
| `main.py` | App setup, security headers, `/api/health`, and `/api/cron/tick`, which runs discovery on serverless hosting. |

### Services (`app/services/`)

| Service | Job |
|---|---|
| `connectors.py` | Fetches RSS feeds, web pages, web search results (Tavily or Gemini with Google Search) and manual entries. Public addresses only, re-checked on every redirect; obeys robots.txt; size caps. No Facebook scraping. |
| `pipeline.py` | Ingests each announcement: skips repeats by content hash, extracts, grounds, de-duplicates, builds the record, sets status, auto-verifies when allowed, re-matches students, sends notifications. Also runs town searches, name searches and the 15 popular national programs (DOST SEI, CHED, UniFAST TES, OWWA, TESDA and others). |
| `extraction.py` | Turns text into a structured record using the AI's structured output, or regular expressions when no AI key is set. `ground()` checks each value against its quoted evidence. |
| `llm.py` | One interface over Claude (Anthropic) and Gemini; whichever key is set is used. |
| `dedupe.py` | Spots the same program from different sources and merges it; a new year's cycle becomes a new application period. |
| `status.py` | Works out OPEN, CLOSING_SOON, UPCOMING, ONGOING, RENEWAL, CLOSED, UNKNOWN or UNVERIFIED from the dates and flags. |
| `matching.py` | Checks a profile against every requirement (place down to barangay, level, course, year, grades, income, age, citizenship, special categories) and gives a result with a reason for each check. `outside_area` decides what a student sees by default. |
| `retrieval.py` / `assistant.py` | BM25 search plus filters pick the relevant records; the AI answers from those records only, and citations to anything else are dropped. |
| `graph.py` | Builds the knowledge graph (students, programs, providers, places, courses, levels) and finds related programs a plain filter would miss. |
| `notify.py` | In-app, Expo push and email notifications, de-duplicated and respecting each student's preferences. |
| `scheduler.py` | Runs discovery: a background loop on a normal server, or one due source at a time per cron call on serverless hosting. |

### Data model (`app/models.py`)

- **People:** `User`, `StudentProfile`, `FinancialProfile` (income and categories, encrypted), `UserPreference`.
- **Programs:** `Provider`, `Scholarship`, `ApplicationPeriod`, `EligibilityCriterion`, `Benefit`, `Requirement`.
- **Discovery:** `Source`, `DiscoveryJob`, `DiscoveredAnnouncement`, `AnnouncementExtraction`.
- **Trust:** `Verification`, `StatusHistory`, `AuditLog`.
- **Student activity:** `StudentMatch`, `SavedScholarship`, `ApplicationDocument`, `Notification`.
- **Abuse protection:** `RateHit` (rate limits stored in the database, so they hold across serverless instances).

### Security and privacy

- **Passwords:** bcrypt. **Sessions:** a JWT in an httpOnly cookie on the web or a Bearer token on mobile. Logging out, a role change or deactivation revokes old tokens.
- **Access:** role checks on every staff endpoint, and students can only reach their own data.
- **Rate limits** on registration, login (per IP and per account), searches and chat.
- **Encryption:** sensitive financial fields are encrypted and used only with recorded consent; withdrawing consent deletes them.
- **Data rights:** a student can export their data or delete their account.
- **Untrusted text:** scraped pages are treated as data, never as instructions to the AI; outputs are schema-checked and grounded.
- **Network:** only public addresses are fetched (SSRF guard), and only http(s) links are shown.
- **Headers:** strict security headers on the API; CSP, HSTS and Permissions-Policy on the website.
- **Hardening:** API docs are on only in development, and settings fail closed in production.

### Tests

`backend/tests` holds 109 pytest tests: status rules, de-duplication, grounding, matching (including area and barangay rules), the pipeline, API permissions and privacy, security hardening, rate limits, token revocation, cron and serverless discovery, search and the assistant. CI runs them against both SQLite and PostgreSQL.

## 5. Web front end (`web/`)

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, GSAP + Lenis for motion, React Bits components.

| Area | Pages |
|---|---|
| Public | Landing (`/`), privacy (`/privacy`), terms (`/terms`), log in, register. |
| Student | Onboarding, dashboard (matches, open now, upcoming deadlines), scholarship directory with filters, popular searches and live town search, scholarship detail with a requirement-by-requirement match, "My scholarships" tracker, AI assistant, knowledge graph, settings (profile, financial info with consent, notifications, export, delete). |
| Staff (`/admin`) | Overview, review queue and record editor, sources, users, audit log. |

`src/proxy.ts` forwards `/api/*` to the backend and adds the visitor's real IP and a shared secret, so the API can rate-limit by the true client. Motion is limited to a few key moments and respects reduced-motion settings.

## 6. Mobile app (`mobile/`)

**Stack:** Expo (SDK 58), Expo Router, React Native 0.88, Reanimated, expo-haptics, SecureStore. It is a separate git repository.

Screens: tabs for Home, Discover, Mine, Assistant and Profile, plus log in, register, edit profile, notifications and scholarship detail. It uses the same API as the website, with push notifications through Expo.

## 7. Hosting and operations

All on free tiers:

| Piece | Where |
|---|---|
| Website | Vercel project `iskofinder` → https://iskofinder.vercel.app (Singapore region) |
| API | Vercel project `iskofinder-api` → https://iskofinder-api.vercel.app (Python, Singapore region) |
| Database | Neon PostgreSQL, AWS Singapore |
| Scheduled discovery | GitHub Actions `scan.yml` calls `/api/cron/tick` every 30 minutes; a daily Vercel cron runs maintenance |
| CI / migrations | GitHub Actions `ci.yml` (tests on SQLite and Postgres, web build) and `migrate.yml` (Alembic upgrade and seed on Neon) |

Pushing to `main` on GitHub redeploys both Vercel projects. Secrets live in Vercel and GitHub settings only, never in the repository. Local development uses SQLite, `uvicorn` on port 8000 and `next dev` on port 3000 (`dev.cmd` starts both); `docker-compose.yml` runs the same stack with Postgres.

## 8. Known limits

- Search is keyword-based (BM25), not meaning-based; paraphrased questions can miss records.
- Directory filters run in Python, fine for thousands of records but not for very large catalogues.
- A page that never names the place a program is limited to makes that program look nationwide.
- Barangay-limited programs only match students who have filled in their barangay.
- The quality of discovered records depends on the AI key and the web search quota; without them, the rule-based extractor is used and more records need review.
