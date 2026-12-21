# RingCentral

Read this file before working in this area, and record changes to this area here. AGENTS.md keeps the rules that apply everywhere.

## RingCentral read-only checks
Section 85, option A with C, approved by the user on Dec 21, 2026, for the main company's account first. The rules sheet is docs/workflow/sheets/section-85-ringcentral.md; the screens are Rc*Screen in the Design System, section 85; the design review is docs/reviews/section-85-ringcentral-design.md.

**What is decided:**
- **Reading only.** Nothing writes to RingCentral.
- **The app.** A private, server-only JWT app, made by a dedicated integration user ("UGEM Workspace", no number) with a custom view-only role, never a Super Admin. Its credentials are RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET and RINGCENTRAL_JWT, in host settings only.
- **What is kept.** A named allowlist pick keeps each user's id, extension, name, email, status and type, and their direct numbers, keyed with phoneKey. The rest of the contact block is dropped before saving. Only the latest read is kept. It is emptied when the checks go off or the credential is removed, and after 30 days without a good read.
- **Shared rules, not copies.** Who holds a number comes from the Accounts register (one accountHolders()); line verdicts use one stepVerdict() shared with Google.
- **Staging** reads only the test users in RINGCENTRAL_ONLY_EMAILS, and refuses to start without that list. An unfiltered read of a real account never happens on staging.
- **Each MC has its own RingCentral account** (the user, Dec 21). Each MC is option D, which needs its own approval.

**Still open:**
- which RingCentral plan the main account is on (Core, Advanced or Ultra);
- what slice 1 checks before the checks go on (listed in the sheet's "To verify in slice 1").

**Slices:**
1. Connection and Settings.
2. Checklist lines.
3. Compared with RingCentral, with Use these.

Each slice is recorded below as it is built.

## Slice 1: the connection (built Dec 21, 2026; branch claude/ringcentral-slice-1, not merged)
- **Settings:** RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET and RINGCENTRAL_JWT, all three or none (validateEnvironment refuses a partial set). RINGCENTRAL_API_BASE may only be a localhost fake outside production; production uses https://platform.ringcentral.com. RINGCENTRAL_ONLY_EMAILS (up to 20 test users) is required on staging when the credentials are set, and refused in production. A staging service without RingCentral credentials starts as before.
- **Client** (ringcentral/ringcentral.client.ts, no RingCentral library): the JWT bearer grant with the client ID and secret as Basic auth; the access token in memory only, renewed once at a time (single-flight) a minute before it runs out, and once more after a 401. Every call has a 10-second timeout, TLS verified (Node's default) and redirects refused. A 429 keeps every call back until its Retry-After (a minute when none, 10 minutes at most). Failures are safe codes only (RC_TOKEN_400, RC_TOKEN_401, RC_401, RC_403, RC_429, RC_5XX, TIMEOUT, NETWORK, BAD_ANSWER), never RingCentral's message. pickUser keeps id, extension, name, email, status and type; pickNumber keeps the phoneKey, usage type and user of direct numbers on users and the company's own numbers (forwarded numbers dropped). On staging the extension list is asked per test user's email, one small page only; an answer holding anyone else, or more than one page, stops the read at once with FILTER_IGNORED (fail closed, so staging never pages through real staff), and numbers are read one user at a time.
- **rc_settings** (RingCentralSettings1793890000000): one row, CHECK (id = 1): version, checksOn, readingUntil (for slice 2's read), the last test (counts and safe codes), testPassedAt, refusedAt (when RingCentral first refused the credential) and refusedCode (which refusal: RC_TOKEN_400 the JWT, RC_TOKEN_401 the client ID or secret, kept until a pass and used for the page's and Overview's words), lastFailureCode and the read times. Its rollback refuses once the checks were turned on or the settings changed (version over 1).
- **Routes** (GET and PATCH ringcentral/settings, POST ringcentral/settings/test; SYSTEM_ADMIN): other roles get the guard's 403 (the service also answers 404), as Google's settings do. The emergency administrator may send both writes (EMERGENCY_EXACT names exactly ringcentral/settings and ringcentral/settings/test, never a prefix), as the sheet's table says; nothing else under ringcentral/. Turning the checks on needs a passing test and the JWT not refused ("Connect RingCentral first: run Test connection."), and in slice 1 is refused even then ("The checks come with the next update…"; CHECKS_BUILT in the service and the page, the user's decision Dec 21, so the switch never says on while nothing reads, and the rollback stays open); turning them off never is refused. Slice 2 sets CHECKS_BUILT. Each change is an RC_SETTINGS_CHANGED staff security event (fields and the switch). Test connection: at most 10 per person per 15 minutes ("Too many tests. Try again in a few minutes."); signs in with a new token, reads users and numbers, then the integration user's own extension and authz-profile (a role that can edit, delete, add, manage, or has Users, RoleManagement or AccountAdministration beyond Self is a warning, MORE_THAN_READ, never a failure). A pass connects and clears a refusal; RC_TOKEN_400 or RC_TOKEN_401 marks the JWT refused until a later test passes.
- **Review fixes (Dec 21):** the page is keyed by version only, so a test that changes the state keeps its result dialog; the role warning stays on the page; Test connection is disabled with no credential; the page is worded for what slice 1 does (the approved screens' hourly-read words and the main-company note come back with slice 2); a wrong client ID or secret (RC_TOKEN_401) is worded apart from a refused JWT. Review: docs/reviews/section-85-slice-1.md.
- **Web:** Settings › RingCentral (/settings/ringcentral), the seventh page in Settings' list, no menu item of its own: Not connected (the four setup steps, Test connection, the switch disabled), Connected (Checks with the switch, Technical details) and RingCentral refused the JWT (the alert, the checks paused). Overview: the page's states, and under Needs you a refused JWT (danger) or a JWT expiring within 14 days (warning; danger once expired), read from the JWT's own exp claim. The live demo shows it connected.
- **Still to verify on the real account** (before the checks go on): the sheet's list, plus whether the extension list's email filter works as the client asks it, and the role editor's permission names behind MORE_THAN_READ.
