# Section 93 slice 2, messages that wait, 7 days and Needs you: code review (Dec 23, 2026)

**Range:** 7bb55657..ce625207. **Reviewers:** engineer, architect, database, privacy, tests, ux, accessibility, wording, then the judge. Security wasn't run: no route, role or sign-in rule changed.
**Verdict:** no Blockers, 3 Should fix, all changed in the fix commit.

## Should fix
1. "Account turned off" was read from why a message failed, not from the account. Someone who blocked the bot and left later kept the page amber with nothing to do, and Try again spent its one retry for nothing; an account turned on again left the page green over a message that can be sent. One rule in health/outboxes.ts (TURNED_OFF) now goes by the account today, for the count, the badge and Try again. A Safety reminder can't be tried again, so one refused for its person stays out of the count.
2. On a phone a line ended with a bare "Not offered". It says "Try again: not offered" again.
3. The banner had no test with Telegram missing while messages wait, nor for a late job with only turned-off accounts. Added.

## Later
4. The home page's numbers had no test: added for the API's answer and for the tile's sum.
5. "Last 7 days, 8 waiting" could be read as 8 more: now "Including 8 waiting".
6. The home page counts the outboxes twice, and leaves out what waits without saying so if that read fails.
7. A Safety reminder refused because the person's role changed says "Account turned off" (slice 3).
8. "Set up the bot again" doesn't say where (approved words; slice 3).
9. Every button is only "Try again", with nothing naming its message (slice 3).
10. A wrong demo value for the new fields was dropped silently: the demo test now checks the values.

## Dropped
- One shared component for a table and its phone list: decide if slice 4 needs a third.
- The refusal checked by its words, not 409: the new test checks the 409 and that nothing was spent.
- The staging test list: it goes in the final report.

## Pass 2 (ce625207..ea020e23)
The engineer, accessibility (for the label the four reviewers raised) and tests checked the fixes: all three Should fix are fixed, and nothing broke. One new Later for slice 3: a message refused while its account was off, and on again now, still says "Account turned off" beside Try again.
