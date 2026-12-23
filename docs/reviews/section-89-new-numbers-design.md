# Design review: section 89 Part 2, Choose a number as RingCentral's New Numbers (Dec 23, 2026)

**What changed:** the user showed RingCentral's own Add Users and Select Number windows and said "no need for number inventory". Choose a number now buys one of RingCentral's new numbers: State, then Area code with its city ("312 - Chicago", searchable), then a set of numbers with Show 20 / 60 / 100 and Change set. When few numbers are free, RingCentral adds nearby area codes (708 under 312). Type, City, toll-free and the account's unassigned numbers are gone. The user's private JWT app settles decision 1 (a private app per account).

**Reviewers:** review-ux, review-wording and review-security. Security was added because the change credential can now spend money. Accessibility, architect, privacy and database were left out: no new kind of control, no new module, no personal data in the sets, and no new table beyond the pending-buy count.

**Screens:** RcActPickerStartScreen, RcActPickerScreen, RcActPickerTakenScreen, RcActPickerEmptyScreen, RcActPickerMcScreen, RcActPickerPhoneScreen, RcActBuyUnknownScreen (new), RcActOptionsScreen, RcActTestScreen, RcActRefusalsScreen, RcActAssignedScreen. RcActPickerTollFreeScreen was removed.

## Findings and fixes
| id | Severity | Finding | Fix |
|---|---|---|---|
| security-1 | Should fix | The client sends the number id, and nothing ties it to a set the API offered | Sets are kept on the server, in memory, for 15 minutes per checklist and account. Buy accepts only an id from them ("Pick a number from the list.") |
| security-2 | Should fix | The 5-a-day count was checked and raised in separate transactions, so two checklists could both pass, and a crash went uncounted | A pending buy is written under a lock on the account's row in step 1. It is dropped only on a definite "nothing bought". The day is the workspace's day |
| security-3 | Should fix | After UNKNOWN, the lease ran out and a second buy was possible | Choose a number stays off on that checklist until a read shows the number or IT presses Checked in the Admin Portal. Every press reads the user back first |
| ux-1 | Should fix | The first number of a fresh set was picked for IT | Nothing is picked in any set, and Buy and assign stays disabled until IT picks |
| ux-2 | Should fix | No screen for "RingCentral didn't answer" | RcActBuyUnknownScreen |
| ux-3 | Should fix | Refusals still had "A number someone here holds" | Removed |
| wording-1 | Should fix | "20 new numbers for 312 - Chicago" when 15 were 708 | "20 new numbers: 5 in 312 - Chicago, 15 in a nearby area code (708)". Test changes: "Found new numbers for 312 - Chicago" |
| wording-2 | Should fix | One action had three names | "Bought and assigned" on the line, the status line and Activity, with the account's name for an MC |
| wording-3 | Should fix | Old Assign and "moving numbers" words | Test row: "The role allows giving out numbers". The sheet says Buy and assign throughout (the route stays /assign) |
| security-4 | Later, done | Staging buy count scope | One count across every staging account, refused before reserve, tested at 0 |
| security-5 | Later, done | Lookups were not limited | DTO-checked state id and area code, URLSearchParams, at most 60 an hour per person |
| ux-4 | Later, done | The 5-a-day limit was only seen on Buy | "1 of 5 bought today in this account" in the dialog. At 5, Choose a number is off on the step |
| wording-4 | Later, done | "Buy it" had nothing for "it" to point to | "Buy the number in the Admin Portal". The taken text matches the sheet |
| wording-5 | Later, done | "give it back" and a price not yet checked | "it may add to the bill", and "take the number off them or release it" |
| ux-5 | Later | With Show 100 on a phone, the button sits far below the list | Left for the build: keep the dialog's buttons fixed at the bottom on a phone |

## Open, for the user
- **NumberLookup:** RingCentral must grant it to each change app before slice 5. If it says no, Choose a number can't be built and buying stays in the Admin Portal.
- **5 buys a day per account** (default, confirm).
- **Test buys on staging:** each one is real, approved by the user and released by hand afterwards (default, confirm).
- **Adding RingCentral users and their license type** (RingEX, Video Pro+, Video Pro) is not included. It would need its own approval.

## Judge (after the fixes)
No Blockers. All 15 fixes were checked as in. Three fixes had left other parts of the sheet behind, and they are now fixed:
- The Checked in the Admin Portal press got its own route, `POST …/buy-checked`, in the route list and the emergency refusals.
- The staging test-number list at MCs applies to recording only. Buys come under the one RINGCENTRAL_TEST_BUYS count.
- The pending buy has a table, rc_number_buys (slice 5), with its migration, a rollback that refuses, a unique open buy per checklist and 90 days' keeping.

Later, also done:
- The picker screens' descriptions say "after IT picks".
- The hourly sweep writes UNKNOWN for a buy left by an API that died.
- Still open for the build: with Show 100 on a phone, the dialog's buttons should stay fixed at the bottom.
