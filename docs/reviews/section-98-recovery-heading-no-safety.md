# Load recovery: its own menu heading, no Safety question, no lawyer reminder (Dec 30, 2026)

Range e7614c3e..e6f42fb0. Reviewers: engineer, architect, tests, ux, accessibility, wording. The findings agreed with each other, so the session checked each against the code itself instead of running a judge.

**Verdict:** no Blockers, 2 Should fix, 4 Later (the same finding from several reviewers counted once).

| # | Severity | Type | Finding | Outcome |
|---|---|---|---|---|
| 1 | Should fix | wording | "Another truck: ask Jo about this one" didn't say what to ask | fixed: "ask Jo about driving hours, and the broker about this truck" |
| 2 | Should fix | test-gap | The readers' LOAD_GIVEN check passed whatever metadata was sent | fixed: each reader's must be exactly empty |
| 3 | Later | test-gap | No test read an event kept from when Safety was asked | fixed: API and web |
| 4 | Later | design-mismatch, wording | The screens' source, the sheet's name rule and its slice 8 notes still told the old way | fixed: said beside the source, and the sheet corrected |
| 5 | Later | scope-value | Correcting only the truck asks for the hours tick again | kept as it was: the user removed only Safety's part |
| 6 | Later | deploy-overlap | On staging, an open page or the older web is refused, or can't read the options, until both parts are on the new version | accepted: minutes, staging only; production has never had load recovery |
