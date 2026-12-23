# Section 86 slice 1: code review (Dec 22, 2026)

Change: 88a5127d (seats used and free in the Accounts register; a DAT account's number of seats in Lists). Reviewers: engineer, architect, database, security, tests, UX, accessibility, wording; privacy left out (the only new value kept is a seat count, approved by the user). Database and security found nothing.

**Verdict:** ready to merge after the Should fix items. No Blockers.

## Should fix (all fixed)
1. The Number of seats card never said Over, and a cleared number read "Not recorded yet" with no next step. Both pages now take their words from one helper, features/load-boards/seat-count.ts ("3 of 2 seats used · Over by 1").
2. At 390px "Number of seats not recorded" spilled out of its badge (now plain muted text, which wraps, keeping the approved words; Billed per seat likewise) and sign-in emails crossed the card's edge (older; they break now).
3. The account name didn't look like a link: underlined, as drawn.
4. The register's alert gave no step for an account over its seats (older): it has its own sentence, shown only when one is over.
5. seatCount was untested for the GM (never) and administrators (always).
6. Clearing the number was never saved in a test.
7. No Full DAT account in the demo: Cedar DAT. One with no number and a placeholder were added too.

Found while fixing: the first commit had two one-off font sizes, so CI's style check would fail on it. Fixed here.

## Later, done with the fixes
The card's bottom padding; demo-records.test.ts now checks seatCount and billing by role; the service asks billingOf; an archived account's card no longer points to the register; the over line and "Accounts register" are links; tests for capitals, archived accounts and the words; the demo hides sign-ins from managers, as the API does. The register card's description was reworded in plainer words.

## Later, kept
- Over is worked out in the web and in the API's counts.overPaid: settle it with slice 2's seatLine, with the seat-count parity test.

## Dropped
Greyed Save with no error, search skipping Load boards, and a 409 that doesn't refresh: older than this change. (Search is finding 9 of the register review.)

## Pass 2 (63a79dfd)
Wording, accessibility with UX, and tests: every Should fix is fixed, no new Blocker or Should fix. One leftover taken: the over line's link in Needs attention is always underlined. load-boards API suite 23 of 23, web 217 of 217.
