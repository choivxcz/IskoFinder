# Security audit report: IskolarFinder AI

Date: December 17, 2026. Scope: this repository (`backend/`, `web/`, `.github/workflows/`, `docs/`), with `mobile/` reviewed from source only.
Method: source review, local tests against a throwaway SQLite database with synthetic accounts, and free scanners (bandit, pip-audit, npm audit, a regex secret scan over the whole git history).
Production (iskofinder.vercel.app, iskofinder-api.vercel.app, Neon) was **not** tested: no requests with credentials, no scans, and nothing written there.

This report does not claim the platform is secure or cannot be hacked. It lists what was checked, what was found, and what is still unknown.

## Summary

| # | Finding | Severity | State |
|---|---|---|---|
| F1 | Local admin password published in the public repo's docs and git history | High if that password was ever used for the live admin, otherwise Low | Removed from docs; **password rotation needed** (history still holds it) |
| F2 | Scanner could reach an internal address through DNS rebinding | Medium | Fixed, tested |
| F3 | Scanner allowed NAT64 addresses (`64:ff9b::/96`), which can embed internal IPv4 | Low | Fixed, tested |
| F4 | Open redirect after login through `?next=/\evil.com` | Low | Fixed |
| F5 | Staff could save a non-web `application_url` (`javascript:`, `data:`) | Low | Fixed, tested |
| F6 | AI-extracted `application_url` had no scheme check | Low | Fixed, tested |
| F7 | `CORS_ORIGINS=*` would have been combined with credentials | Low (config-dependent) | Fixed, tested |
| F8 | GitHub workflows ran with the default token permissions | Low | Fixed |
| F9 | Weak `SECRET_KEY` accepted outside development | Needs validation | Startup warning added |
| F10 | Registration reveals whether an email has an account | Low | Open (design choice) |
| F11 | Per-account login limit lets anyone lock a known account for 15 minutes | Low | Open |
| F12 | No email verification, password reset or staff 2FA | Medium (missing control) | Staff 2FA done (Dec 17); email verification and reset open |
| F13 | Session tokens last 7 days and are also returned in the login body | Low | Open (mobile needs the body) |
| F14 | CSP allows `'unsafe-inline'` scripts | Low | Open |
| F15 | Client IP on Vercel depends on `PROXY_SECRET`; without it all web users share one rate-limit bucket | Needs validation | Open |
| F16 | Public search-status endpoints reveal whether a town has a pending search | Informational | Open |
| F17 | Audit rows keep IP addresses after an account is deleted | Low (privacy) | Open |
| F18 | Field encryption has no key rotation | Low | Open |
| F19 | Mobile: 6 moderate npm advisories in build tooling | Low | Open |

## Findings

### F1: admin password in a public repository
- **Where:** `docs/DEPLOY.md` line 33 (commit e50c2b6 onward): "Don't reuse the local `[old password removed]`".
- **Weakness:** the repo is public, so the password is readable by anyone, permanently, through git history.
- **Scenario:** if this password (or a close variant) was ever used for the production admin, an attacker signs in as admin and can edit or verify any scholarship, read users, and change roles.
- **Exploitability:** trivial if reused. The login rate limit slows guessing variants but does not stop a correct password.
- **Fix done:** the sentence no longer contains the password.
- **Fix still needed:** change the production admin password now (and the local one), and any other account that shares it. Rewriting git history is possible but does not undo copies already cloned, so rotation is the real fix.

### F2: DNS rebinding past the scanner's network guard
- **Where:** `backend/app/services/connectors.py`, `_assert_public` and `_client`.
- **Weakness:** the address check resolved the host name, then httpx resolved it again to connect. A domain whose DNS answer changes between the two (a rebinding domain) would pass the check and connect to `127.0.0.1` or a cloud metadata address.
- **Scenario:** an admin adds a source, or a web-search result links, to such a domain; the server fetches an internal page and its text may surface in a scholarship record.
- **Exploitability:** needs control of a DNS name and a source or search result pointing at it; on Vercel there is little internal to reach, so impact is limited.
- **Fix:** a response hook `_assert_peer_public` checks the address the connection actually reached, before the body is read, on every hop.
- **Test:** `test_scanner_refuses_internal_address_even_if_dns_check_was_fooled` runs a real local server, disables the name check to simulate rebinding, and confirms the fetch is refused.

### F3: NAT64 prefix allowed
- **Where:** same guard. `64:ff9b::7f00:1` counted as public, but on an IPv6-only network it reaches `127.0.0.1`.
- **Fix:** `_public_ip` refuses NAT64 prefixes and IPv4-mapped IPv6. **Test:** `test_internal_addresses_are_not_public`.

### F4: open redirect after login
- **Where:** `web/src/app/(auth)/login/page.tsx` line 26.
- **Weakness:** `next` had to start with `/` and not `//`, but browsers treat `/\evil.com` as `//evil.com`.
- **Scenario:** a phishing link to the real login page sends the user to a look-alike site after a real sign-in.
- **Fix:** a `next` containing a backslash is ignored. Not covered by an automated test (no web test runner in the project).

