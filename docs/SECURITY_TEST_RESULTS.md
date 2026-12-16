# Security test results

Run on December 17, 2026, on a local Windows machine against a throwaway SQLite database. No production system was contacted.

## Automated tests

| Suite | Result |
|---|---|
| `pytest` (whole backend) | 145 passed |
| `backend/tests/test_security.py` | 21 passed |
| `npx tsc --noEmit` (web) | no errors |
| `npm run lint` (web) | no errors |

`test_security.py` covers:

| Test | Checks | Result |
|---|---|---|
| `test_forged_and_expired_tokens_are_refused` | `alg: none`, wrong key, expired, garbage, empty token: 401 | pass |
| `test_role_claim_in_token_is_ignored` | signed token saying ADMIN, student in DB: 403 on admin | pass |
| `test_logout_and_deactivation_revoke_every_session` | old token after logout or deactivation: 401 | pass |
| `test_one_student_cannot_reach_another_students_records` | edit, add document, tick document, delete, list, export: 404 or empty | pass |
| `test_role_matrix_for_every_staff_route` (visitor, student, verifier) | every `/api/admin` route: 401 / 403; admin-only routes 403 for verifiers | pass |
| `test_profile_update_cannot_change_role_or_another_user` | `role`, `is_active`, `user_id` in body ignored | pass |
| `test_verifier_cannot_promote_anyone` | verifier PATCH own role: 403 | pass |
| `test_responses_never_carry_secrets` | no bcrypt hash, no secret key in 5 responses | pass |
| `test_cron_and_chat_inputs_are_locked_down` | cron without/with wrong secret: 401; forged `system` chat turn: 422 | pass |
| `test_api_docs_are_off_outside_development` | docs only in development | pass |
| `test_scanner_refuses_internal_address_even_if_dns_check_was_fooled` | real local server; name check bypassed; fetch refused | pass (failed before the fix) |
| `test_internal_addresses_are_not_public` (5 cases) | NAT64, mapped IPv4, metadata, ULA, CGNAT refused | pass (NAT64 failed before the fix) |
| `test_staff_cannot_save_a_script_link` | `javascript:`, `data:`, `file:`, `//host`: 422; https: 200 | pass (accepted before the fix) |
| `test_extracted_link_must_be_a_web_address` | AI-extracted `javascript:` link dropped | pass |
| `test_wildcard_cors_never_allows_credentials` | credentials off whenever `*` is allowed | pass |

## Manual probes of the scanner guard

`_assert_public` was called directly with these targets; all were refused unless noted:
`localhost`, `127.0.0.1`, `169.254.169.254`, `[::1]`, `0.0.0.0`, decimal, hex, octal and short IPv4 forms, `::ffff:` mapped addresses, `10/8`, `192.168/16`, `100.64/10`, `fd00::/8`, `fe80::/10`, `file:`, `gopher:`, `http://user@127.0.0.1`, a `nip.io` name resolving to 127.0.0.1.
Before the fix `http://[64:ff9b::7f00:1]/` was allowed; it is refused now.

## Scanners

| Tool | Target | Result |
|---|---|---|
| bandit | `backend/app` | 7 low, all false positives (random numbers for ML shuffling and rate-limit cleanup, an `assert`, the phrase "person with disability" read as a password) |
| pip-audit | `backend/requirements.txt` | no known vulnerabilities |
| npm audit `--omit=dev` | `web` | 0 |
| npm audit `--omit=dev` | `mobile` | 6 moderate (build tooling; fixes are downgrades) |
| regex secret scan | all commits, all branches | no API keys, database URLs, tokens or private keys. One plain password in docs (F1). No `.env` file ever committed |

## Not run

Load and denial-of-service tests, tests against production, a browser test of the login redirect fix, the mobile app on a device, and paid scanners (Semgrep Pro, Snyk, a DAST tool).
