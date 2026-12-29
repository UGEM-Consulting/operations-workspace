# Review: section 95 slice 1 (four ticks on Close the number, hand-over number by number)

Dec 24, 2026. Range 2cad2b9b..3aca12d7 on `claude/it-task-modal`. Reviewers: engineer, architect, database, tests, privacy, UX, accessibility, wording, then the judge. Security left out: no route, role or sign-in changed.

**Verdict: ready to merge after the 12 Should fix items. No Blockers.** All 12 are fixed in the commit after this range.

## Should fix (fixed)
1. **The RingCentral step's words** (wording, engineer): after a number to keep it said "do the same", and it asked to disable a user there wasn't. Closing is now written out unless it follows the sentence that closes the main number (ringCentralStep, with tests).
2. **A test fixture without a number** (tests): ringcentral-read names the number now, and a case where only another number is handed over.
3. **Correcting a number cancelled its hand-over** (engineer): whoever shares it, and IT's removal, follow the corrected number (followNumber).
4. **Some ticks on a step completed before them** (UX, tests): Update shows the note in place of the ticks; the API takes no change, or all four.
5. **Ticks too close on phones** (UX, accessibility): 44px rows.
6. **Update beside the parts box on phones** (accessibility): under it, full width.
7. **Numbers as typed** (UX): formatted in the step, Update and the side cards.
8. **Reload lost the focus** (accessibility): it goes back to the step's Update; the request page says "Request refreshed".
9. **Reload dropped what was typed** (UX): the message says so first.
10. **Another company's email called "company email"** (wording): named by its company.
11. **Handed-over numbers matched by company name** (architect, engineer): by the account's id; a company with two numbers names the number.
12. **Bring back and the group message untested** (tests): both tested with the main number and with another one.

## Later
- A number corrected while its Close request is open: decide with slice 2.
- Tests: RELOAD on a finished or cancelled request; dropHandOver's number flag; a refused untick.
- The web's four parts and sentence aren't compared with the API's.
- handedOver by kind is still exported; reload() is written twice.
- The ticks' hint isn't tied to their group for screen readers.
- "RingCentral afterwards", "keep using", and the side card's "Remove each" (slice 2).

## Dropped
- 403 tests for the older route (unchanged); demo records for "0 of 4" and "completed before"; keeping the fields after a 409; a "Not saved" title; a second account at one company (allowed).

## Second pass (the fixes, 7c07b959)
Engineer, architect, tests, UX, accessibility and wording checked their own findings: all 12 fixed. No Blockers. The judge was not run: the findings below don't overlap and all but two were simply fixed.
- **Should fix, fixed:** on phones the refusal, with "Reloading clears what you typed here.", opened under the dialog's buttons (UX, accessibility): it is scrolled into view (DialogRefusal).
- **Should fix, fixed:** followNumber had no test for IT's setup still holding the earlier number, or for a correction after the last day (tests): both added.
- **Later, fixed:** ticks made on a step completed before them were dropped when the status went back to Completed (UX).
- **Later, open:** a corrected number and an ended sharing saved at the same moment can deadlock, so one save fails and works on a second try (engineer).
- **Later, open:** someone who left, with their removal finished and both an IT setup and a manager's record: correcting only the record still moves the number for whoever has it now (engineer).
