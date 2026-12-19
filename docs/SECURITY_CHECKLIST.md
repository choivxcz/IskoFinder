# Security checklist

Tick each box before a public launch, and again after big changes. ✅ checked in this audit · ⚠️ owner must check · ❌ not in place yet.

## Accounts and sessions
- ✅ Passwords hashed with bcrypt (cost 12)
- ✅ Login rate-limited per IP and per account
- ✅ Tokens signed, expiring, revoked on logout, deactivation and role change
- ✅ Role read from the database, not the token
- ⚠️ Live admin password changed after F1
- ⚠️ `SECRET_KEY` is random and 32+ characters
- ✅ Email confirmation and password reset by emailed link (tested); needs `SMTP_*` set on the API
- ✅ Two-step sign-in required for admins and verifiers (tested)
- ⚠️ Every staff account has set it up (Users page, Two-step column)

## Access control
- ✅ Every admin route blocks visitors and students; admin-only routes block verifiers (tested)
- ✅ Students reach only their own applications, documents and export (tested)
- ✅ Profile updates cannot change role or owner (tested)
- ✅ Admins cannot demote themselves

## Data
- ✅ Financial fields encrypted at rest
- ✅ No secrets in the repository or its history (apart from F1)
- ⚠️ `FIELD_ENCRYPTION_KEY` set on Vercel and stored somewhere safe
- ⚠️ Neon uses SSL and a strong password
- ❌ Encryption key rotation
- ❌ Retention period for audit-log IP addresses

## Web
- ✅ Security headers: nosniff, frame denial, referrer policy, CSP
- ✅ Only http(s) application links accepted
- ✅ Login redirect stays on the site
- ✅ CORS never combines `*` with credentials
- ⚠️ `CORS_ORIGINS` lists only the website
- ⚠️ `PROXY_SECRET` set on both Vercel projects
- ❌ CSP without `'unsafe-inline'`

## Scanner and AI
- ✅ Scanner refuses internal addresses, including after DNS rebinding (tested)
- ✅ Scanner respects robots.txt and caps page size
- ✅ Scraped text treated as untrusted; quotes must match the source
- ✅ The assistant cannot change data and sees only public records plus the asker's profile
- ⚠️ AI provider accounts: spending limits set, data-retention settings reviewed

## Operations
- ✅ API docs off in production
- ✅ Cron endpoint needs `CRON_SECRET`
- ✅ Workflows use read-only tokens
- ⚠️ `CRON_SECRET` set in GitHub and Vercel
- ⚠️ Privacy contact set (`NEXT_PUBLIC_PRIVACY_CONTROLLER`, `NEXT_PUBLIC_PRIVACY_EMAIL`)
- ✅ `pytest`, `pip-audit` and `npm audit` clean, apart from the mobile advisories
