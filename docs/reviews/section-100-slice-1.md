# Section 100 slice 1 review: Edit amounts in a window (Dec 30, 2026)

Range 873013ed..4adcf226. Reviewers: engineer, architect, ux, accessibility, tests. Three of them found the same main problem and no two disagreed, so the session checked each finding against the code itself instead of running a judge.

**Verdict:** no Blockers, 3 Should fix, 4 Later.

| # | Severity | Type | Finding | Outcome |
|---|---|---|---|---|
| 1 | Should fix | stale-version | Reload inside Estimate miles closed both windows and left the page unable to scroll | fixed: Dialog counts the open dialogs |
| 2 | Should fix | missing-state | A change by someone else found while typing: the warning that reloading clears the text was out of sight on a phone | fixed: the footer says it; closing asks as usual |
| 3 | Should fix | test-gap | The visual check no longer opened Edit amounts | fixed: checkAmounts in check-visual.mjs opens, measures, types, keeps and discards |
| 4 | Later | accessibility | Keep editing went to the top of a long form | fixed for every Dialog: back to the last field |
| 5 | Later | stale-version | Closing an outdated window left the page behind old | fixed: it refreshes. The other load recovery dialogs still do this | 
| 6 | Later | test-gap | A missing amount's button and its field could drift apart | fixed: the new check presses one |
| 7 | Later | scope-value | The old address is kept only for dev and staging tabs | open: delete it once load recovery is on main |

**Pass 2 (the fixes, by the engineer reviewer):** all fixed; 2 small leftovers, also fixed: Keep editing goes to the title when the last field was disabled since, and the visual check keeps errors thrown while the window opens.

**Found by the new visual check step:**

| # | Severity | Type | Finding | Outcome |
|---|---|---|---|---|
| 8 | Should fix | state | A second Esc with no click or key between closed any Dialog without an answer and left the page locked (there before this change) | fixed: Dialog takes Esc itself; the check presses it twice |
| 9 | Should fix | test-gap | The browser's own Leave site? question held the visual check for good | fixed: the check answers it |
