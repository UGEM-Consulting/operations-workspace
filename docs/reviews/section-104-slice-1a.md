# Section 104 slice 1a: the sign-up link and its page, code review (Dec 31, 2026)

Range 1def6e4b..c33ad57b. Reviewers: engineer, architect, security, privacy, database, tests, ux, accessibility, wording; then the judge.

**Verdict:** ready to merge after the Should fix items. No Blockers. Security and database found nothing to fix before the merge.

## Should fix (all fixed)
1. S104-1: the bot named a sign-up link in the group although it couldn't delete it. It now answers there only once the message is gone.
2. S104-2: IT's alert and the ticket spoke only of a password. Both now name a sign-up link too.
3. S104-3: after a lost answer, a refused email said "can't be reached" for ever. A refusal of the details now brings the form back, filled in, with the error on its field.
4. S104-4: what the page does with each failure moved to sign-up-words.ts, with tests.
5. S104-5: Try again keeps the focus while it tries, and "Open the whole link again" takes it.
6. S104-6: tests for a link sent privately, forwarded, and one the bot can't delete.

## Later
Fixed now as well: S104-7, 8, 9, 12, 13, 14, 16. Half of S104-10.
Left open: the shared Copy button says nothing when a browser refuses the clipboard (S104-10); an error on a field that already has the focus may not be read out (S104-11, the shared Field); more copies of oneLine and of reading a link's secret (S104-15).

## Dropped by the judge
"A new person" in the history (taste; it became "No account yet" anyway); three ways of naming the person who shared the link (as the approved screens); another link opened in the same tab (too rare); common words left out of the names hidden from Claude (as the sheet says); Cyrillic names (already tested; a case was added anyway); the staging list (in the final report); "looks like a password" in Co-driver and guides; a bare 64-letter secret (on purpose).

## Second pass (78711a43)
Engineer, privacy, tests, ux, accessibility and wording checked only the fixes: every finding above is fixed and nothing new broke. One Later, fixed: S104-17, Account security still described IT's alert as about a password only. With no other finding there was nothing for the judge to weigh.
