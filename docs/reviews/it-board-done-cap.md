# Review: IT board Done cap (Dec 18, 2026)

Range 6d621bb..e748ce6 on claude/stoic-swirles-881c07. A polish fix with no rules sheet; area doc docs/areas/it.md ("The board"). The board's Done, last 7 days column now shows its 10 newest cards (by when they finished) and the rest behind Show N more; To do, In progress and Waiting stay in full.

Reviewers run: engineer, architect, tests, UX, accessibility, wording, then the judge. Screenshots from the live demo at 1920, 1366 and 390px (Done collapsed and open at 1366, Done picked at 390); sideways overflow 0 at 1366 and 390.

## Verdict

Nothing to fix: no Blocker or Should fix.

## Later

1. **design-mismatch** (UX): ItBoardDoneScreen and ItBoardPhoneScreen don't draw the cap. The area doc records why (Done had grown to 50 on staging). Draw it on both screens.
2. **scope-value** (architect): the third hand-copied Show N more / Show fewer block (help-actions, needs-you, morning-plan). One small ShowMore component later.
3. **test-gap** (tests): the Done split is untested; the web tests don't render components. A pure splitColumn helper and board-columns.test.ts later.
4. **test-gap** (tests): the staging test list needs a line for the cap. Done in the final report.

## Dropped

- UX: "the board has no search, so finding a request closed 3 to 6 days ago means scanning". The board has a search (it/tasks/page.tsx, Search name, ticket or email, kept on the board), so a closed request is one search or one Show N more away.
- Engineer, accessibility and wording: no findings.
