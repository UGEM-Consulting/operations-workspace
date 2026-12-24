# Section 94, Security: finding people and older history: design review (Dec 24, 2026)

Rules sheet: docs/workflow/sheets/section-94-security-search-and-history.md. Screens: Design System section 94 (8 SecurityFind*Screen; source copy docs/security-history/pages105.cjs), looked at in 1920, 1366 and 390px; nothing runs off the edge.

## Pass 1
- **Reviewers:** UX, accessibility, wording and architect; security (a new read route), database (query cost, the deploy overlap) and privacy (one person's history).
- **Judge:** 55 findings became 20 Should fix and 8 Later. No Blockers.
- **All 20 are fixed in the sheet and, where they show, the screens. The main ones:**
  - After a takeover, the history looked complete, but Claude settings, Telegram and Keeping records aren't recorded there. The page and the Secure account dialog now say so.
  - The Telegram alerts about administrators would have opened People instead of the history.
  - "Google email differs" can't happen with how links are kept, so it is gone.
  - Turning one MC's RingCentral checks on or off is kept without saying which. It will be kept from now on.
  - Some rows would have been untrue, such as "Checks turned on" when only another setting changed.
  - Changes made in one save have the same time, so a page could have skipped one.
  - 10 to 19 wrong passwords put someone in Needs attention with no reason on the row.
  - "Off" meant both an inactive account and two-step that isn't on.
- **Later:** on the review log's Later list.
- **Dropped:** trusted devices and Google on phone rows (finding 12 of the page review asked to leave them out).

## Judgement calls, as drawn
1. One person's history opens with sign-ins on trusted devices shown; the full history doesn't.
2. No period filter.

## Pass 2: the fixes
Two reviewers: UX (also for accessibility and wording) and architect (also for database, privacy and security). No separate judge; the author checked the findings.
- No Blockers, 4 Should fix, all fixed: Google actions on checklists and dispatchers aren't in this history either, and the page now says so; the Dispatch group row uses the checklist's own five outcomes; "Linking Google refused" is the same kind of event as "Google sign-in refused", so both are on one tab; two examples that couldn't happen.
- These last fixes were not reviewed again: a third pass is only for a Blocker.

## Not checked
Dark mode, and anything in a running app: nothing is built.
