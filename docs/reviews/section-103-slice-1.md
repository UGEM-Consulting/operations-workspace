# Section 103 slice 1, rows open their record: code review (Dec 31, 2026)

**Range:** origin/dev...8696bb7e. **Reviewers:** engineer, architect, tests, UX, accessibility and wording, then the judge. No security, privacy or database reviewer: it changes no route, role, message or data.
**Verdict:** ready after four Should fix items. No Blockers. Wording had no findings. All four are fixed.

## Should fix
1. **missing-state (engineer, UX):** in the Contact cell the padding around the controls still opened the person, and with only a Telegram handle nothing was quiet. Fixed: a column's `quiet` can depend on the row, and one helper marks the whole cell when it holds something to press.
2. **missing-state (engineer, architect, accessibility, UX):** decided promotions had a dead area in a row that lit up. Fixed: only a waiting request's cell is quiet.
3. **test-gap (tests):** the middle button's refusals had tests that couldn't fail. Fixed: a test of its own with the real button.
4. **test-gap (tests):** the browser trial wasn't recorded and the staging list had no double-click step. Fixed: tried in Chrome and Edge with real mouse input; Firefox and Safari are named in the staging list.

## Later
Fixed too: a 40px target for the team lead's link on view-only Teams, an unsubmitted application in the live demo, tests for fields, labels, forms and windows in a row, and the note about list items in AGENTS.md.
Left for slice 2: a test that every list with rows that open marks its buttons quiet (S103-27).

## Pass 2
Engineer, tests and UX checked the fixes: every finding is closed. Three small ones came from the fixes and are fixed too: the right button's test, and the demo's unsubmitted applicant (more time and code limit, and search). No third pass: no Blocker.

## Dropped
None. Shift with the middle button opens a tab, as the browser does on a link; the sheet doesn't refuse it.
