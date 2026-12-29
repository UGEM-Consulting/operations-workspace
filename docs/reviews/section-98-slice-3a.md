# Section 98 slice 3a, Load recovery: review

Dec 29, 2026. Range 49752b3b..7c86a63c (the estimate and draft amounts, costs and who pays, the percent the company keeps, the broker’s money, Edit amounts). Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** All fourteen are fixed in the commit “Section 98 slice 3a: fixes from the review”.

## Should fix (all fixed)
1. **An old choice came back with another amount** (engineer, architect, database). Every change of the price, miles, a pay or the broker’s answer now drops a choice about nothing (`dropIdleChoices`).
2. **The broker’s extra money read as the new price**, and “When” didn’t say when what (wording).
3. **Too many miles said to add the price and miles** (engineer, ux, wording). The real reason shows while typing and on the field.
4. **Price and miles contradicted the amounts once the load ended** (ux). Left out there.
5. **On a phone the estimate came fourth** (ux). It follows the driver’s card; wider screens are as before.
6. **Pay for a part of the trip was called agreed** (engineer, wording).
7. **Every failed calculation said “Finish typing”** (ux, wording). Three cases now, with Try again or Reload. “The drivers of this load changed” is a 409.
8. **“Why not the first driver?” lacked “No medical details.”** (privacy)
9. **The driver cards’ fields didn’t say whose they are** (accessibility).
10. **Zero empty miles was saved as 0 or as none** (engineer, architect). Always none now; nothing saved before this slice was merged, so no old 0 is read.
11. **Put back could leave no miles, and the next delivery was worked out wrongly** (engineer, database). Refused, from Finding a driver too, with where to correct it.
12. **The balance test almost always picked the first driver** (tests).
13. **Money paths without a test** (tests): moved empty miles, another load’s cost and driver, a removed cost’s text, driving on, two drivers.
14. **The new forms weren’t in the shared form table** (architect, tests).

## Later
Fixed with the rest: checks in the database on the broker’s amounts; who may see the new history lines, in the area doc; the rate cut’s line, a carrier’s price in the history and the answer dialog’s words; the body limit of Edit amounts; half a date refused; focus after removing one of 20 costs; the last refusal tests.

Open: allowed states, payers and the 20 costs repeated in the web (3b); a Clear for an Other cost’s name and the words when finished (3b); transactions outside `changeRecovery`; two checks of price and miles, and a price below the rate cut (before 5a); no way to correct an answer from the broker’s card; the phone’s save bar over a focused field; how many queries a page opens; the percent split written twice; a demo record with a moved payer.

## Pass 2 (Dec 29)
All fourteen confirmed fixed. Two small Should fix items were left or caused by the fixes, fixed in the next commit: Give the load kept a choice about nothing (architect, database), and focus was lost after Try again (accessibility). Fixed with them: a saving on a carrier’s price in the history, the reload words after a refused calculation, and which miles to correct when the first driver drove on.

Open: marking a load as not delivered can drop a choice that Put back would need again (say so in its dialog, 3b); the demo’s calculation answer has no assertion.

## Dropped
- Keeping a rate cut after Put back: it is a typed cost, visible and removable.
- Hiding the broker’s person from Claude: no recovery goes to Claude.
- Comparing the two totals on the page: they come from one calculation; its test now varies who pays.
