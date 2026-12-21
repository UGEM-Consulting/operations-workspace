# Review: Section 83 slice 2 (Dispatch group buttons: Compared with Google and MCs)

Date: Dec 19, 2026. Range b6c62b1f..ae6efd59 on claude/dispatch-group-slice-2. Rules sheet: docs/workflow/sheets/section-83-dispatch-group-buttons.md.
Reviewers: engineer, architect, database, security, privacy, tests, ux, accessibility, wording; then the judge.
Screenshots (live demo, 1920, 1366 and 390; sideways overflow 0px on all): Compared with Google, its Add and Remove dialogs, Bluebird's MC page, the guide dialog. The MC Test connection dialog was caught before it opened (retaken after the fixes).

**Verdict: Ready to merge after the Should fix items.** No Blockers.

## Should fix
1. **Add offered for a dispatcher who is leaving** (engineer-1, missing-state). `due` in compare() ignores an open removal; someone on their last day is still ACTIVE, so after IT completes the removal's group step, Compared with Google offers Add and the leaver goes back in. Fix: no GROUP_MISSING row while the holder has an open removal.
2. **In group, shouldn't be ignores dispatch records** (engineer-2). `here` comes only from staff sign-ins, so a dispatch record holding the email is never named ("Nobody here holds this email", recorded in the presser's history). For MC groups, a working dispatcher whose MC account is recorded under Company accounts at other MCs gets Remove. Fix: name the register's holders first; no Remove while an active dispatch holder holds the email.
3. **Group buttons on Marked as known rows** (ux-1, design-mismatch). Fix: no button on a known row.
4. **History and security labels say the change happened when it didn't** (wording-1, wording-2). Fix: the checklist's words (not confirmed, Already in, didn't work); a security label true for every result.
5. **The dialog's Recorded line and the page header are wrong** (wording-3, wording-4).
6. **The MC page still shows a passed Manager role after Google refused it** (ux-3, wording-5, wording-6). Fix: read actions.groupManagePassedAt; correct the Last test and failure words; retake the Test connection screenshots.
7. **Unconfirmed and not-recorded toasts use the success tone** (accessibility-1).
8. **Focus falls to the page body after Add/Remove** (accessibility-2).
9. **MC Compare untested; one assertion can't fail** (tests-1, tests-2).
10. **A rollback inside a test leaves the schema rolled back** (tests-3).
11. **The rules sheet and area doc are out of date** (database-1, architect-5).

## Later (in the review log's Later list)
Test connection's pass not guarded by the group tested (engineer-3); a shared email's Add recorded on holders[0] (engineer-4); the Manager step and not-answering codes copied in three places (architect-1, architect-2); one google action log, accountForDomain (architect-3, architect-4); limit before rebuilding the comparison (security-1); more tests (tests-4 to tests-7); Close after a refusal retrying won't fix (ux-2); 40px phone buttons and button names (accessibility-3, accessibility-4); possessive() and whose(row) (wording-7 to wording-9); NOT VALID + VALIDATE (database-3).

## Dropped
- database-2: the older web during the deploy minutes; no fix needed.
- architect Unsure (alias or mixed case): both sides use the same lower-case keys; no case where they differ.
- wording Unsure (step 7 title): taste.
- privacy: no findings; the minimal record for nobody here is accepted.

## Proposed checks
Check 9 extended to dialogs that close and refresh a row; an undoInside helper; the not-answering code list in the duplicated-rule script (review-log.md).

## Fix check (pass 2)
All 11 Should fix items fixed (8c30aa22). Four new Should fix items from the fix check, fixed without another review as the workflow says: the MC page's "refused" words for a pass cleared by a new group or key (ux), the Recorded line's page and the main company's Last test words (wording), and tests for no Add during a removal, the dispatch holder named, no button on a known row and an MC Remove kept by hand (tests). Later: any open removal hides Not in Dispatch group; focus timing; History title tests.
