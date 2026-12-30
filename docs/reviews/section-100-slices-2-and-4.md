# Section 100 slices 2 and 4 review: New announcement and Add existing dispatchers in a window (Dec 30, 2026)

Range c1cbe276..3137afd6. Reviewers: engineer, architect, security, tests, ux, accessibility. No two disagreed, so the session checked each finding against the code itself instead of running a judge. Security found nothing.

**Verdict:** no Blockers, 8 Should fix, 6 Later (the same finding from several reviewers counted once).

| # | Severity | Type | Finding | Outcome |
|---|---|---|---|---|
| 1 | Should fix | missing-state | Closing the computer's file picker with nothing chosen closed the whole window: the field's cancel event reached the Dialog | fixed for every Dialog; the visual check sends that event |
| 2 | Should fix | missing-state | Back pressed while people were being added asked "Discard unsaved changes?" after they were added | fixed in Dialog |
| 3 | Should fix | accessibility | Each choice on Check the rows moved the focus to the file's name, off screen | fixed: back to the choice, or up to the file when it is gone; the new counts are announced |
| 4 | Should fix | accessibility | Lists that couldn't load, and no Telegram group, weren't announced | fixed: roles on those alerts |
| 5 | Should fix | accessibility | Two small buttons under 40px on a phone | fixed |
| 6 | Should fix | test-gap | The steps after Check the rows weren't tested | fixed: choice, different file, confirm, rows left out, closing without a question |
| 7 | Should fix | test-gap | No refusal in either window was tested | fixed for New announcement: no team, refused send, teams that can't load and Try again |
| 8 | Should fix | missing-state | The announcement options were no longer checked against their schema | fixed |
| 9 | Later | missing-state | The list was refreshed while the result was still open, which could take the rows left out away | fixed: refreshed on closing |
| 10 | Later | accessibility | The same refusal twice wasn't said the second time | fixed |
| 11 | Later | test-gap | A team lead's window and the one from a team's page weren't opened | fixed |
| 12 | Later | scope-value | checkForm repeated checkAmounts' helpers | fixed: formSteps |
| 13 | Later | scope-value | "Read the options, else Try again" is written in two windows | open: a hook if a third window needs it (New claim doesn't) |
| 14 | Later | design-mismatch | The approved step 1 draws a drop area; the build keeps the Choose a CSV file button and takes no dropped file | open: the user's choice |

**Checked that they can fail:** with fixes 1 and 4 taken out, the visual check reports both windows.
