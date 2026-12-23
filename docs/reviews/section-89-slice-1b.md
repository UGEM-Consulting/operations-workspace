# Code review: section 89 slice 1b, MCs' own RingCentral connections (Dec 23, 2026)

**Change:** rc_connections with encrypted credentials, Add with the guide, Test (with whose account it is) and Remove, in Settings › RingCentral. Sheet: docs/workflow/sheets/section-89-ringcentral-mcs.md. Reviewed at cddc043a.

**Reviewers:** engineer, architect, database, security, privacy, tests, ux, accessibility, wording, then the judge. Pages and dialogs were seen in the demo at 1920, 1366 and 390px, with no sideways overflow.

**Verdict:** no Blockers. 9 Should fix, all fixed in the commit after the review, with 9 of the 10 Later items.

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Should fix | An app made in the main company's account passed as the MC's own when the main account couldn't be asked | The test stops at MAIN_UNKNOWN, reads nobody and keeps no account id. With no main account set up, only the other MCs are compared |
| 2 | Should fix | A pasted JWT was lost without a question after Back | Closing asks from either step while anything pasted is there |
| 3 | Should fix | A failed test that isn't a refusal left no trace on the MC's page | An alert with what failed and the guide's step, and "last test …, something failed"; the "more than read" warning stays too |
| 4 | Should fix | Another account didn't say how to recover | "… then remove this connection and add it again with the new credentials." |
| 5 | Should fix | Focus was lost after Test, after Cancel from a row's menu and after a second removal | Focus returns to the Test button, the row's menu button or the page's title |
| 6 | Should fix | "Settings below" went to the top of the page (two elements with id main) | The section has its own id and takes focus |
| 7 | Should fix | Remove opened on its input, past the list of what is deleted | Opens on the title |
| 8 | Should fix | The guide's step contradicted the words for some codes | RC_401 is step 5, RC_403 steps 2 and 4 |
| 9 | Should fix | Untested: two tests finding one account at once, the Add request's own refusals, the emergency administrator's paths | Tests added for each |

**Later, fixed now:** a line when the test after saving couldn't run; the main account's own test sends an MC on the same account back to Not tested; "JWT expired" once it has; a connection someone else removed goes back to the list; three wordings; Remove clears the account id, dates and results too, and names the client ID as kept; two adds at once name the field; phone-size row buttons and "Testing…"; the remaining test gaps.

**Later, left:** shared rules for state and refusals (start of 2a), one place for the authenticator code's 403, the credential patterns in the web and the API (1c), and possessive(). Also the stored main account id, which stays the old one if the server's credentials move to another account, until the main test next passes; and Google's page, where "Settings below" has the same duplicate id.

**Dropped by the judge:** "your code wasn't used" (not promised), Remove only in the Danger zone, 403 instead of 404 for other roles (as Google's; the sheet's sentence is corrected).

## Judge (pass 2, on the fix commit)
All 9 fixed, nothing broken, no third pass. Focus after a test that couldn't run was made certain afterwards. **For slice 2a:** when the main account's test sends an MC back to Not tested, its copy and marks must be emptied too, and a read under way must not write.

## After the review (the user, Dec 23): there is no main RingCentral account, only MCs
The main company's row, settings and words show only when its credentials are in the server's settings. Production has none, so its page lists only MCs.
Without those credentials a stored main account id is forgotten too: it would have kept the MC that owns staging's current account from ever connecting as itself. Checked by tests and in the demo; not reviewed by the panel.

## Staging test list
Staging has "main" credentials that belong to an MC's account: the steps below need another MC, or those three settings (RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET, RINGCENTRAL_JWT) removed from staging first (turn Read-only checks off before that, so its copy is emptied).
First: RINGCENTRAL_KEYS_ENCRYPTION_KEY set on staging's API (its own value), and one MC's RingCentral with a private app, a JWT with an expiry date and a test user with a made-up name.
1. Before the key is set: Settings › RingCentral lists the main company, says which key is missing, and Add is disabled. The main company's checks still work.
2. With the key: Add an MC's RingCentral account, choose the MC, read a step's How to do it, Next. Paste something, press Back, then Cancel: it asks before discarding.
3. A wrong authenticator code: refused under its field, the rest stays typed.
4. The right credentials and the test user's email, Save and test: the MC's page opens with every line passed, and only the listed test user counted.
5. The MC's page after closing the result: Connected, the last test's time, the JWT's date. Reload: the result doesn't open again.
6. An app made in the main company's account (if one is at hand), added for another MC: "Another account", still Not tested.
7. Remove: needs the MC's name, goes back to the list with one line, and the MC can be added again.
8. Security history shows both events, with no credential in them.
9. As an IT specialist: no Settings page.
