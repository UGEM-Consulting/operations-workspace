# Section 100 slice 3 review: New claim in the large window (Dec 30, 2026)

Range 6b2def36..0db78b67. Reviewers: engineer, architect, tests, ux, accessibility. Several found the same problems and no two disagreed, so the session checked each finding against the code itself instead of running a judge.

**Verdict:** no Blockers, 12 Should fix, 7 Later (the same finding from several reviewers counted once).

| # | Severity | Type | Finding | Outcome |
|---|---|---|---|---|
| 1 | Should fix | missing-state | Asked while Co-driver is open, "Discard unsaved changes?" was hidden behind the chat on a phone or tablet | fixed: the chat closes first; checked in sight |
| 2 | Should fix | missing-state | IT's Co-driver, which an administrator gets here while Co-driver for claims is off, covered Start claim | fixed: the same marks on its button and panel |
| 3 | Should fix | missing-state | Back from a claim just started showed the old list, its report still offering Start a claim | fixed: the list is read again |
| 4 | Should fix | missing-state | A list that can't load took a form opened by its address away with it | fixed: claims/error.tsx, as IT tasks has |
| 5 | Should fix | design-mismatch | The menu marked Claims while the page behind was From Telegram | fixed: the sidebar follows the page behind |
| 6 | Should fix | design-mismatch, accessibility | "It's a different claim" and "Use policy" were small and beside the text on a phone | fixed: under the text, full width and 40px |
| 7 | Should fix | design-mismatch | Fields of one row stood at different heights | fixed, as in Edit amounts |
| 8 | Should fix | accessibility | A handled or gone report wasn't announced | fixed |
| 9 | Should fix | test-gap | A refused Start claim wasn't tested | fixed |
| 10 | Should fix | test-gap | A handled and a gone report weren't opened; the demo couldn't show the first | fixed |
| 11 | Should fix | test-gap | Back with typed text wasn't pressed | fixed |
| 12 | Should fix | test-gap | The report's words in the form, and which page is behind, weren't checked | fixed |
| 13 | Later | duplicated-rule | The Discard question was written twice | fixed: ui/discard-question.tsx |
| 14 | Later | duplicated-rule | Co-driver had its own copy of the report id check | fixed |
| 15 | Later | scope-value | docs/areas/it.md didn't mention the window's second use | fixed |
| 16 | Later | accessibility | Cancel, then Keep editing, went back to Cancel instead of the field | fixed |
| 17 | Later | accessibility | Co-driver's own Close, and the two alert buttons, lost the focus | fixed |
| 18 | Later | test-gap | Co-driver open beside the window wasn't checked | fixed |
| 19 | Later | test-gap | Back's retry wasn't tested when it is cut short | fixed |

**Pass 2 of slices 2 and 4 (the same reviewers):** all fixed but one: Add existing dispatchers' refusals still weren't tested. Now they are (a refused add, lists that can't load), with the focus after a choice and which team is ticked from a team's page. Not opened by the visual check: New announcement when Telegram isn't set up, or no team has a group.