### F5 and F6: non-web links
- **Where:** `ScholarshipPatch.application_url` in `backend/app/schemas.py`; `ground()` in `backend/app/services/extraction.py`.
- **Weakness:** any string was accepted as an application link.
- **Impact today:** low. React 19 blocks `javascript:` links, and browsers block top-level `data:` navigation. But the mobile app and future clients would have to defend themselves.
- **Fix:** only `http://` and `https://` links are accepted, in both places. **Tests:** `test_staff_cannot_save_a_script_link`, `test_extracted_link_must_be_a_web_address`.

### F7: CORS wildcard with credentials
- **Where:** `backend/app/main.py`. Starlette echoes the caller's origin when `*` and credentials are both on, which would let any website make signed-in requests. SameSite=Lax cookies limit this, but not for every request type.
- **Fix:** credentials are switched off whenever `*` is in `CORS_ORIGINS`. The web app is unaffected (it calls the API through its own proxy, same origin), and the mobile app uses Bearer tokens, not cookies. **Test:** `test_wildcard_cors_never_allows_credentials`.
- **Needs validation:** the production `CORS_ORIGINS` value.

### F8: workflow token permissions
- `ci.yml`, `migrate.yml` and `scan.yml` had no `permissions:` block, so the token got the repository default. Each now has `contents: read`. Actions are pinned by version tag, not commit hash (open, low).

### F9: weak secret key
- Startup already refuses the development default. A short custom key was accepted. The key's length in production is unknown, so refusing it could take the API down; startup now logs a warning when it is under 32 characters. Check the Vercel value and switch to refusal once it is known to be long.

### F10 to F19 (open)
- **F10:** register returns 409 "An account with this email already exists". Fixing it needs email verification (F12) to keep a good experience.
- **F11:** 10 failed logins per account per 15 minutes blocks the real owner too. Trade-off against password guessing.
- **F12:** no email verification, no password reset, no second factor for admins and verifiers. These are the most valuable controls still missing; they need an email provider.
- **F13:** a stolen token works for up to 7 days unless the user logs out or an admin deactivates them (both revoke every token through `token_version`, verified by test).
- **F14:** Next.js needs inline scripts unless nonces are set up. React escaping is the main XSS defence; no `dangerouslySetInnerHTML` with user or scraped content was found.
- **F15:** `client_ip` trusts `X-Client-IP` only with a matching `PROXY_SECRET`. If that secret is not set on both Vercel projects, the API sees the proxy's address for every web user, so rate limits apply to everyone together. Mobile calls the API directly and is unaffected.
- **F16:** `GET /api/town-search` and `GET /api/web-search` are public. They reveal whether a search for a place or phrase is queued, not who asked.
- **F17:** IPs in `audit_logs` outlive the account. Decide a retention period in the privacy notice.
- **F18:** losing or leaking `FIELD_ENCRYPTION_KEY` has no rotation path (MultiFernet would add one).
- **F19:** advisories are in `@expo/fingerprint` and `react-native-svg` dependencies; the suggested fixes are downgrades. Re-check on the next Expo upgrade.

## Controls verified by tests

All in `backend/tests/test_security.py` (21 tests, synthetic data, throwaway database):

- Tokens with `alg: none`, a wrong key, an expired time, or garbage are refused.
- A correctly signed token claiming `role: ADMIN` still gets only the database role.
- Logout and deactivation revoke every copy of a token.
- Student B gets 404 on student A's application, its documents and its deletion, and sees nothing of A's in their own list or export.
- Every `/api/admin` route returns 401 for visitors and 403 for students; admin-only routes return 403 for verifiers (route list built from the code, so new routes are covered automatically).
- Extra fields (`role`, `is_active`, `user_id`) in a profile update change nothing.
- A verifier cannot promote themselves.
- Responses never contain password hashes or the secret key.
- The cron endpoint refuses a missing or wrong secret; chat refuses a forged `system` turn.
- API docs are off outside development.
- The scanner refuses internal addresses, including after rebinding.

## Reviewed in code only (not tested here)

- Password hashing: bcrypt cost 12 over a SHA-256 prehash; a dummy hash on unknown emails keeps timing even.
- Cookie flags: httpOnly, SameSite=Lax, Secure outside development.
- Field encryption of financial data (`EncryptedString`, Fernet).
- Prompt-injection handling: scraped text is wrapped and marked untrusted, quotes must appear in the source, and the assistant cannot call tools or write data. The assistant gets only public scholarship records and the asking user's own profile.
- The web proxy strips incoming `x-client-ip` and `x-proxy-secret` headers.
- Mobile stores its token in SecureStore and opens links in the system browser.

## Not tested

- Anything in production: Vercel settings, environment values, Neon network rules and SSL mode, GitHub secrets, real traffic.
- Behaviour under load or denial of service (excluded by the brief).
- The mobile app on a device.
- Gemini, Claude and Tavily account settings and their data retention.
