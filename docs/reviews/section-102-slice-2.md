# Section 102 slice 2 review: View Load recovery (Dec 31, 2026)

Range 2dac7b71..9b886e18. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility; a judge checked each finding. Wording wasn't run again: the words are those reviewed with the drawing. No Blockers. Security, UX and accessibility had no findings.

| Ref | From | Type | Severity | Finding | Now |
|---|---|---|---|---|---|
| S102-B-1 | privacy, engineer | privacy-scope | Should fix | an Edit details of only a phone, the exact place, a note, a reason or the claim still gave a viewer a "Details changed" step | fixed |
| S102-B-2 | database | deploy-overlap | Should fix | the deploy and rollback warnings were only in the sheet, so the release list didn't show them | fixed |
| S102-B-3 | tests | test-gap | Should fix | a tick left on a team lead or manager counting for nothing had no test | fixed |
| S102-B-4 | tests | test-gap | Should fix | a cleared note's step staying hidden from a viewer had no test | fixed |
| S102-B-5 | tests | test-gap | Later | refused ticks asserted only 400, not the reason or that nothing was saved or recorded | fixed |
| S102-B-6 | architect | duplicated-rule | Later | the web's roles that include load recovery were typed out twice | fixed |
| S102-B-7 | tests | test-gap | Later | View only's landing page, the claims manager and the emergency administrator weren't covered for this tick | fixed |
| S102-B-8 | tests | test-gap | Later | load-recovery-search.ts had no unit test | fixed |
| S102-B-9 | architect | duplicated-rule | Later | andList repeats listed (now one) and several older private copies | open (Later): the older copies |
| S102-B-10 | architect | scope-value | Later | viewDepartments on every GET /users row is only for the deploy overlap; remove it once no older API can answer | open (Later) |

**Dropped:** a viewer who follows a Load recovery group's link lands on the page that says what they can read, with a way back; they are sent no alerts. The page's closing sentence is the approved one, though Dispatch and Safety read shared notes too.

## Testing section 102 slice 2 on staging

**Before you start:** the API and the web are both on the new commit, the older API has stopped, and administrators have reloaded Staff accounts. Use the staging test accounts and made-up loads only. Have one recovery with a price, phones, a receipt, a shared note, a cleared note and "Driver can't continue".

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Staff accounts, Edit an IT specialist, tick Load recovery under Also view | What it shows, no files choice, and a load recovery line in Never part of view-only access; after Save, "Load recovery" under Also views | Computer |
| 2 | Administrator | Edit a dispatch manager, a Safety Manager and a Recovery manager | "Included in their role." | Computer |
| 3 | Administrator | Edit the Team lead, tick and untick Can also run load recoveries (don't save) | The line under Load recovery changes between their own team only and every team's | Computer |
| 4 | IT specialist | Open Load recovery in the menu, then search, change tabs and open a recovery | Every team's loads, a View only mark, no number in the menu, nothing to press | Computer and Phone |
| 5 | IT specialist | Compare the recovery with a recovery manager's page | No amount, phone, exact place, receipt, note or reason; "You can look, not change" and Back to Load recovery | Computer |
| 6 | Recovery manager | Edit details, change only the driver's phone | No new step on the IT specialist's page | Computer |
| 7 | Administrator | Give a View only account just this tick, and sign in as them | They land on Load recovery | Phone |
| 8 | Administrator | Take the tick off while the IT specialist has the list open; they press a recovery | They are refused | Computer |
| 9 | Administrator | Admin, Security, that person's history | Load recovery added and removed, by whom | Computer |

**Edge cases**
- [ ] The IT specialist opens /load-recovery by its address: the page says "You can read load recoveries, without amounts."
- [ ] Someone with three or four departments: Also views wraps, and that page lists them as "a, b and c".
- [ ] An empty Open tab, and a New, a Not needed and a Finished recovery, read well.
- [ ] An IT specialist with the tick becomes a Team lead: only their own team's loads remain.
- [ ] Someone who never set up two-step gets the tick: they sign in again and set it up.
- [ ] No load recovery alert reaches someone who only views.

**Can't be tested on staging:** the rollback's refusal (a test covers it) and an older API or web during the deploy (read in the code).

**Tested on staging by Claude, Dec 31, 2026 (`d775a823`):** steps 1 to 9 passed, and so did opening /load-recovery by its address and setting up two-step after getting the tick. An IT specialist becoming a Team lead was looked at in the window only, not saved. Not tested there: three or four departments at once, an empty Open tab, and whether an alert reaches Telegram.
