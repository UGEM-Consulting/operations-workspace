# Section 94 slice 1: Security history

Reviewed Dec 24, 2026 (8dfbe39a..66e99bef). Reviewers: engineer, architect, security, privacy, database, tests, UX, accessibility, wording; then the judge.

**Verdict:** ready after the Should fix items. No Blockers. Security, privacy and database found nothing. Visual check: 280 page loads, nothing new.

## Should fix (all fixed)
1. [missing-state] A department added together with its files said only "Safety added" (engineer). Now "Safety added with files".
2. [accessibility] The tick, the tabs, Show and page numbers threw the page back to the top, above the lock alerts (accessibility). Measured in the demo at 390 and 1366: true before, gone after. A page number now goes to the card's heading and is read out.
3. [missing-state] The trusted-devices tick snapped back until the server answered (accessibility, ux).
4. [wording] The empty list said "choose All" on All, and never named the hidden device sign-ins (wording).
5. [test-gap] The equal-times test didn't check the order by id (tests).

## Later
1. [security-boundary] "Not in this history" follows the person's current role, so a demoted administrator gets none (privacy, wording): a question for the user.
2. [accessibility] FilterBar's Clear, and page numbers on other lists, lose the focus; a filter's result isn't read out: later. Page numbers on this list: fixed.
3. [test-gap] What the page does when the history can't be read, filters together on page 2, action titles with a code: fixed.
4. [wording] "The locks above" with no locks; "Forwarding off no longer confirmed": fixed.
5. [scope-value] GET security's 100 events once this web is in production; escapeLike to common: later.
6. [missing-state] Units' Only mine tick snaps back the same way: later.

## Dropped
- A test of the emergency sign-in message's link: it shares one line with the administrator's, which is tested.
