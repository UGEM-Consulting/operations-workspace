# Section 86 slice 2: code review (Dec 22, 2026)

Change: 459c331d (the seat lines: each seat dialog says what the save does to the account's seats). Reviewers: engineer, architect, database, security, tests, UX, accessibility, wording; privacy left out (nothing new is kept or sent outside, and only IT and administrators get the sign-ins, which they already read). Database and security found nothing.

**Verdict:** ready to merge after the Should fix items. No Blockers.

## Should fix (all fixed)
1. "No free seat" on a seat request looked like ordinary grey text: it is an amber box now, as in the dialogs. The approved request screen has it plain.
2. "Still in use… No seat changes" read as nothing being saved, and contradicted the removal's own words. An add now says the sign-in already has a seat, an end says another open seat uses it, and both that the number of seats used stays the same.
3. "No free seat" now says where Edit is: the Accounts register.
4. Setup's Update showed two scrollbars: the shared dialog's body holds hidden text inside it now.
5. The sign-ins behind each line are tested on the register's own fixture (shared with other capitals, left, suspended, ended).
6. A long sign-in email wraps in the line.

## Later
- Fixed too: the demo test asserts the pools by role; a move between accounts of the same name names the provider; demo requests for "not recorded" and "already has a seat"; one seesSeats for who is sent an account's seats; the sheet's Shared code sentence; a test that a full account still takes a seat.
- Left in the log: a tested function for which lines a request shows.

## Dropped
- No pool asserted on a removal's shared or ended seat: no visible effect.
- The line shows before the sign-in is typed: the sheet says once the account is chosen, and it follows the typing.
- Two new setup rows on one account: one person can hold one open seat per account, so the second can't be saved.
- An account marked "(they have one)": the option says so and the refusal is unchanged.
- "Do this in Truckstop first": section 84's words, and both point to the same work.
- The GM's demo removal carries a pool: demo only, and the GM has no Record dialog.

## Different from what was approved
- The API sends the account's seats and the web words the line, since an administrator can type any sign-in.
- The words in items 1 to 3, and "Uses the last free seat." when one is free.

## Second pass (ded1cf8a)
UX, wording, tests and accessibility: every Should fix is fixed, nothing new. Two misplaced comments tidied.
