# Code review: section 89 slice 1c, Replace credentials and the Settings Overview (Dec 23, 2026)

**Change:** Replace credentials for an MC's RingCentral connection, two items per connection under Needs you on the Settings Overview, and the list's states. Sheet: docs/workflow/sheets/section-89-ringcentral-mcs.md. Reviewed at 2ccbb1e2.

**Reviewers:** engineer, architect, security, privacy, tests, ux, accessibility, wording, then the judge. Pages and dialogs were seen in the demo at 1920, 1366 and 390px, with no sideways overflow.

**Verdict:** no Blockers. 6 Should fix, all fixed in the commit after the review, with 6 of the 8 Later items.

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Should fix | A refusal about no field could be off screen on a phone, with focus lost (Add too) | The message takes focus, which scrolls to it |
| 2 | Should fix | The secret's hint and the advice didn't fit a refused client ID or secret, or a new app; the new JWT wasn't mentioned | The hint and "(optional)" follow what was refused and whether the Client ID typed is another app's; the page and the dialog say a new JWT is needed |
| 3 | Should fix | The expiring JWT and wrong-account alerts said to replace the credentials, with no button | Both have Replace credentials |
| 4 | Should fix | "Not replaced" was shown when the answer was lost and it may have saved | "We don't know if it was replaced", where to check, and the page behind reloads. A missing encryption key (503 NO_KEY) still says Not replaced |
| 5 | Should fix | The Overview's row for a refused client ID or secret used the JWT's text | The approved line |
| 6 | Should fix | No test that the new secret and JWT are the ones sent | The fake records what it receives; exact values asserted after Replace, and the new secret is checked for leaks |

**Later, fixed now:** the Client ID field follows a change made by someone else, if it wasn't edited; Cancel returns to the button that opened the dialog; "Main company: checks on" beside a count of accounts; one 14-day JWT rule; Needs you buttons 40px high on phones; a test that Replace on staging keeps the test users.

**Later, left:** Replace isn't disabled without the encryption key (it is refused, no code spent). **Slice 2a must not merge without:** emptying an MC's copy and marks when a passed test finds a different account (now in the sheet; the code comment is corrected).

**Dropped by the judge:** "signed in as UGEM Workspace" (the guide's own words); "Open Bluebird's connection" (as approved).

## Pass 2, on the fix commit (tests, ux, accessibility, wording)
All 6 fixed, nothing broken, no third pass. One new Should fix, fixed after it: the "We don’t know" message pointed to a date with no time; it now points to the line under the MC’s name, and Technical details shows the time too. Also fixed: Add says "We don’t know if it was saved" after a lost answer, the secret’s hint for a corrected Client ID, and a test that a 503 keeps its reason.

## Staging test list
Needs one MC connected on staging (slice 1b's list), and the settings that were the "main" credentials removed first.
1. The MC's page, "…", Replace credentials: the Client ID is filled in, the secret and JWT are empty. Cancel returns to the menu button.
2. A wrong authenticator code: refused under its field, only the code is cleared, and focus is on it.
3. Another Client ID with no secret: "(optional)" goes, and the secret is asked for.
4. A new JWT for the same app, secret left empty, Replace and test: the test's result opens and the page says Connected.
5. Two browsers with the dialog open: replace in one, then in the other. The second is refused, and its pasted JWT stays.
6. Revoke the JWT in the developer console, then Test connection: refused. Settings, Overview: the MC is under Needs you, and its button opens the dialog.
7. A JWT that expires within 14 days: a warning on the list, the MC's page (with a button) and the Overview.
8. Security history shows RingCentral credentials replaced, with no secret or JWT in it.
