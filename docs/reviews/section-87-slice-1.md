# Section 87 slice 1, Accounts register: open and find (code review, Dec 22, 2026)

Range 17712572..2906e7f9. Sheet: docs/workflow/sheets/section-87-register-actions.md.

## Pass 1
- **Reviewers:** engineer, architect, tests (always), security (what the reader may do is sent by the API), database (raw SQL and the answer's shape), UX, accessibility, wording (the page changed). Not privacy: nothing new is kept or sent outside.
- **Verdict:** ready to merge after the Should fix items. No Blockers.

### Should fix (all fixed)
1. Not a mailbox promised a flag that often never comes, and the saved line didn't say where the row is. The dialog and the line now follow the row: it leaves the register, is flagged, or stays. The approved screen "Not a mailbox asks first" has the same flaw.
2. No mailbox while an open removal lists the account was enforced only in the browser. The API now sends canRecordMailbox and refuses the save (409) by the same rule.
3. The focus was lost on closing a refused dialog whose row had gone. It goes to the row, its neighbour or the list.
4. Search missed a number typed with +1.
5. A leaver's last day was worked out twice, and Compared with RingCentral showed one never known. One leftDays in open-work.ts.
6. "Theirs" and "their manager" didn't say whose. The line names the person.
7. Swapped reason sentences would have passed the test. Each is checked word for word.

### Later
Fixed too: an older API's missing answer about a seat, the year of a last day (here and on Compared with RingCentral), the focus after saving seats from "Not checked", focus taken from Search by a late refresh, Clear search's height on a phone, two emails sharing a row id, hasSeatNumber by billing, and the leftOn and two-leavers tests.
Left for slice 2: sharing the focus handling and the phone's Show list with Compared with RingCentral.

### Dropped
- The emergency administrator's 403 test not checking the table: the guard refuses before anything runs (the check was added anyway).
- Refused dialogs without an automated test: on the staging test list and in the proposed checks.

Phone rows use the shared Table's stacked rows, as Compared with RingCentral does, not the drawn cards: the sheet asks for the same pattern.

## Pass 2 (fixes, b1c3caa2)
Engineer, architect, tests, UX, accessibility and wording: every pass 1 finding is fixed, no Blockers.
- Should fix (fixed): the new refusal didn't say what or where on the two compare pages. It now names the email or number and IT tasks; Compared with RingCentral starts it with the number, and Compared with Google refreshes its list.
- Later (fixed): the focus when Close is pressed before a slow refresh lands, and after moving to another tab; a test proves again that a mailbox on a finished removal stays one.
- Later (slice 2): withoutMailbox works out the next state in the web; if the register's states change, the API should send it.
