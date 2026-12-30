# Section 98 slice 2b, Load recovery: review

Dec 29, 2026. Range 56b89a22..56c20ad1 (another stop, didn’t go, the first driver going on, a carrier, Put back). Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** All twelve Should fix items are fixed in the commit “Section 98 slice 2b: fixes from the review”.

## Should fix (all fixed)
1. **Edit details changed a truck without asking Safety** (architect, engineer). It no longer copies the truck to a recovery driver. The truck Safety said yes to is refused there, with the Edit to use, and what was typed stays.
2. **The first driver’s pay disappeared once they finished the load** (engineer).
3. **What happened mixed two stops** (ux). After “stopped again” it shows the new problem, and says the note and exact place are about the first stop.
4. **A later stop’s place couldn’t be corrected** (ux, engineer). Price and miles has it. The miles and pay come with 3a’s Edit amounts, as approved.
5. **A carrier named like an accounts-only MC couldn’t be recorded** (engineer, architect, security).
6. **Asked drivers’ answers were removed without saying so** (wording, ux).
7. **Mark as not needed named a menu item a new one doesn’t have** (wording).
8. **Miles refusals differed on the page and from the API** (wording).
9. **Who sees a stop’s reason** wasn’t under the field or in the area doc (privacy). The reason is also out of the history now.
10. **Lost focus** after The broker found a carrier, Add price and miles, Cancel (accessibility).
11. **Untested endings** (tests): Put back after a second stop, the first driver going on after another one, a load ending with a carrier.
12. **New routes missing** from the refusal tests (tests).

## Later
Fixed with the rest: one holder at a time in the database, older versions and two people at once tested, the note when a truck change clears the ticks, wordings, the busy condition and the clearable kinds in one place, one kind of history event for drivers and carriers.

Open: correcting a stop’s reason (slice 8), a shared `change()` (slice 3a), demo records for Put back blocked and Put back to Finding a driver.

## Pass 2 (Dec 29)
All twelve confirmed fixed. The fixes caused two small problems, fixed in the next commit: a wrong truck type couldn’t be corrected after Edit under Recovery driver (architect), and the history called the last stop’s place the first driver’s (wording). Fixed with them: Edit details names the note and exact place of the first stop (ux), one sentence for another truck (wording), and the last small tests (tests).

## Dropped
- One more broker question after “didn’t go”: the build follows the sheet, which compares with the truck and MC that stopped last.
- Hiding the truck fields in Edit details: the refusal keeps the typed text.
- Masking a carrier’s name: decided already, it is a company.
- An empty holder’s name in the list: nothing empties it before slice 8.
