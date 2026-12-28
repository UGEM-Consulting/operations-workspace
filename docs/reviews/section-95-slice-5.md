# Review: section 95 slice 5 (help requests open in the window, and the unsaved question)

Dec 28, 2026. Range 567e69d5..d5dd3b6a on `claude/it-task-window-5`. Reviewers: engineer, architect, tests, UX with wording, accessibility, then the judge.

**Verdict: ready to merge after the 4 Should fix items. No Blockers.** All four are fixed in the commit after this range and tried in the demo at 1366 and 390.

## Should fix
1. **A changed request said Reload, and every way to reload lost the answer** (engineer, UX): the API sends the code RELOAD; the page shows the latest by itself, keeps what was typed and says to try again. The Close and Wait dialogs too, on the ticket and on the board.
2. **A Co-driver ticket link pressed outside IT tasks opened the page part-way down** (architect, engineer): taskScroll also takes the page the link is on.
3. **X lost typed text unasked when the window shows the same request as the page behind it** (tests, judge; it happens in the demo): the X always asks, and useUnsavedChanges works out by itself which page is behind.
4. **The rule for when nothing is asked had no test** (tests): it is a plain function in back-guard.ts, tested.

## Later, all fixed too
- Refusals of the side cards' buttons show beside them (accessibility, UX).
- On a phone, Co-driver closes when one of its ticket links is followed (accessibility).
- An API test signs in as the GM: reads, and 403 on every change (tests).
- The visual check types an answer, presses Esc, and expects one question and the text kept (tests).
- The View only note follows the API's canWrite (architect).

## Pass 2 (8b70230d)
Every finding confirmed fixed. Three small gaps found and fixed: a refusal whose card has gone (closed meanwhile) shows by the box; a page isn't told it stays when the window took its place in the history; in a dialog the message says Cancel to read the latest first.

## Dropped
- A link that opens a window over a request's own page asks although nothing is lost: the approved sheet says links ask.
