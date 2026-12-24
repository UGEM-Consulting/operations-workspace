# Section 93 slice 3: words and Try again

Reviewed Dec 23, 2026 (76d2c197..f19f7b40). Reviewers: engineer, architect, tests, UX, accessibility, wording, database, privacy; then the judge.

**Verdict:** ready after the Should fix items. No Blockers.

## Should fix (all fixed)
1. [missing-state] Try again offered when the channel isn't set up and the API always refuses (ux, wording).
2. [wording] Dialog promises a still-needed check some kinds don't have, and 5 tries when a refusal ends on the first (privacy, wording).
3. [wording] "If you've fixed it" never says what "it" is (wording).
4. [wording] REJECTED advice for a message blames the chat when the bot's token can be the cause (engineer, wording).
5. [test-gap] Codes built from an HTTP status escape the words test; HTTP_400, TOKEN_HTTP_403 and others have none (tests).

Items 1 to 3 change approved words; the sheet's "As built, slice 3" has the new ones.

## Later
1. [wording] "Can't reach the service" shown for failures where it was reached (wording, engineer): fixed.
2. [missing-state] No hint to fix the recipient's own problem before the only try (ux): later.
3. [wording] "Fix this first" over text that says to wait (wording): fixed.
4. [wording] Joined job and message advice has two colons (wording): fixed.
5. [accessibility] Messages not delivered title takes focus without room for the top bar (accessibility): fixed.
6. [wording] safety.md and applicant-updates.md list the old codes (privacy, architect): fixed.
7. [test-gap] Try again for an applicant update untested through its route (tests): fixed.
8. [test-gap] Reasons written in SQL and DELETE_* codes aren't covered by the typed list (architect): fixed.
9. [duplicated-rule] FIX_FIRST repeats words from WAITING_HELP and FAILURE_HELP (architect): fixed for WAITING_HELP; the rest later.

## Dropped
- After a refusal the dialog keeps its button: older behaviour, and the reason is shown.
- An old "Changes requested" update can still go after a second review: its text only names the status and the current deadline, so it is still true.
- The dialog's first words come from the page as loaded: true of the whole page, and the API checks again on the press.

## Pass 2 (the fixes only)
UX, engineer, wording and tests: all five Should fix items fixed, nothing new broken. One Later item from the new words, the joined advice reading "If a message failed: if many failed…", now starts "For messages that failed:".
