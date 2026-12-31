# Section 103 slices 2 and 3, rows open their record: code review (Dec 31, 2026)

**Range:** cc1dd251..9d01293c, fixes 91fce223 and bef84860. **Reviewers:** engineer, architect, tests, wording, UX and accessibility, then the judge, who also checked the fixes. No security, privacy or database reviewer: no route, role, message or data changes.
**Verdict:** ready. No Blockers. Both Should fix items are fixed.

## Should fix
1. **design-mismatch (engineer):** Accounts register › Load boards was on the approved list but not marked. Fixed; its Edit and its names of people are quiet.
2. **test-gap (tests):** the new check of marked lists passed over three lists in silence. Fixed: it follows a file's own helpers, and a marked file it can't read fails.

## Later
Fixed too: the staging list's wrong line about names, Getting ready on Safety's home, tests for the focus after a window closes and for the five next steps, two leftovers about Open unit, the AGENTS.md note, and the phone contact strip's mark.
Open: one shared phone grid when a fourth list needs it (S103-39). Two are older than this section: a button shown twice on phones in IT tasks (S103-41), and the focus after testing a Google connection (S103-42).

## Dropped
- A press that closes a row's menu might open another row: tried with a real mouse in Chrome on three lists at 1366 and 390px; it doesn't.
- Orange names on some lists and plain on others: older, and the sheet leaves titles as they are.

## Tried
Real mouse presses in the live demo, on every changed list the demo has, at 1366 and 390px: a blank spot opens the record and a press beside a button does nothing. IT's window was closed with X and Esc for each kind of task. View-only Safety and a driver's Claims card weren't tried there, so they are staging steps 24 and 22.
