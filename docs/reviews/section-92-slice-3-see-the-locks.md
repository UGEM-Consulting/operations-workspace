# Section 92 slice 3: code review (Dec 23, 2026)

Range 0c9ce203..25546b4c. Reviewers: engineer, architect, security, privacy, database, tests, UX, accessibility, wording; then the judge. The reviewers read the code and screenshots and ran nothing. Security and privacy found nothing.

VERDICT: Ready to merge after the Should fix items.

BLOCKERS
None.

SHOULD FIX (all fixed)
1. [missing-state] When a lock after wrong codes ended first and wrong passwords still counted, the warning turned into "Nobody got in" while the page was open, on your own account too (engineer, UX, wording, privacy). The wrong codes now come first, with Secure account, or Account security on your own.
2. [missing-state] A password lock said "can sign in with Google meanwhile" for any link, also when Google sign-in was off or the email had changed (engineer). The API now says whether Google would sign them in (canUseGoogle).
3. [accessibility] In the card for more than 3 people, focus landed on an empty box when a password lock ended (accessibility). It reads "Nothing to do".
4. [design-mismatch] Unlock still said when the lock ends above "There is nothing to unlock any more" (UX).
5. [missing-state] Write my plan was offered with only a password lock, which is never sent (architect). The same for leavers in RingCentral, an older gap.

LATER
- Fixed with the above: your own row says "Another administrator can clear them" for 10 to 19 (wording); a password lock stays out of what Claude gets, tested in the API (tests); slice 4's cleanup list names this slice's temporary code (architect); Unlock may be refused once while both APIs run, in the sheet (database); the checks of the history row wait for it instead of a fixed time (tests).
- Left: a computer where many wrong passwords were typed can stay refused a little after the page says they ended, now written in docs/areas/it.md (engineer, security); a browser clock running fast hides a live lock (engineer, architect, UX); Needs you says "Check with them now" about your own lock (UX, wording); a lock ending isn't announced (accessibility); focus after Unlock goes to the first alert, not the next (accessibility); the refusal for an account that is off is written twice, to share with slice 4 (architect).
- The user's word: for 10 to 19 wrong passwords the button says Unlock and the dialog asks "Clear…?", as drawn (wording).

DROPPED: a 403 test for Unlock (every route's roles are already checked in CI against docs/workflow/route-roles.json); added anyway, since it is one line in the refusal test.
