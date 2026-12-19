# IskoFinder

Scholarship discovery and matching for Filipino students. IskoFinder reads public scholarship announcements, turns them into structured records without inventing missing details, checks each rule against a student's profile, and tracks deadlines, applications and documents.

| Part | Stack | Folder |
|---|---|---|
| API, discovery engine, matching | Python 3.13+, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL (SQLite for development) | `backend/` |
| Web app (students and staff) | Next.js 16, React 19, TypeScript, Tailwind 4, GSAP, Lenis | `web/` |
| Mobile app | Expo SDK 58, React Native, Expo Router, Reanimated 4 | `mobile/` |

How it works, the main design decisions and their limits are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## What is real and what is not

- **No scholarship listings are hard-coded.** Records come from discovery sources or staff submissions.
- **The demo dataset is synthetic.** `python -m app.seed --demo` loads 13 made-up announcements from fictional providers with `.example` links, used for development and the automated tests. Every record from it is flagged `isDemo` and shows a "Demo data" badge in both apps. `--demo` refuses to run unless `ENV=development`.
- **The real sources are registered but switched off.** `app.seed` registers CHED, DOST-SEI, UniFAST and OWWA web pages, two web-search queries and a DOST-SEI Facebook Page. All start disabled, so an admin can review them before scans begin.
- **Facebook works only with Meta approval.** The Facebook source uses the official Graph API. It needs a token from a Meta app with *Page Public Content Access* approved. Without one, scans report "unavailable" and never scrape. Staff can paste a post through **Admin › Sources › Submit an announcement**.
- **Free option:** set `GEMINI_API_KEY` (and leave `ANTHROPIC_API_KEY` empty) to extract with Google Gemini. Web-search sources need Anthropic, and the assistant stays off Gemini unless `GEMINI_FOR_ASSISTANT=true`.
- **Town searches and search leads:** a signed-in user can search a town on Discover. The first request for a town runs one AI web search; its results are saved and shown to everyone after that, until their deadlines pass. Google is asked again only when all of them have expired (and at most every `TOWN_SEARCH_RETRY_DAYS`). Students' own towns are searched the same way automatically. Only the town is stored, never who searched. Facebook and other social sites are never opened: for a Facebook post only the search engine's summary is used, and the record is shown to students right away with a "From a web search · check the post" label. No staff approval is needed; staff can still reject or edit records in Review. `TOWN_SEARCH_LIMIT` caps how many towns are searched; `TOWN_SEARCH_ENABLED=false` turns it off.
- **Without any AI key**, extraction falls back to a rule-based extractor, web-search sources report "unavailable", and the assistant returns ranked database records instead of written answers. Each of these modes is shown to the user.

## Credentials

| Variable | Needed for | Without it |
|---|---|---|
| `SECRET_KEY`, `FIELD_ENCRYPTION_KEY` | Signing sessions and encrypting financial fields | The API refuses to start unless `ENV=development` |
| `ANTHROPIC_API_KEY` | AI extraction, web-search discovery, assistant answers | Heuristic extraction and retrieval-only assistant |
| `FACEBOOK_GRAPH_TOKEN` | Facebook Page sources | Those sources stay unavailable |
| `SMTP_*` | Email confirmation, password reset, email reminders | No emails: no password reset, in-app and push notifications only |
| `SITE_URL` | Links in emails | https://iskofinder.vercel.app (localhost:3000 in development) |
| EAS project (`eas init`) | Push notifications on phones | The app explains why push can't be turned on |

All variables are listed in `backend/.env.example`. Never commit `.env`.

## Run it locally

**API** (port 8000):

```bash
cd backend
python -m venv venv && venv/Scripts/activate      # macOS/Linux: source venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                              # ENV=development works without keys
alembic upgrade head
python -m app.seed --demo                         # or set ADMIN_EMAIL/ADMIN_PASSWORD and omit --demo
uvicorn app.main:app --reload
pytest                                            # 85 tests, including the synthetic scenarios (never call a real AI)
```

API docs are served at http://localhost:8000/api/docs.

**Web** (port 3000). It proxies `/api` to the API, so the session cookie stays first-party:

```bash
cd web && npm install && npm run dev
```

**Mobile:**

```bash
cd mobile && npm install
cp .env.example .env    # point EXPO_PUBLIC_API_URL at your computer's LAN IP
npx expo start
```

Push notifications need a development build (`eas build --profile development`). Expo Go can't receive remote push on Android.

**Demo accounts** (only with `--demo`):

| Role | Email | Password |
|---|---|---|
| Student | `student@demo.iskolarfinder.local` | `demo-student-pass` |
| Verifier | `verifier@demo.iskolarfinder.local` | `demo-verifier-pass` |
| Admin | `admin@demo.iskolarfinder.local` | `demo-admin-pass` |

**Everything in Docker:**

```bash
cp .env.example .env    # fill in POSTGRES_PASSWORD, SECRET_KEY, FIELD_ENCRYPTION_KEY, ADMIN_EMAIL, ADMIN_PASSWORD
docker compose up --build
```

This starts Postgres, the API with its scheduler, and the web app at http://localhost:3000.

## Privacy

The design follows the Data Privacy Act of 2012 (RA 10173):

- Financial and special-category details are optional, need separate consent, and are encrypted at rest. They are never sent to the AI model.
- Students can export or delete their data from Settings.
- Security-relevant actions are written to an audit log.

The notice shown to users is at `/privacy`, and the terms of use are at `/terms`.
