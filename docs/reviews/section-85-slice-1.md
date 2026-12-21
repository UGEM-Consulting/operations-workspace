# Review: Section 85 slice 1 (RingCentral connection)

Range fc21800e..1b3ce570 (branch claude/ringcentral-slice-1), Dec 21, 2026. Rules sheet docs/workflow/sheets/section-85-ringcentral.md.
Reviewers: engineer, architect, database, security, privacy, tests, ux, accessibility, wording; then the judge. Screenshots from the live demo at 1920, 1366 and 390 in all three states and Overview: no sideways overflow anywhere.

**Verdict:** ready to merge after the Should fix items. No Blockers. All nine Should fix items are fixed in "Section 85 slice 1: fixes from the review".

## Should fix (all fixed)
1. **missing-state:** the view was keyed on version and state, so a test that changed the state remounted it. That lost the result dialog, the ROLE warning, an unsaved switch change and focus. Now it is keyed by version only, and the role warning stays on the page as an alert in the Checks card.
2. **privacy-scope:** staging's email filter failed open. Now each test user's email is read from one small page; anything else in the answer stops the read with FILTER_IGNORED, and page 2 is never asked for (tested).
3. **wording:** the page described slice 2's hourly read as live. It is now worded for slice 1 ("Test connection reads RingCentral once, now"; the switch says nothing reads until the next update). The info alert waits for slice 2.
4. **design-mismatch:** Test connection was enabled with no credential. It is now disabled, as on Google's page.
5. **duplicated-rule:** the web worked out the 30-day emptying date itself. That is removed; slice 2's API sends it.
6. **wording:** each failure's words now say what to do next. A wrong client ID or secret (RC_TOKEN_401) has its own headline on the page and on Overview.
7. **wording:** Needs you no longer gives a time; the page shows it with LocalTime. The expiry is a date in Eastern.
8. **test-gap:** the privacy assertion now matches 5550100, not 555.
9. **test-gap:** added a TIMEOUT test, a READ_USERS RC_403 test (with and without an earlier pass), refusals that change nothing, the 429 test asking nothing of RingCentral, and two saves at once.

## Later
- Retry guard, Retry-After default and cap, nextPage, ROLE UNKNOWN and web fallback tests.
- The switch can be turned on in slice 1 with nothing reading, which locks the rollback. **Decided by the user, Dec 21: keep it disabled until slice 2.** Done: the API refuses turning it on (CHECKS_BUILT), and the page shows it off and disabled. The permission names behind the ROLE check are still to verify.
- CONNECTED survives a replaced JWT with no retest: store a hash of the credential with testPassedAt.
- Slice 2: turning the switch off empties the copy and the marks without asking. Ask first, or move it to a Danger zone.
- The Test connection button is 32px on phones (the shared card-header pattern).

## Dropped
- **EMERGENCY_WRITES prefix:** the route-roles snapshot shows any new write it lets through. It was narrowed anyway to the two exact routes (EMERGENCY_EXACT), at no cost.
- **test() doesn't move the version:** intended. Turning the switch on re-reads the test result under FOR UPDATE.
- **Footer "Not built yet":** folded into item 3.
- **Staging list items:** not a code finding; they are in the staging test list.

## Pass 2 (/review-code fixes, range 1b3ce570..8c8ed121)
Reviewers: engineer, ux (with accessibility-1), tests (with privacy-1), wording (with architect-1). Every pass-1 Should fix was confirmed fixed, and no fix broke its callers.
- **New Should fix (wording, inconsistent-terms and misleading-words): fixed without another review, as review.md says.** The refused headline was chosen from lastFailureCode, so a later timeout flipped a refused client ID or secret back to "refused the JWT". The switch and Overview's badge still said "JWT".
  - rc_settings gains refusedCode (the migration isn't merged yet, so it changes in place), set with refusedAt and kept until a pass.
  - The page, the alert, Needs you and the badge ("Client ID refused") are keyed on it, and the switch says "refuses the connection".
  - Tested in both the API and web suites. The rules sheet's Refused line notes the client ID wording.
- **Later, done:** a per-test reset of the Test connection limit; two more fail-closed filter cases (another user, more pages); an emergencyMay test for the exact RingCentral routes; the area doc's stale main-company note.
- **Later, open:** focus can fall to the page if the dialog closes before the refresh lands; the TIMEOUT test doesn't assert that a warning was logged.
