# Security remediation plan

Findings refer to [SECURITY_AUDIT_REPORT.md](SECURITY_AUDIT_REPORT.md). Ordered by what to do first.

## Do now (owner actions, no code)

1. **Rotate the admin password (F1).** Set a new `ADMIN_PASSWORD` GitHub secret and rerun the migrate workflow (needs the `sync_admin_password` change in `app/seed.py`; before it, rerunning did not change an existing password). This signs the admin out everywhere and clears two-step sign-in, so set that up again right after. Do the same for any account that used `[old password removed]`. Change the local one too.
2. **Check `SECRET_KEY` on the API's Vercel project (F9).** It should be a random value of 32+ characters, e.g. from `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Changing it signs everyone out once.
3. **Check `CORS_ORIGINS` (F7).** It should list only the website's own address (and nothing, or the Expo dev address, for mobile). Never `*`.
4. **Set `PROXY_SECRET` on both Vercel projects (F15)** to the same random value, so rate limits see each visitor's own address.
5. **Check the Neon connection string uses `sslmode=require`**, and that Neon's IP allow list is on if your plan offers it.

## Done in this change (needs a deploy)

| Finding | Change | Test |
|---|---|---|
| F1 | Password removed from `docs/DEPLOY.md` | - |
| F2, F3 | Connected-address check; NAT64 and mapped addresses refused (`connectors.py`) | 2 tests |
| F4 | Login `next` with a backslash ignored | manual |
| F5, F6 | Only http(s) application links (`schemas.py`, `extraction.py`) | 2 tests |
| F7 | No credentials with a wildcard origin (`main.py`) | 1 test |
| F8 | `permissions: contents: read` in all workflows | - |
| F9 | Warning on short `SECRET_KEY` | - |
| - | 21 security regression tests (`backend/tests/test_security.py`) | all pass |

## Next (needs a decision: cost, infrastructure or policy)

| Finding | Proposal | Trade-off |
|---|---|---|
| F12 | Email verification and password reset through a mail provider (Resend, Postmark, SES) | A paid or free-tier account; a privacy-notice update |
| F13 | Shorten web sessions to 1 day with sliding renewal; keep 7 days for mobile | Users sign in more often |
| F10 | Answer register the same way for new and existing emails, once verification emails exist | Depends on F12 |
| F11 | Replace the account lock with a growing delay, or a CAPTCHA after failures | CAPTCHA adds a third party |
| F14 | Nonce-based CSP in `proxy.ts` | Makes every page dynamic; test carefully |
| F17 | Remove the IP from a user's audit rows after 1 year or on account deletion | Less evidence for old incidents |
| F18 | `MultiFernet` with an old and new key, plus a re-encrypt script | Small code change; key handling procedure |
| F8 | Pin GitHub Actions by commit hash | Manual updates |
| F19 | Upgrade Expo when a release clears the advisories | Wait for upstream |

## Ongoing

- Run `pytest` (includes the security tests), `pip-audit -r backend/requirements.txt` and `npm audit --omit=dev` before each release.
- Add a test to `test_security.py` for every new route that reads or changes a student's data.
- Review the audit log monthly for role changes and source edits.
