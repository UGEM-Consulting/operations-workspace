# Section 87 slice 2, Accounts register: Record as closed (code review, Dec 22, 2026)

Range 8aa9b175..b9e3a294. Sheet: docs/workflow/sheets/section-87-register-actions.md.

## Pass 1
- **Reviewers:** all nine: engineer, architect, tests (always), database (a migration and raw SQL), security (two routes), privacy (a leaver's email or number and a note are kept), UX, accessibility, wording (the page changed).
- **Verdict:** ready to merge after the Should fix items. No Blockers. Security and database found nothing.

### Should fix (all fixed)
1. A closed answer hid an account that an open removal began to list later. The open removal comes first now.
2. The dialog didn't say that the email still signs in to a load board seat. It names the account and warns, as the person's page does; it doesn't refuse.
3. The dialog and the saved line were wrong about an account's second value. The dialog says "together" only when both rows close, says who holds or uses the other one, and the saved line names only what is closed now.
4. IT wasn't told that a close at another company can't be taken back from the register. The dialog says only an administrator can, on the person's page.
5. Not closed and Not a company line had no border. They are outlined, as on the approved screen.
6. Numbers, the same person coming back and leaving, and an open removal that doesn't list the account had no test.
7. "A read covers it" was looser than Google's own rule for the main company. Both use one condition (READING_CONNECTION), and the main company counts only while its key is set. Good reads and a refused key are tested; a main company with no key is not.

### Later
Fixed too: Open removal in the refused dialog when someone also uses the account, and its width on a phone; the check and warnings are read with the Note; whose RingCentral to check; keyOf uses phoneKey; the two area docs; two people closing at once is tested.
Left: the page works out who the answer covers (the API could send it); the Keeping records cleanup keeps its own list of sources; the New York day and `without` CLOSED or null have no test; a company mailbox recorded earlier still hides an account an open removal lists later (older than this change).

### Dropped
- The menu's 32px items: the shared menu, older than this change.
- 403 on taking back for a manager: route-roles.json pins it.
- Someone added by hand as already left is covered by an older answer: the approved company mailbox rule.
- A second close of the same account elsewhere answers 409: it is closed already and has no note to replace.
- A note is dropped on Cancel; an open close request stays open: as elsewhere today.

## Pass 2 (fixes, 88f26699)
Engineer, architect, tests, UX and wording: every Should fix is fixed, nothing new above Later.
- Later (fixed): when the second value stays flagged on another record, the dialog no longer lists it as closing, nor says that nothing else will flag it.
- Later (left): no test that the main company counts only while its key is set, nor that Keeping records keeps an answer named only by an IT setup, another company's account or a shared one.
- Found by the tests while fixing: the dialog said an account's second value stays open when it was only an older one on the manager's record or a setup, though the register then showed it Closed. The register and the dialog now share one rule for someone's main email and number (mainKeySql).

## Found on staging (Dec 23, after the merge to dev)
- Should fix (fixed): on an account held only by the manager's record or IT's setup, the dialog didn't warn that the workspace can't check it. closingOf compared the row with a copy of itself, so `closes` was false. It compares by key now, with a test that fails without the fix.

Section 88's second slice (claude/elegant-haslett-422ea7) was built at the same time and touches the same files. Whichever reaches dev second merges the other in: one Closed row, one closing function (closeCompanyAccount).
