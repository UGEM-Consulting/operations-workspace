# Section 89 guide correction, code review (Dec 24, 2026)

**Change:** the six steps of How to connect an MC’s RingCentral account, corrected from what worked on a real account and RingCentral’s guides (f3bd641e; fixes 9f11d229).
**Reviewers:** engineer, architect, tests, ux, accessibility, wording; judge. No API, data, role or migration change, so not security, privacy or database.
**Verdict:** ready to merge after the Should fix items. No Blockers.

## Should fix (all fixed)
1. Step 4 no longer named the app’s Credentials tab, where the form’s hints and refusals send people. Named again.
2. “Not allowed to read this” (RC_403) ended with no way forward. It now ends with: tell the workspace’s developer.
3. “Can do more than read” gave causes but no action. It now says when to make a new JWT and replace the credentials, and when to remove a permission.

## Later (fixed too)
- Step 5: always set an expiry date (the workspace refuses a JWT that never expires), and it now works on its own when only the JWT is renewed.
- Step 6: a lead-in before the marked test lines.
- The area doc’s line on who makes the app, and the approved screen’s encryption key alert.
- Tests: exactly four permissions; step 6’s titles and steps match the test’s own words.

## Left
- AGENTS.md’s RingCentral sentence still says the integration user makes the app: change it with the user’s word.
- Dropped by the judge: “Workspace read” breaking inside the word at 390px (cosmetic; that line now wraps between words).

## Not proven
Production lists the whole account’s numbers with another RingCentral permission than staging’s per-user read. On the first MC in production, check that Read direct numbers passes; if it is refused, decide with the user, don’t widen the role.

## Pass 2 (fixes, 9f11d229)
Engineer, architect, ux and wording: every finding fixed, nothing broken. One Later (the test did not tie the role note to its steps) fixed in the last commit.
