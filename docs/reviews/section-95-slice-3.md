# Review: section 95 slice 3 (an IT task opens in a window: account and seat requests)

Dec 28, 2026. Range c37ec4ff..c85dec9b on `claude/it-task-window-3`. Reviewers: engineer, architect, tests, UX, accessibility, then the judge.

**Verdict: ready to merge after the 8 Should fix items. No Blockers.** Seven are fixed in the commit after this range; the eighth did not happen when run.

## Should fix
1. **"Your session ended" out of sight** (accessibility, UX): it has its own row under the window's header, outside the part that scrolls.
2. **The sidebar and top bar vanished behind a dialog** with the page scrolled (UX): the window locks body, as the dialog does, not html.
3. **The page behind was guessed from the last address** (architect, engineer, UX): it is read from the router. Run: window, a full page, Back, then close.
4. **A failed read of the list closed the window** (engineer): it/tasks has its own error page; the window stays.
5. **The visual check could pass on a broken window** (tests): it opens one task of each kind, needs a real task's title, closes with Esc, and expects the list, its address and the focus back. It fails with the window's routes taken away.
6. **A changed seat request had no Reload** (UX): Reload beside the message and in Can't do it. The API marks only the two "changed" refusals with RELOAD; "Record that you can't do this" keeps that button on.
7. **Open as a page with no task to open** (UX): only once a task has loaded.
8. **Back to a task's full page after closing another's window** (engineer, not sure): in the demo the full page shows, after a full load. To repeat on staging, where the pages are built for production.

## Later, also fixed
- Every step's Update is full width on a phone, as approved; the visual check reads the kinds from the window's route folders.

## Dropped
- A unit test for the page-behind rule: that code is gone (3). Back refused in silence while saving: X is off and the button says Saving, as the sheet says.

## Pass 2 (4366df0a)
Every finding confirmed fixed. Two new ones from the fixes, both fixed: Open as a page waits for a save again (engineer, UX), and the focus goes to Reload after a refused seat request (accessibility).

For slice 4: setups live at /it/tasks/[id], so the visual check needs their links by another rule than the folder's name.
