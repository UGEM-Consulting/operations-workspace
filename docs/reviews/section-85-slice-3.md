# Review: Section 85 slice 3 (Compared with RingCentral, Mark as known, Use these)

Range d94a480c..99af43ee (branch claude/ringcentral-slice-3), Dec 22, 2026. Rules sheet docs/workflow/sheets/section-85-ringcentral.md.
Reviewers: engineer, architect, database, security, privacy, tests, ux, accessibility, wording. Screenshots from the live demo at 1920, 1366 and 390: no sideways overflow.

**Verdict:** no Blockers. All Should fix items below are fixed in "Section 85 slice 3: fixes from the review".

## Should fix (all fixed)
1. **refusal-order** (engineer, tests): Use these saved a number recorded for someone else when IT switched to the user's second number. The flag now goes with any of that user's numbers.
2. **missing-state** (engineer): a dispatcher's own user with an unrecorded number showed as Nobody here, with Record as company line. It is now Number not recorded (Left, still enabled for a leaver; nothing while IT is setting it up).
3. **stale-version** (security, privacy, database, engineer): a mark outlived a change of the RingCentral user's name or email. They are in the mark's hash now.
4. **privacy-scope, stale-version** (privacy, database): ended marks and their notes stayed stored and could come back. Each good full read deletes them.
5. **wording** (ux, wording): "Their manager corrects it" where only IT can, in the Admin Portal. The words follow the kind.
6. **missing-state** (ux, accessibility, engineer): a tile left the Matching list open. It opens Needs a look and clears the search.
7. **role-scope** (security, privacy, engineer): the emergency administrator saw buttons that are refused (canChange).
8. **missing-state** (engineer): pressing Read RingCentral now again after a failure said a read just happened.
9. **accessibility**: focus was lost after cancelling Mark as known, and after show all.
10. **missing-state** (ux): Mark as known dropped a typed reason without asking.
11. **duplicated-rule** (architect): the "what IT work explains this" query was a copy of Google's. Both use it/open-work.ts.
12. **wording**: "company line" everywhere; the Needs you title says numbers and people who left; the refusal no longer sends IT to a page they can't open.
13. **test-gap**: record changes, the second number, a refused JWT, hand-over and shared use, and the note's rules are tested.

## Later
Done in the same commit: a mark sends the row's version (409 when it changed), 40px buttons on phones, the setup steps' words, the Filled in alert read out, the deploy note, Keeping records.
Open: GET ringcentral/status runs the whole comparison, also for the register's link; extensions could come from register(); Matching has no pages; Use these could be withheld when someone holds the number (changes the approved screen); Google's page has the same ended-mark, cancel and typed-reason gaps.

## Pass 2 (judge, on 68717946)
Every item above confirmed real and fixed. Two new Should fix items, from the fixes themselves, fixed without another pass as review.md says: a second number of a recorded user was called not recorded; a leaver's missing number someone still uses was hidden. The five Later items (holder order in the mark's hash, clicks between tiles, the "used by" words, the sheet, a tested helper for Use these) are done too.

## After dev c48818f6 (each account judged on its own)
The comparison takes the register's state: a company line recorded before its holder left no longer hides their enabled user; one nobody holds is listed only while RingCentral has it; a number closed when someone moved company is Nobody here with their name, not offered as a company line.

Reviewed by the engineer (6d30b351): nothing lost in the merge; five Should fix and one Later, all on company lines, moved numbers and several leavers on one number, fixed and tested.
