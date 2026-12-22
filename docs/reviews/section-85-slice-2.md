# Review: Section 85 slice 2 (RingCentral read and checklist lines)

Range 04d0a680..c23dddfb (branch claude/ringcentral-slice-2), Dec 22, 2026. Rules sheet docs/workflow/sheets/section-85-ringcentral.md.
Reviewers: engineer, architect, database, security, privacy, tests, ux, accessibility, wording; then the judge. Screenshots from the live demo at 1920, 1366 and 390: no sideways overflow. The visual check found nothing new.

**Verdict:** ready to merge after the Should fix items. No Blockers. All ten are fixed in "Section 85 slice 2: fixes from the review".

## Should fix (all fixed)
1. **missing-state:** the line and the red alert didn't follow a saved step. Saving or Refresh now refreshes them, Google's too.
2. **db-integrity:** after a failed full read a number was called missing. It is now said only from a recent good read; otherwise nothing is said.
3. **missing-state:** a handed-over number still on the leaver's own user showed green. It now says "Still on their own user".
4. **missing-state:** a user found by email didn't say enabled or disabled. It does now.
5. **duplicated-rule:** a number IT recorded as the company's own turned red ("Disable the user"). It is never judged now.
6. **missing-state:** a number with no company email was called not in RingCentral without a look. It is looked up, and never red.
7. **wording:** the status line contradicted the alert, said Checked when nothing was, or was empty.
8. **missing-state:** a failing hourly read showed only in Technical details, and Test connection overwrote its code.
9. **accessibility:** Check now lost keyboard focus while busy.
10. **test-gap:** staging's one-person read, leave, a 429 and emptying after the credential is removed are tested.

## Later (all done in the same commit)
rc_missed dropped; no check button for the emergency administrator; Google's messages no longer name a button by an old label; Unassigned is an unknown status; the tick empties the copy when the checks are off, and emptyCopy locks the settings row first; accountOwners used instead of a second lookup; the remaining tests; checklist-started full reads recorded as RC_READ.

## Dropped by the judge
- "In RingCentral" row in the Accounts card (on the approved screens): it repeats the step's line. Left out on purpose; the user can ask for it.
- Test connection wrapping below its description at 1366: the shared card header, readable.
- Badges under 390px, "refused the workspace's sign-in", and another instance reading worded as unreachable: not worth a change.

## Pass 2 (/review-code fixes, range c23dddfb..37247211)
Reviewers: engineer (with architect's and database's items), ux (with accessibility and wording), tests. Every pass 1 item was confirmed fixed. New Should fix items, fixed without another review as review.md says:
- **stale-read:** a saved step was judged by a read from before IT did the work, so a correct save could turn red. A read must now have started after the save; Google's checks do the same for steps done by hand.
- **missing-state:** a kept number whose new user hasn't signed in yet turned red ("Not disabled"). It is INFO now.
- **wording:** Delete now's message named a button a finished checklist doesn't have; Compared with Google's toast now names its own button.
- **flaky-test:** the newer-read test waited on itself for 6 seconds.
- **Later, done:** a joined full read another instance had is recorded as skipped; the status line says whether a user found by email is enabled.
- **Later, open:** a save that fails half way doesn't refresh the lines (refreshing under the open dialog would weaken its version check); a kept number whose company email was handed over too stays "Still on their own user".
