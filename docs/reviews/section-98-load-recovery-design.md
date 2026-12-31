# Section 98, load recovery: design review (Dec 28, 2026)

Rules sheet: [section-98-load-recovery.md](../workflow/sheets/section-98-load-recovery.md). Screens: docs/load-recovery/pages109.cjs (27 screens). Every finding is a row in the [review log](../workflow/review-log.md), "Section 98 design".

## The full pass (Dec 28, after the map and typed drivers)

The first review, below, read the first design. The map, the percent the company keeps, the broker's carrier and typed drivers came afterwards and were read by two or three reviewers each, never by the judge. The user asked for the section to be reviewed again, so the whole panel read the design as it stood at 92d15997: UX, accessibility, wording, structure and amounts, privacy, security and database, then the judge.

**Result:** 95 findings from seven reviewers became **no Blockers, 36 Should fix and 16 Later**. Of the 36, 28 are fixed in the sheet and the screens, and 8 are the user's to decide (decisions 4 and 14 to 20 in the sheet, and the table at the end of this page).

**The amounts are right.** All ten examples were worked by hand from the rules and hold to the cent, and the amounts on every screen agree with them. What was missing was rounding: it is now written (half up, a price per mile rounded before it is multiplied), with two examples in cents.

**What mattered most, and is fixed:**
- **The Telegram group could still be read for Claude.** A new group is linked with IT help on, any administrator can switch help on, and the claims bot can read any group. The sheet now says this group can never have IT help or claim reports, names the five places that must refuse it, and asks for a test.
- **Typed text could leave the workspace unchecked.** "Mercy Hospital, NE" passed as a city and would have gone to the group, the map service and Google; a truck number was free text. Places, truck numbers and phones now have a form they must match, checked when saved, and the sheet says plainly what that check can't tell (a place's name from a city), so the fields say "City only".
- **Typed drivers' names weren't masked for Claude.** A question to Co-driver that named a typed driver would have sent the name. Slice 1 now adds typed names to the list every Claude use masks with.
- **The Safety question was a name the manager typed.** Safety is now chosen from its accounts, Safety reads in the history who was named, and the tick asks all three things (hold, license, truck out of service).
- **The approver could clear the receipt under their own approval.** After an approval, someone else clears it, and the approval keeps who added and cleared it and why. Clear now also covers typed reasons, which went into approvals for good.
- **Driver told could land on the wrong approval,** and receipts added inside the unsaved Edit amounts form would have lost the form. Both are settled.
- **Copy amounts' text wasn't written.** Listing each amount beside the costs invited whoever pays to take the costs off twice. The text is written and drawn.
- **Slices 1 to 3 were each well over three days,** and four actions sat in no slice. They are cut into 1a, 1b, 2a, 2b, 3a, 3b, and the map into 5a (the miles) and 5b (the picture).
- **Screens:** New load recovery is one form, not a half-drawn second one; the reason list for "Driver can't continue" is drawn; Finished keeps What happened; steps are named as the states; Finished and the readers' page are drawn on a phone; Call is a 44px link that shows the number; the map has Show whole route; "Open map" says it is Google Maps and a car route.

**Not fixed, on purpose:** Edit details is ruled in the sheet but not drawn. The Amounts card with a carrier is in words only. The 16 Later items are in the log's Later list.

**Checked by eye and by measure:** every screen at 1920, 1366 and 390px in light, and in dark at 1366 (phones at 390), before and after the fixes. No screen scrolls sideways at any width, the browser reported no errors, and every control has a name. **Not checked:** nothing is built, so no tests were run; the fixes were checked by this session, not by a second pass of the reviewers.

**Proposed checks** (in the log): a list of what each Telegram group purpose may be read for; name columns against the masking list; a script comparing a sheet's quoted words with the screens; a script listing buttons and states with no screen; names that are English words.

**After the full pass:** the user said the map must be used inside the workspace, not in a new tab. The Open in Google Maps link is gone, Price and miles shows the map from the start, and the picture is built right after the miles (decision 16 is settled). Checked by the design session only.

**Approved by the user Dec 28, 2026.** The answers are in the sheet under "What was decided". Drivers with records and the Claims row left this section, and the group message no longer names the truck.

## Earlier the same day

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
| Miles from openrouteservice | use it, or keep typing the miles | use it: only a city and state, or a ZIP, is sent |

**From the full pass.** The sheet's decision number is in brackets.
| Question | Options | Recommended |
|---|---|---|
| The group message (4) | with the truck, as drawn, or without it ("New load recovery LR-0014. Lincoln, NE…") | without: a truck number points to one driver for anyone who knows the fleet, and the truck is one press away |
| Drivers with records, slice 8 (14) | keep it in this section, as drawn, or take it out to a section of its own | take it out: it is a second design, larger than a slice, and nothing breaks while it waits |
| The Claims row and linking, slice 7 (15) | keep it here, or a short sheet after the first month | after the first month, keeping only the typed claim number with its reminder |
| A typed driver's details (17) | kept as the company's record, like a claim's typed driver, or removed after 3 years | kept: nothing more to build; the other way is a slice of its own, with nothing due before Dec 2029 |
| How recovery managers learn of a report (18) | Telegram only, or also a bell notice | Telegram only, with the form saying so |
| Times (19) | the receiver's time as typed, or each person's own time | the receiver's time: nobody converts a rate confirmation by hand, at the cost of "in 17 hours" |
| The role's name in role lists (20) | "Recovery manager", as drawn, or "Load recovery manager" | "Load recovery manager" in lists, where it sits beside "Recovery code used" |

For 14 and 15 the screens still show what was drawn, so each can be judged by eye. For 17 to 19 the sheet and screens already follow the recommended way.
