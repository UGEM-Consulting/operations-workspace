# Review: IT due past due (63cb90ca)

Bug fix, no rules sheet. The user saw an IT task "past due even though it got just created". Cause: recording a leaving with a last day already passed made a removal due on that past day, so it was overdue the moment it reached IT. Fix: a removal or leave task is never due before the US Eastern day IT was asked (it/due.ts datedDueSql and removalDueDay).

Reviewers: engineer, architect, database, tests (UX and accessibility skipped: the page change only swaps which date an existing banner and line show). Judge: review-judge.

## Verdict
Ready to merge after the Should fix items.

## Should fix
1. **duplicated-rule:** the dispatcher's page "Remove by" showed the raw last day (dispatch.service.ts removalRow, member-profile.tsx) while IT screens use the floored due day. Fixed: removalRow sends dueDay (datedDueSql('r.')), the page shows dueDay ?? dueOn, type and demo updated, integration test checks it.
2. **test-gap:** the late=1 filter's new floor was untested. Fixed: the integration test checks a removal finished the day IT was asked is left out of the late list, and one asked before its last day and finished after it is in it.

## Later
1. duplicated-rule: the late filter wrote its own copy of the rule. Done with the fixes (now datedDueSql; removalDueDay's comment names its SQL twin).
2. wording: docs/areas/admin.md's on-time rule. Done with the fixes.
3. demo-gap: no demo removal recorded after its last day. Left for later.
4. duplicated-rule: the removal page decides Overdue or Due today with the browser's date (from before this change). Left for later.
5. test-gap: no evening-Eastern createdAt case pinning SQL and usDay. Left for later.

## Dropped
- Deploy overlap (database): an older instance's 8 AM sweep might count one late-recorded removal once, as before the fix. Harmless.
- The test's today and the API's now could differ across midnight: tiny flake risk.
- Staging list (tests): not a finding; it is in the staging test list.
