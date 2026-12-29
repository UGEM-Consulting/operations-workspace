# Section 99 slice 2 (The register's states): review

Pass 1, Dec 29, 2026, range e2ffca5d..ec4d2965. Reviewers: engineer, architect, security, privacy, database, tests, ux, accessibility, wording; then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.**

## Should fix (all fixed)
1. S99-2-1 wording: a leaver's own user that is on said "don't turn it off" when people here use the number. Now: disable their own user, not the one with this number.
2. S99-2-2 missing-state: a row a removal or another company's record had closed came back to Check by hand with no button, and the save refused it. IT can now record it as closed again; that answer counts, and Not closed takes it back.
3. S99-2-3 missing-state: a leaver's user with no leaver's row vanished when its copy ended. Now under Check by hand, with why nothing is read.
4. S99-2-4 db-integrity: the 30-day clean-up could delete the users to keep, because rows are stamped at a read's start. It always asks which to keep.
5. S99-2-5 role-scope: the emergency administrator got which numbers RingCentral's read has. What the dialog needs is no longer sent to them, on either route; a test compares their answers with and without RingCentral's copy.
6. S99-2-6 role-scope: the new route is in route-roles.json, with 403 and 200 over HTTP.
7. S99-2-7 privacy-scope: a kept user goes at the next clean-up (5 minutes) once IT answers, or the person is back or deleted.
8. S99-2-8 missing-state: the other half of an account at another company that someone here has, or a company line, no longer holds back Record as closed.
9. S99-2-9 wording: own-user rows say only that the number isn't on that user, and never "but it is on".
10. S99-2-10 missing-state: the row names the account whose checks are off, also for people at the main company's domain.
11. S99-2-11 design-mismatch: a row of its own opens a removal only when that removal lists the number (the engineer's fix; the judge would never open one), else Compared with RingCentral.
12. S99-2-12 privacy-scope: admin.md, the checks switch and the refused alert say what stays and until when.
13. S99-2-13 accessibility: the mailbox warning is tied to the first field.
14. S99-2-14 design-mismatch: Last read is under the tabs.
15. S99-2-15 test-gap: proof for "off", two accounts, the other half, seats, two holders, counts, old reads, and the exact fields answered.

## Later
Fixed with the rest: 16 a colleague's sign-in day and address, 17 one date for the order, 18 Not closed on a row already in a list, 19 search by the address shown, 20 a name for Google's search area, 21 "Over by" once, 22 the wording, 25 the small tests, and of 23 the second comparison per page. Left: when the old Needs attention goes (23, decide in slice 3), and the row key written several times (24).

## Dropped by the judge
- NO_USER for an extension that isn't a user: true of it, and the sheet doesn't flag it.
- A test that finds another RingCentral account keeps nothing: that copy belonged to another account.
- Removing a connection turns an answered account back to Off: as the as-built note says; told to the user in the report.

## Pass 2 (Dec 29, range ec4d2965..972a27db, all nine reviewers on their own findings)
Every pass 1 finding is fixed. No Blocker, so no third pass. New, from the fixes, all fixed in "fixes from the second check":
- S99-2-26 missing-state (ux, architect, engineer): a leaver's user under Check by hand because its copy ended offered Compared with RingCentral, which can't show it. No button now; the row says which RingCentral to check.
- S99-2-27 wording (engineer): Record as closed and Not closed named nobody on a row closed already.
- S99-2-28 missing-state (engineer): Not closed promised to flag a row again whose older answer counts instead. The window now says so. Privacy and the engineer disagreed on keeping the user 30 days to undo it: it still goes within 5 minutes of IT's answer, as the sheet says.
- S99-2-29 privacy-scope (privacy): four texts said IT's answer always ends the keeping; one with no number recorded can't be answered for.
- S99-2-30 test-gap (tests): the "removal doesn't list it" assertion couldn't fail; now a test of its own with an open removal.
- S99-2-31 wording, Later (wording, architect): after a copy ended, a row said "don't turn it off" or "no record" where only the leaver's own user was on, or leavers' records have the number; two Settings sentences were hard to read.
