# Section 93 slice 4: alerts that reached nobody

Reviewed Dec 23, 2026 (19a47bc9..916cdf2e). Reviewers: engineer, architect, tests, UX, accessibility, wording, database, privacy; then the judge.

**Verdict:** ready after the Should fix items. No Blockers. Database and privacy found nothing.

## Should fix (all fixed)
1. [missing-state] Look at links opened lists that leave the record out: decided applications, scheduled removals, people leaving or gone, COIs (ux, architect, engineer).
2. [limit-accounting] An alert was listed though another copy was dropped because the matter was already done (engineer).
3. [wording] A driver's skipped reminder got the staff's advice, and a failed message with the same code could hide it (wording, ux).
4. [wording] "Look for what came in that day" on a line that covers 7 days (wording).
5. [wording] "Claims from Telegram" for the page called From Telegram (wording).
6. [limit-accounting] A finished setup or removal also leaves a notice in the manager's bell, so it reached someone (architect).
7. [test-gap] No test that System health's answer has these alerts (tests).
8. [test-gap] A driver's own reminder was never tested (tests).

Item 4 changes approved words; the sheet's "As built, slice 4" has the new ones.

## Later
1. [accessibility] Links with the same name: fixed.
2. [wording] A daily Safety message called "Daily or weekly summary": fixed.
3. [wording] "safety Managers": fixed.
4. [wording] Applicants' advice didn't say what they weren't told: fixed.
5. [limit-accounting] A truck group change can be listed when its only recipient made it: later.
6. [test-gap] Other bell notices, and a real IT alert's copies: fixed.
7. [demo-gap] The demo's lines weren't checked: fixed.
8. [test-gap] A new alert with a bell notice, or a new outbox, is added by hand: later (a proposed check).

## Dropped
- One flag from the API for "nothing set up": the API only orders by it and the web only words it.
- "Show 2 more" naming what it opens: it is right under its card's list.

## Pass 2 (the fixes only)
Engineer (with the architect's findings), tests, and UX (with wording): everything fixed, nothing new broken. One Later item: a scheduled removal whose day has come, or an application sent again, has moved to the page's usual list; the comment and it.md now say so.
