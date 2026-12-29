# Section 99 slice 1 (One rule): code review, Dec 29, 2026

**Verdict:** no Blockers; 6 Should fix, 9 Later. Range 931f9876..29f4db0a. Reviewers: engineer, architect, database, privacy, tests, UX, accessibility, wording; then the judge. No security reviewer: no route, role or upload changed.

## Should fix (all fixed)
- S99-1-1 [wording] Advice on a leaver's own RingCentral user doesn't say which user to disable (wording).
- S99-1-2 [missing-state] A renamed leaver's Google account doesn't show or find its main address (ux).
- S99-1-3 [wording] Paused Google account worded differently from RingCentral's (wording).
- S99-1-4 [test-gap] "No buttons on a refused key" test can't fail (tests).
- S99-1-5 [test-gap] Hiding an answered leaver's Dispatch group row is untested (tests).
- S99-1-6 [test-gap] Own user on a company line, answered unrecorded number and unknown status untested (tests).

## Later
- S99-1-7 [missing-state] Leaver's enabled user not counted when their number is recorded for someone here (engineer): later (slice 2).
- S99-1-8 [missing-state] Leaver's address as an alias of a company mailbox reads Left, still active (engineer): later (ask the user before slice 2).
- S99-1-9 [late-response] Group row ignores a newer read of one person (engineer): fixed.
- S99-1-10 [accessibility] Focus lost when Read now finds the key refused (accessibility): fixed.
- S99-1-11 [duplicated-rule] Google's paused repeats pausedReason across two reads (architect): fixed.
- S99-1-12 [duplicated-rule] RingCentral rule still inside the private rows() (architect): later (first step of slice 2).
- S99-1-13 [missing-state] Matching rules don't explain answered accounts missing until the next read (ux): fixed.
- S99-1-14 [test-gap] register()'s setupAt and leftWhen untested (tests): later (slice 2).
- S99-1-15 [demo-gap] Demo tests pass if paused or ownUser is dropped (tests): fixed.

## Dropped, with why
- An end date for Google's stored copy while a key stays refused: the rows were kept before, and the sheet gives the 30-day end to RingCentral only. A question for the user before slice 2.
- Hiding "Couldn't read the Dispatch group" while a key is paused: it explains why the last good read has no group rows.
- A read from before they left shown as Matching: not one of the five changes; the sheet notes it for slice 2.
- A leaver's own RingCentral user whose email is now a company mailbox: a mailbox record doesn't say who can use that phone user, so it stays listed.
- A removal that lists only the email isn't an answer for the RingCentral user; the next good read clears it.

Database and privacy found nothing.

## Pass 2 (17cda975, the fixes only): wording, UX, tests
Fixed: S99-1-1 to S99-1-5, and S99-1-6 but for its company line. No Blockers. Three new Should fix and one Later, all fixed in the next commit:
- [wording] "confirmed closed" in both Matching rules is no word the workspace uses: now "recorded as closed" (slice 3 renames it with the rest).
- [accessibility] A renamed account's main address had no place to wrap in the Google cell: it wraps, 0px sideways at 390, 1366 and 1920.
- [test-gap] The company-line test couldn't fail: its number was already on the leaver's own user, and the suite's rows() hides a row keyed by a user's id. A new case reads every row; it fails with the rule removed.
- [accessibility, Later] After a read that failed, choosing a paused account moved the focus to its alert: no longer.
