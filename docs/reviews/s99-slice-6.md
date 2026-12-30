# Section 99 slice 6, One person’s accounts: review

Range cf20649b..c242400b, Dec 30, 2026. Reviewers: engineer, architect, database, privacy, tests, ux, accessibility, wording; then the judge. Engineer and privacy found nothing.

**Verdict:** no Blockers, 3 Should fix, 7 Later. Every Should fix is fixed, and all but two of the Later ones.

1. S99-6-1 wording (Should fix; wording): The window didn’t say who else holds an account, or whose a leaver’s account is now. Now: fixed.
2. S99-6-2 wording (Should fix; wording): Handed over read as if the person gave it away. Now: fixed.
3. S99-6-3 test-gap (Should fix; tests): The company “now” had no test for someone here with only an ended period or support link. Now: fixed (shown to fail without the rule).
4. S99-6-4 duplicated-rule (Later; architect): The company-now rule is written again; one open-periods fragment, not mcSql. Now: later: first step of slice 7.
5. S99-6-5 duplicated-rule (Later; architect): Row ids typed again in person-words.ts (with S99-2-24). Now: fixed.
6. S99-6-6 accessibility (Later; accessibility): The hidden value split the visible words of Show in Needs attention. Now: fixed.
7. S99-6-7 test-gap (Later; tests): People named only through an extra or keptFor were untested. Now: fixed (every name is checked, and one named only by keptFor).
8. S99-6-8 test-gap (Later; tests): Which filter Show clears, and its status line, had no repo test. Now: fixed for the line; the choice stays in the page.
9. S99-6-9 scope-value (Later; database, architect): leftDays and openItWork are read again for everyone. Now: later: with slice 7.
10. S99-6-10 design-mismatch (Later; ux): State and advice on the right, unlike the screen, not in the sheet. Now: fixed (in the sheet).

Judge’s ruling: the company is where someone works now, so the reviewer’s mcSql (“now, or where they were last”) is not used; IT’s removals read open periods only too.

The open question, whether the focus outline shows after Show in Needs attention: it does. Measured in the demo in a focused tab with real mouse and keyboard presses, from every tab (8 cases): the row is in view, focused, with a 2px outline.

Dropped: with an older API an administrator’s names on Load boards become links to the person’s page, as under Held by.

**Pass 2** (c242400b..71c1acff; wording and tests): all three Should fix are fixed and nothing else broke. Tests found S99-6-7 only partly done: nobody in the test was named by keptFor alone. Added in other-company-emails.integration.spec.ts.
