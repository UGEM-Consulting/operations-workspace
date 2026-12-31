# Section 99 slice 7, People: review

Range ba64d272..fb1ce80b, Dec 30, 2026. Reviewers: engineer, architect, database, privacy, tests, ux, accessibility, wording; then the judge. Accessibility and privacy found nothing.

**Verdict:** no Blockers, 4 Should fix, 7 Later. Every Should fix is fixed, and all but one of the Later ones.

1. S99-7-1 scope-value (Should fix; architect, engineer): The People list was rebuilt on every render, on every tab. Now: fixed (built once per answer; 500 people from 158 to 15 ms).
2. S99-7-2 missing-state (Should fix; ux, engineer): No email or number broke the page when a refresh lost what Google and RingCentral say. Now: fixed (missingShown; seen in the demo with the answer lost and back).
3. S99-7-3 missing-state (Should fix; database, ux, engineer): An email kept open for someone showed as their Company email and hid Not recorded. Now: fixed.
4. S99-7-4 test-gap (Should fix; tests): Company listing where someone works and no account is had no test. Now: fixed.
5. S99-7-5 missing-state (Later; engineer): An open move with new accounts still says to ask the manager. Now: fixed in slice 8 (coming).
6. S99-7-6 wording (Later; wording): Someone here with no MC shows only their position, not No MC yet. Now: fixed.
7. S99-7-7 scope-value (Later; ux): A row can match a search or company on an account it doesn’t show. Now: fixed for a search; a company’s stay in Accounts.
8. S99-7-8 design-mismatch (Later; ux): Phone rows differ from the approved cards, not in the sheet. Now: fixed (in the sheet).
9. S99-7-9 duplicated-rule (Later; architect): The provider names and the company filter are written again in people-words.ts. Now: fixed.
10. S99-7-10 test-gap (Later; tests): The order of main, own, another company’s and shared is only partly tested. Now: fixed.
11. S99-7-11 test-gap (Later; tests): Search never by who else has it, and an extra number, are untested. Now: fixed.

Dropped: nothing outright; the same finding from several reviewers is one row.

Pass 2 (engineer, architect, database, tests, ux; the fixes only): every one fixed, nothing broken.
