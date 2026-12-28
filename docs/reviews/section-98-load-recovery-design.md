# Section 98, load recovery: design review (Dec 28, 2026)

Rules sheet: [section-98-load-recovery.md](../workflow/sheets/section-98-load-recovery.md). Screens: docs/load-recovery/pages109.cjs (23 screens). Every finding is a row in the [review log](../workflow/review-log.md), "Section 98 design".

**Pass 1:** seven reviewers (UX, accessibility, wording, value and structure, security, privacy, database) and the judge. No Blockers, 31 Should fix, 6 Later. All 31 are fixed in the sheet and screens. The ones that mattered most:
- **A load that is never delivered** charged the first driver for miles nobody drove ("owes $2,500" when nobody was owed anything). Those miles now come off the broker's rate cut first.
- **"It adds up"** failed as soon as the company paid part of a driver's pay. There is one check for every case now, with seven worked examples as the API's first tests.
- **Copy amounts** worked on a draft, so a driver could be paid amounts nobody had approved. It is on finished recoveries only.
- **Reopening** could leave "Driver told" on an amount that had changed. Each approval is numbered and kept, and a new one starts as not told.
- **Notes and history** could show Dispatch a driver's pay or health. Readers get a fixed list of facts, and a manager's note is private unless ticked.
- **The Telegram message** would have carried a driver's name and a typed place. It says the truck, city and state only.
- **Drivers** stayed blocked until the money was settled, and could be given two loads at once.

**Pass 2, the fixes only:** five reviewers, covering all seven angles. No Blockers. Eleven loose ends, all fixed: putting back a wrong "delivered", a first driver who stops again, what a finished recovery still allows, clearing a note, whose text goes when a driver's file is deleted, the leftover of a small rate cut, and wording. These last fixes were checked by the design session, not by another pass. The judge wasn't run again.

**Checked by eye:** every screen at its own size; the main pages at 390px in a real phone frame; the states in dark. **Not checked:** the other pages in dark. Nothing is built, so no tests were run.

**The map and the spreadsheet (Dec 28):** the user sent a picture of their spreadsheet and asked for the miles from a map. Added: miles from openrouteservice, the percent the company keeps, a carrier found by the broker, and the load, MC and broker on the list. Three reviewers read only this addition (amounts and structure, security and privacy, UX with accessibility and wording). No Blockers; their 17 Should fix and 4 Later points are fixed or in the sheet. The fixes were checked by the design session, not by another pass, and the judge wasn't run. No real name from the spreadsheet is in the design. Afterwards the user asked to see the map itself: a drawn route (OpenFreeMap) was added to Price and miles and the recovery's page, and the load number made clearer. The user then said drivers aren't in the workspace yet, so every driver is typed first, and the workspace's own checks on driver records became a later slice. Two reviewers read the map and the typed drivers: no Blockers, 13 Should fix, all fixed. The fixes were checked by the design session only.

## Judgement calls for the user
Each has a default in the sheet's "Decisions for the user".
| Question | Options | Recommended |
|---|---|---|
| A recovery driver agrees to less than pay by miles | the first driver gets the saving, or the company | the first driver: they also pay any extra |
| A broker's rate cut after an accident | damage on the claim and lateness on the recovery, or all on the recovery | split, so nothing is charged twice |
| The Telegram group's message | truck, city and state, or also the driver's first name and last initial | truck, city and state: department groups get no names today |
| Another driver takes a truck owner's truck | refuse, as Dispatch does, or allow with "The owner agreed" | allow with the tick: a sick owner is a likely case |
| The Claims row and the driver's Safety card | build now, or after the first month's use | after the first month |
| When the company keeps a percent, who bears it | the first driver pays the extra on the whole agreed pay, or only on what the recovery driver really gets | the whole agreed pay: otherwise the company keeps nothing |
| Miles from openrouteservice, and Open map in Google Maps | use both, or keep typing the miles | use both: only a city and state, or a ZIP, is sent |
