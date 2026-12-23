# Section 87 slice 3, Accounts register: Held by 2 people (code review, Dec 23, 2026)

Range e9a418e5..bcde6752. Sheet: docs/workflow/sheets/section-87-register-actions.md.

## Pass 1
- **Reviewers:** engineer, architect, tests (always), database (new SQL and API answer), UX, accessibility, wording (the page changed). Not run: security and privacy (no route, nothing new stored, logged or sent).
- **Verdict:** ready to merge after the Should fix items. No Blockers. Database and accessibility found nothing.

### Should fix (both fixed)
1. Someone whose removal IT finished counted as a holder again until they were marked as left (Remove access now). One their finished removal lists isn't theirs any more; a return reverses that removal, so it is theirs again.
2. The line for two managers' records was unclear, and wrong when a third person holds it. It asks each manager whether it is their person's. These words are new, and are on the sheet.

### Later (all fixed)
Two open setups are both named, and the second one's setup opens from the menu; Not a mailbox is in the menu on these rows; the card says "2 or more people"; two people to correct in the same place are tested, with their order and setups; one helper holds the columns and the key of each kind (keySqlOf, COLUMNS); a count nobody read is gone.

### Dropped
- A removal finished days before a scheduled last day: IT can't finish one that is only scheduled. The case is Remove access now, or the last day itself.

### Decided while building
- An older email or number that IT's newer setup replaced isn't held (the main one counts, as slice 2 decided), so a reused number raises no false warning.
- A number on both IT's finished setup and the manager's record is IT's: the manager can't take it off there.

## Pass 2 (fixes, 4af95235)
Engineer, tests and wording: every item they raised is fixed, and nothing new was found.
