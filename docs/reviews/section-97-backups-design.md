# Section 97, Backups and a practised restore: design review (Dec 28, 2026)

Rules sheet: docs/workflow/sheets/section-97-backups.md. Restore steps: docs/backups/restore-steps.md. Screens: Design System section 97 (5 Backup*Screen; source docs/backups/pages108.cjs). Nothing is built.

## Pass 1
- **Reviewers:** UX, accessibility, wording, architect, privacy, security and database. 65 findings with repeats.
- **3 Blockers, 17 Should fix and 9 Later** after the judge joined the repeats. All the Blockers were in the restore, none in the nightly copy:
  1. People whose access ended since the copy could sign in again when the API starts. The prepare command now turns them off before that.
  2. Keeping records would go on deleting without the holds made since the copy. The command now turns deleting off.
  3. With the Render account gone, the steps started an API on an empty database. They have a new order, and don't use render.yaml.
- **Made smaller:** no screen for messages skipped by a restore, one command instead of two, no export by hand.

## Pass 2: the judge checked the fixes
- **No Blockers, no third pass needed.** 18 of the 20 fixed, 2 partly, which became 2 Should fix, both corrected in the restore steps: making the nightly job's sign-in (and in a new account the job) again, and a practice that never leads into the real restore. The author checked these two, not another reviewer.
- **To prove in the build:** Render can build the job, its limited database sign-in, the piped restore and its password prompts on Windows, and what closing Google billing does to locked copies.

## Left for the user
The four defaults at the end of the rules sheet.
