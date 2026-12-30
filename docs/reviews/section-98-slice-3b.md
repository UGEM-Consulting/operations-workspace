# Section 98 slice 3b, Load recovery: review

Dec 29, 2026. Range dea0540c..a626d082 (approve, reopen, Driver told, Copy amounts, clearing inside approvals). Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** All nine are fixed in the commit “Section 98 slice 3b: fixes from the review”.

## Should fix (all fixed)
1. **Copy amounts named a rate cut nobody paid**, on a load that wasn’t delivered (engineer, architect, tests). The calculation now answers what each cut really took (`amounts.cuts`), approvals keep it, and Copy amounts and the figures’ words use it. The new test also found that the calculation numbered costs by position; it uses their ids now.
2. **Driver told overwrote a newer record and brought back cleared words** (engineer, privacy, security). The record has its own version, moved by a correction and by Clear; an older dialog is a 409. The column is in 3b’s own migration, not merged yet.
3. **Copy amounts had no way by hand** when the browser refuses (ux, wording). The text shows below, to select.
4. **Edit details said to put the load back** when an approval makes that impossible (engineer).
5. **The copy result could go unannounced** (accessibility).
6. **Whoever approved wasn’t told who can clear** (wording). Said in the history, the refusal and on the cost.
7. **A correction of Driver told read as a changed amount** (wording). “Correction: Ivo Lark told $1,740.00, in person”.
8. **“A former user”** is “someone who left”, as elsewhere (wording).
9. **Rules without a test** (tests): choices cleared in approvals, a cost’s name on a draft and after removal, the approval’s own minute, a load that wasn’t delivered, a driver who pays or owes, an older Reopen.

## Later
Fixed with the rest: the area doc on what an approval keeps, and that its stored shape is permanent; “company pays” and the truck owner in Earlier approvals; links underlined, Clear name’s label; rows for How and What they said; one list of ways a driver was told in the API.

Open: the Finished list doesn’t show a driver not told yet; the states where amounts can be edited, and the choices with no usual receiver, are written twice in the API; no demo record for approving without the broker’s answer or for a driver who couldn’t continue.

## For the user
Should “Who agreed” at the broker be clearable inside approvals? The rules sheet’s Clear list leaves it out, so it isn’t.

## Dropped
- A cleared cost name must be typed again in Edit amounts: the same rule as a cleared reason.
- Clear name also empties a newer name: the dialog says it is removed for good.
- No time zone in the copied time: the sheet’s example has none.
- “Clear note” on what a driver said: the sheet’s words.
- Fields the page needs from the API: the API goes first, and staff can’t open the page before slice 4.

## Pass 2 (Dec 29)
All nine confirmed fixed, except one of the new tests: a recovery driver’s cost was larger than their pay, so it couldn’t tell “pays a cost” from “owes”. Fixed in the next commit, with three Later items: the text to copy is a labelled field a keyboard can select, a rate cut split between two payers has a test, and so has the 300-character limit on what a driver said.
