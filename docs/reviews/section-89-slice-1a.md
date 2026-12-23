# Code review: section 89 slice 1a, RingCentral kept per account (Dec 23, 2026)

**Change:** RingCentralPerAccount1793940000000, every statement on the RingCentral copy and marks limited to the main company's account, and the emergency administrator able to turn the checks off but not on. Sheet: docs/workflow/sheets/section-89-ringcentral-mcs.md. Reviewed at 274479ed.

**Reviewers:** engineer, architect, database, security, tests, and ux (with wording and accessibility, as the page change is one switch state, seen at 1920, 1366 and 390px with no sideways overflow).

**Verdict:** no Blockers. 5 Should fix and 4 Later, all fixed in the commit after the review.

| id | Severity | Finding | Fix |
|---|---|---|---|
| tests-1 | Should fix | No test failed if the full read's deletes lost the account limit | The MC's rows are counted after a full read that is newer than them |
| tests-2 | Should fix | The lookup by email passed without the limit, since the MC's user sorted last | Asked again with the MC's user sorted first |
| tests-3 | Should fix | Check now's early return passed without the limit | The person is disabled in RingCentral between the reads, and Check now must say so |
| tests-4 | Should fix | An MC's mark with the same fingerprint could hide a main-company difference unnoticed | The same mark is moved to the MC's account, and the difference must show again |
| ux-1 | Should fix | The emergency administrator learned only after saving that turning the checks off is one-way | Said beside the switch while the checks are on, and in the question before saving |
| engineer-1 | Later | Two first marks of one difference at the same instant could answer 500 until slice 2b drops UQ_rc_known | The save is tried once more, so the second replaces the first as before; tested over 8 rounds |
| architect-1 | Later | readCoverage wrote the limit by hand | Uses MAIN_ACCOUNT |
| tests-5 | Later | The demo's settings didn't send canTurnOn | Added |
| ux-2 | Later | The disabled switch didn't say who can turn the checks on | "Off. Only an everyday administrator can turn the checks on." |

**Security and database:** no findings.

**Proof that the tests can fail:** the limit was taken out of each statement below, one at a time, and the slice's tests were run each time. All 12 changes made a test fail: the full read's two deletes, saveNumbers' guard, the lookups by number and by email, Check now's early return, Use these' numbers, the compare page's users and marks, the clean-up after a read, Not known any more, and the second try in Mark as known (which showed that engineer-1 was real).

## For the later slices
- UQ_rc_known and the second try in markKnown go together: slice 2b removes both.
- MC checks go on only after slice 2a is live, and are turned off before rolling back past 1a.

## Judge (pass 2, on the fix commit)
Every finding was real and is fixed; no Blocker or Should fix left. Two wording items were fixed afterwards: the one-way sentence says "turn the checks on again" and the question keeps "doesn't bring them back".

## Staging test list
1. As an administrator, Settings › RingCentral: the checks are still on, with the last read's users and numbers as before.
2. IT › Accounts register › Compared with RingCentral: the same rows as before the deploy. Mark one difference as known, then Not known any more.
3. A checklist's RingCentral step still shows its line, and Check now works.
4. As the emergency administrator, Settings › RingCentral with the checks on: the switch says only an everyday administrator can turn them on again. Turn them off and save: the switch is disabled with the reason.
5. As an everyday administrator, turn the checks on again and wait for a read (or press Read RingCentral now): the numbers come back. Marks don't.

## Staging test (Dec 23, 2026, dev 0c9ce203)
Passed, except the emergency administrator's switch: staging has no emergency administrator, so step 4 was not tried there (tests and the demo cover it).
- The checks stayed on through the deploy, and reads work (1 test user, 2 numbers).
- A difference made on a fictional setup (ext. 144 for 143) showed on the checklist and the compare page, was marked as known, stayed marked through a new read, and came back with Not known any more. The extension was put back.
- Check now works on a setup, and the setup's and a removal's lines are right.
- Turning the checks off emptied the copy; once on again, a read brought the numbers back. Two administrators saving in the same minute: the second got the 409, as designed.
