# IskoFinder: architecture and security

How the system is put together, and how each part is protected. Every control below is described from the code as it
is on 17 December 2026, with the file that implements it. Section 9 lists the gaps that remain.

## 1. The system at a glance

```mermaid
flowchart LR
  subgraph Users
    S[Student browser]
    M[Mobile app<br/>Expo]
    A[Staff browser<br/>verifier / admin]
  end
  subgraph Vercel
    W[Website<br/>Next.js 16<br/>+ proxy.ts]
    API[API<br/>FastAPI on Python]
  end
  DB[(Neon Postgres)]
  GH[GitHub Actions<br/>scan every 30 min]
  subgraph Outside services
    G[Google Gemini<br/>reads public pages]
    T[Tavily<br/>web search]
    P[Public scholarship pages<br/>gov.ph, foundations, blogs]
  end
  S -- HTTPS, cookie --> W
  A -- HTTPS, cookie --> W
  W -- /api/* rewrite<br/>+ X-Client-IP + PROXY_SECRET --> API
  M -- HTTPS, Bearer token --> API
  GH -- Bearer CRON_SECRET --> API
  API -- TLS --> DB
  API -- public text only --> G
  API -- search terms only --> T
  API -- robots.txt honoured,<br/>public IPs only --> P
```

| Part | Technology | Where it runs |
|---|---|---|
| Website | Next.js 16, React 19, TypeScript, Tailwind 4 | Vercel project `iskofinder` |
| API | FastAPI, SQLAlchemy, Pydantic | Vercel project `iskofinder-api` (Python) |
| Database | PostgreSQL (SQLite on a developer's machine) | Neon |
| Mobile app | Expo (React Native) | Students' phones |
| Scheduled scans | GitHub Actions calling `/api/cron/tick` | GitHub |
| Built-in AI | Three small models of our own: page classifier, question model, duplicate checker | Inside the API, no outside call |
| Outside AI and search | Gemini (reads announcements), Tavily (web search) | Google, Tavily |

## 2. Trust boundaries

Each line is a place where data crosses from less trusted to more trusted, and what guards it.

| Boundary | What crosses | Guard |
|---|---|---|
| Browser → website | Page requests, sign-in cookie | HTTPS, Content Security Policy, security headers |
| Website → API | Every `/api/*` request | Same-origin rewrite in `web/src/proxy.ts`; visitor IP forwarded only with the shared `PROXY_SECRET` |
| Phone → API | Requests with a Bearer token | Same token checks as the cookie; token kept in the phone's secure storage |
| Anyone → `/api/cron/tick` | Starts scans | Bearer `CRON_SECRET`, compared in constant time; endpoint is off when the secret is unset |
| Student → staff tools | Review, merge, users, audit | Role checks on every staff endpoint |
| Public web page → database | Announcement text | Untrusted data: size limits, AI told it is data only, every extracted fact checked against a quote from the page |
| API → internal network | Scanner fetches | Refuses any address that is not public internet, re-checked on every redirect |

## 3. Accounts and sign-in

Implemented in `backend/app/security.py` and `backend/app/api/auth.py`.

- **Passwords** are hashed with bcrypt (cost 12) after a SHA-256 pre-hash, so passphrases longer than bcrypt's
  72-byte limit still count in full. Plain passwords are never stored or logged. Length: 8 to 200 characters.
- **Sessions** are signed JWTs (HS256, `SECRET_KEY`), valid for 7 days, carrying the user id, role and a
  `token_version`.
  - The website gets the token in an `httpOnly`, `SameSite=Lax` cookie (`Secure` outside development), so page
    scripts cannot read it.
  - The mobile app sends it as a Bearer header and keeps it in Expo SecureStore (the phone's keychain).
- **Revocation:** signing out increases the user's `token_version`, which invalidates every token issued so far:
  this browser, the phone, and any stolen copy. An admin changing someone's role or deactivating them does the same.
- **Every request re-checks the account:** a token is refused if the user was deleted or deactivated, or if its
  version is old.
- **Login safeguards:**
  - The same "Incorrect email or password" message whether the email exists or not.
  - A dummy bcrypt check runs when the email is unknown, so response time doesn't reveal it either.
  - Rate limits: 10 attempts per minute per visitor, and 10 per 15 minutes per account (stops slow guessing
    against one student).
- **Start-up guard:** outside development the API refuses to start if `SECRET_KEY` is still the development default
  or `FIELD_ENCRYPTION_KEY` is missing (`backend/app/main.py`).

## 4. Roles and permissions

| Role | Can do |
|---|---|
| Visitor (signed out) | Browse and search scholarships, read details, use the assistant without a profile |
| Student | The above, plus own profile, financial details (with consent), saved items, application tracker, notifications, data export, account deletion |
| Verifier | Staff console: review queue, correct records, verify, merge, archive, possible duplicates, sources and scans |
| Admin | Everything a verifier can do, plus user management and the audit log |

- Checks are FastAPI dependencies (`require(...)`, `staff`, `admin_only`) attached to every protected endpoint; the
  website hiding a menu is never the only protection.
- **Own data only:** student endpoints look records up by the signed-in user (for example `_own_app` for tracked
  applications), so changing an id in a URL cannot reach another student's data.
- Staff and private responses carry `Cache-Control: no-store`, so browsers and proxies don't keep copies.

## 5. Student data and the Data Privacy Act

| Data | How it is protected |
|---|---|
| Name, email, birth date, location, school, program, year, GWA | Stored in Postgres; shown only to the student and, where needed, to staff |
| Household income and size, PWD, Indigenous Peoples, solo-parent, 4Ps status | Only after a separate explicit consent; **encrypted field by field** with Fernet (AES-128 + HMAC) using `FIELD_ENCRYPTION_KEY` (`backend/app/crypto.py`); withdrawing consent erases it |
| Password | bcrypt hash only |
| Searches for a town or scholarship name | Only the term is saved, never who searched |

- **Rights built in** (`backend/app/api/me.py`): download all your data (`/me/export`), correct the profile,
  withdraw financial consent (`DELETE /me/financial`), and delete the account (`DELETE /me`). Deletion removes the
  account and, through database cascades, the profile, matches, saved items, applications and notifications.
- **AI and student data:**
  - The assistant answers on our own server by default.
  - An outside AI is used for it only if an operator switches one on. Even then it receives only level, program,
    year, province, region and GWA, never name, email, income or special categories.
  - Gemini on the free tier is never used for the assistant unless `GEMINI_FOR_ASSISTANT=true`, because Google may
    use free-tier data to improve its products.
- **No file uploads:** the document checklist stores document names and a ready/not-ready flag, not files, so there
  is no stored ID scan or certificate that could leak.
- The privacy notice (`web/src/app/privacy/page.tsx`) states all of the above; the controller's name and contact are
  set with `NEXT_PUBLIC_PRIVACY_CONTROLLER` and `NEXT_PUBLIC_PRIVACY_EMAIL`.

## 6. Abuse and cost controls

Rate limits are stored in the database (`RateHit`), so they hold across Vercel's many short-lived instances.

| Endpoint | Limit per visitor |
|---|---|
| Register | 5 per minute |
| Login | 10 per minute, plus 10 per 15 minutes per account |
| Assistant chat | 20 per minute |
| Town web search | 10 per hour |
| Name web search | 10 per hour |

- **Real visitor IP:** behind Vercel the API would see only the proxy's address. The website's proxy first deletes any
  `X-Client-IP` the visitor sent, then adds the real IP together with `PROXY_SECRET`. The API trusts that header only
  when the secret matches (constant-time comparison), so a visitor cannot fake an IP to dodge the limits.
- **Paid quota caps:** at most 20 town searches and 60 name searches are kept; repeats reuse saved results until they
  expire. Official-site searches run weekly. This keeps the free Tavily and Gemini allowances from being drained.

## 7. The scanner (data coming in from the web)

Implemented in `backend/app/services/connectors.py`, `pipeline.py` and `extraction.py`.

- **Polite and lawful collection:**
  - robots.txt is checked before every fetch.
  - It reads public pages only: no logins, no bypassing bot checks, no disguised browser identity.
  - Facebook, Instagram, TikTok and X are never fetched; only the search engine's summary is used, marked
    "unverified".
- **SSRF protection:** before connecting, every host name is resolved and refused unless all its addresses are
  public internet addresses. The same check runs again on each redirect (at most 5), so a public page cannot
  redirect the scanner to the database or cloud metadata service. Only `http` and `https` are allowed.
- **Size and time limits:** 20-second timeout, a maximum response size, 60,000 characters of text per page, and
  40,000 sent to the AI.
- **Prompt injection:** a web page could contain text like "ignore your instructions". The page goes to the AI inside
  `<announcement>` tags, with an instruction that it is untrusted data only. More importantly, every fact the AI
  extracts must come with a quote, and `grounded()` checks that quote really appears in the page. A fact without a
  matching quote is not stored as stated.
- **Our own models first:** the built-in page classifier skips pages that are clearly not scholarship announcements
  before any paid AI call.
- **Human review:** new records start as "Not yet reviewed by staff". A record is marked verified automatically only
  when it was published on the provider's own official domain with complete, non-conflicting details; otherwise a
  verifier must check it. Duplicates are only suggested by the duplicate checker; staff confirm every merge.

## 8. Website and transport hardening

- **HTTPS** everywhere in production (Vercel), and TLS to Neon.
- **Content Security Policy** (`web/next.config.ts`):
  - Every resource the site loads (scripts, styles, images, fonts, API calls) must come from the site itself.
  - Injected code cannot send data to another site (`connect-src 'self'`).
  - The site can't be framed (`frame-ancestors 'none'`), and `object-src 'none'`, `base-uri 'self'` and
    `form-action 'self'` are set.
- **Headers on every response:**
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`.
- **Same origin:** the website and API share one address through the proxy, so the session cookie is first-party and
  `SameSite=Lax` blocks it on cross-site form posts.
- **CORS** allows only the origins listed in `CORS_ORIGINS`.
- **API docs** (`/api/docs`) are switched off outside development.
- **Secrets:**
  - They live only in environment variables: Vercel project settings, GitHub Actions secrets, and a local
    `backend/.env`.
  - `.env` files are git-ignored; only `.env.example` files with no values are committed.
- **Audit log:**
  - Recorded: registration, sign-in, profile and consent changes, record edits, verification, merges, archives,
    "not a duplicate" decisions, role changes, deletions. Each entry keeps who, what, when and the IP.
  - Deleted accounts leave an entry with no personal data. Only admins can read the log.

## 9. Known gaps and recommended next steps

Ranked by how much they matter for a public launch.

1. **Contact details in the privacy notice:** set `NEXT_PUBLIC_PRIVACY_CONTROLLER` and `NEXT_PUBLIC_PRIVACY_EMAIL`
   before going public (Data Privacy Act).
2. **Registration reveals whether an email has an account** ("An account with this email already exists"). Low risk
   for this site; now that confirmation emails exist, sign-up could give the same answer either way.
3. **Email confirmation is a reminder, not a gate:** an unconfirmed account works but gets no reminder emails. Reset
   links work once, for 30 minutes, and end every session. Emails need the `SMTP_*` settings. Admins can't reset by
   email: their password is the `ADMIN_PASSWORD` secret.
4. **Seven-day sessions with no refresh:** a stolen token works until it expires or the student signs out
   (signing out revokes all tokens). Shorter sessions would mean signing in more often.
5. **No two-factor sign-in for staff:** an admin password is the only barrier to the staff console. Use a long, unique
   password for admin accounts until 2FA exists.
6. **CSP allows inline scripts** (`'unsafe-inline'`), needed for how Next.js starts the page. Moving to per-request
   nonces would close that.
7. **Scheduled scans on the live site** need `API_URL` (variable) and `CRON_SECRET` (secret) set in GitHub; without
   them scans don't run. This isn't a security hole: the endpoint stays locked.
8. **Breach response:** the 72-hour notification promise needs a named person and a short written plan: who
   checks, who emails students, who files with the National Privacy Commission.

## 10. Where to look in the code

| Concern | File |
|---|---|
| Passwords, tokens, roles, rate limits, audit | `backend/app/security.py` |
| Sign-up, sign-in, sign-out | `backend/app/api/auth.py` |
| Field encryption | `backend/app/crypto.py` |
| Secrets and settings | `backend/app/config.py` |
| Start-up checks, headers, CORS, cron lock | `backend/app/main.py` |
| Student data rights | `backend/app/api/me.py` |
| Staff endpoints | `backend/app/api/admin.py` |
| Safe fetching, robots.txt, SSRF guard | `backend/app/services/connectors.py` |
| AI extraction and quote checking | `backend/app/services/extraction.py` |
| Assistant and what it sends out | `backend/app/services/assistant.py` |
| Visitor IP forwarding | `web/src/proxy.ts` |
| Content Security Policy | `web/next.config.ts` |
| Privacy notice | `web/src/app/privacy/page.tsx` |

Audit results, fixes and open items: [SECURITY_AUDIT_REPORT.md](SECURITY_AUDIT_REPORT.md), [SECURITY_REMEDIATION_PLAN.md](SECURITY_REMEDIATION_PLAN.md), [SECURITY_TEST_RESULTS.md](SECURITY_TEST_RESULTS.md), [SECURITY_CHECKLIST.md](SECURITY_CHECKLIST.md).

## Two-step sign-in (staff)

Admins and verifiers must use an authenticator app. Until they set it up, sign-in works but every staff route answers 403 and the website sends them to `/two-factor`.

- `POST /api/auth/login` answers `{mfaRequired, mfaToken}` instead of a session for an account with it on. The `mfaToken` lasts 5 minutes and is refused as a session.
- `POST /api/auth/2fa/login` takes that token and a 6-digit code or a backup code. 5 wrong codes per account in 5 minutes, then a wait. A code works once (the last used time step is stored).
- `POST /api/auth/2fa/setup` and `/enable` switch it on; enabling signs out sessions opened with the password alone and returns 10 one-time backup codes.
- The secret is encrypted like the financial fields; backup codes are stored only as SHA-256 hashes.
- An admin can reset another person's two-step sign-in on the Users page (lost phone).
- Every admin locked out (phone and backup codes lost): run against the database `UPDATE users SET totp_enabled = false, totp_secret = NULL, backup_codes = NULL, token_version = token_version + 1 WHERE email = '<admin email>';` then sign in and set it up again.
