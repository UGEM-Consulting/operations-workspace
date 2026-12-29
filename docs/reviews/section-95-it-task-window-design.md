# Section 95, IT tasks in a window, and SMS and call recording when a number is closed: design review (Dec 24, 2026)

Rules sheet: docs/workflow/sheets/section-95-it-task-window.md. Screens: Design System section 95 (15 screens, TaskWindow*Screen and NumberOff*Screen; source copy docs/it-task-window/pages106.cjs), looked at in 1920, 1366 and 390px. No screen scrolls sideways.

## Pass 1
- **Reviewers:** UX, accessibility, wording and architect; database (a new column, records in the history, the deploy overlap).
- **Judge:** no Blockers, 18 Should fix, 11 Later.
- **All 18 are fixed in the sheet and, where they show, the screens. The main ones:**
  - Handing over one number counted for all of them. It is now decided number by number.
  - A removal finished after the deploy would have left numbers open that IT had turned off before it.
  - Undo leaving and Cancel notice didn't know about numbers at other companies.
  - A record would have stayed after its number was corrected, and another company's number would have cleared the main number's ticks.
  - Update didn't say whose ticks it holds, and nothing said what to do once every number was recorded.
  - The window was to be a browser dialog, which switches off Co-driver, messages and menus. It is now a panel over the page.
  - Typed text could still be lost through links and Open as a page.
  - Where the keyboard focus goes after a dialog, a save or a change of task is now written down, and Co-driver open over the window is drawn.
- **Later items done now:** 1 to 6, 8 and 11, and X does the same as Back. **Left on the Later list:** heading levels in the window, and 44px buttons in content shared with the full page.

## Judgement calls, as drawn
1. A refresh shows the full page, not the window.
2. Links from other pages (Needs you, Accounts register, Telegram) open the full page.
3. Record as closed (Accounts register) and Close on a person's page don't ask for the four parts.

## Pass 2: the fixes
The same five reviewers checked their own findings. No separate judge; the author checked the findings.
- All 18 are fixed. No Blockers, 4 new Should fix, all fixed in the sheet: a handed-over number never counts as off; until slice 2 the step's sentence leaves handed-over numbers out; X and Esc ask about unsaved text before going back; the window isn't marked aria-modal, so screen readers still reach Co-driver and messages.
- These last fixes were not reviewed again: a third pass is only for a Blocker.

## Not checked
Anything in a running app: nothing is built. Dark mode was looked at on two screens only.
