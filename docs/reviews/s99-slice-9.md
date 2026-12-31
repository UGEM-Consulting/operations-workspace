# Section 99 slice 9, Keep it on: review

Range 4aae1685..2d2bb26d, Dec 30, 2026. Reviewers: engineer, architect, database, security, tests, ux, accessibility, wording; then the judge.

**Verdict:** no Blockers, 5 Should fix, 7 Later. Every Should fix is fixed, and five of the Later ones.

1. S99-9c-1 db-integrity (Should fix; engineer, database): A Google read ending after its checks went off deleted every kept-on mark. Now: fixed.
2. S99-9c-2 missing-state (Should fix; ux): A refused Mark as known on Compared with Google kept its button and asked to discard the reason. Now: fixed.
3. S99-9c-3 accessibility (Should fix; accessibility): Closing or saving Mark as known on Compared with Google lost the focus. Now: fixed.
4. S99-9c-4 design-mismatch (Should fix; ux): A kept row's read line was bold, not grey as approved. Now: fixed.
5. S99-9c-5 test-gap (Should fix; tests): Keep it on was never saved for the main company's Google in a test. Now: fixed.
6. S99-9c-6 wording (Later; ux, wording): After Don't keep it on, the line says Needs attention even if the account was turned off meanwhile. Now: open: approved words.
7. S99-9c-7 missing-state (Later; ux): The failed-undo alert stays after a company, Show or People change. Now: fixed.
8. S99-9c-8 accessibility (Later; accessibility): The failed-undo alert may be off screen on a phone. Now: fixed.
9. S99-9c-9 wording (Later; wording): "Nothing changed for" also shows when the answer was lost. Now: open: approved words.
10. S99-9c-10 wording (Later; wording): The compare pages' help on Keep it on is hard to follow and doesn't name the menu item. Now: fixed.
11. S99-9c-11 duplicated-rule (Later; architect): The page repeats the API's "changed meanwhile" words. Now: fixed.
12. S99-9c-12 test-gap (Later; tests): Two endings and an open setup are untested for Keep it on. Now: fixed, except kept open for someone: its holders change with it.

Dropped: the undo's own network sentence (architect: deliberate, nothing was entered), and Google's service not refusing the emergency administrator itself (security: the guard does).

Pass 2 (engineer, database, ux, accessibility, tests; the fixes only, 2d2bb26d..4b19d5c2): every one fixed, nothing new in them. One older gap, Later: on Compared with Google a failed Not known any more says nothing (S99-9c-13).
