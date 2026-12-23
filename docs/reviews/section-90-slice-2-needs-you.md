# Review: section 90 slice 2 (Needs you: one row for background jobs)

Dec 23, 2026. Range e9a418e5..c58f2698 on `claude/funny-chandrasekhar-a855d5`. Reviewers: engineer, architect, security, tests, UX, accessibility, wording, then the judge. Database wasn’t run: no migration, stored data or changed query at that point. Security and accessibility found nothing.

**Verdict: ready to merge after the 5 Should fix items. No Blockers.** All five are fixed, and the Later items too.

## Should fix (fixed)
1. **The row disappeared when IT tasks’ list couldn’t be read** (UX, architect). It now shows alone, with “A background job needs a look. The rest of this list couldn’t be loaded.”
2. **An MC failing only on its Dispatch group never reached Needs you** (engineer): the users’ read counts as a good run every hour. Its last good run is now when the group’s members were last read.
3. **RingCentral and database codes showed as code on the home page** (wording). They have words; a code without words says “Something went wrong”.
4. **The “never a code” check couldn’t catch a code** (tests). Each reason is compared with its exact words.
5. **Row order, card text and the morning plan’s filter had no test** (tests). They moved to job-view.ts and are tested there.

## Later (fixed at once)
A restart no longer hides a failing job that never worked since its settings changed; the card says “background jobs” for several; Keeping records and the emergency administrator’s row are tested through the API; the demo’s two jobs are tested by name.

## Dropped
- Keeping records alone but Late is amber: the approved sheet says so, and deleting is weekly.
- The morning plan’s button is disabled, not hidden, with only this row: the same as an empty Needs you today, and nothing can be sent.

## Fix check (pass 2)
Range c58f2698..e1281864, by the engineer, tests, UX and wording reviewers. All five Should fix items and the Later items are fixed. Two new points, both fixed:
- **The row could leave Needs you when an MC's whole read failed once on top of its group failure** (engineer, Later). The group's own time is now used for as long as the group is failing.
- **One person's membership checked alone counted as a good read of the group** (tests, Should fix). The oldest member's time is used now, and the test keeps an old and a new one side by side.

## Staging test list
**Deployed:** dev after this merge; it needs the API (Render) and the web (Vercel). No migration.
**Before you start:** staging's jobs normally all work, so steps 1–4 check that nothing false shows. Step 6 makes a real failure and is optional.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Open the Dashboard, look at Needs you | No row for background jobs while System health says no job needs a look. If one does, one row first, naming it | Computer |
| 2 | Administrator | If the row is there: Open System health | It goes to the Background jobs card, and the same job is there | Computer |
| 3 | Administrator | Settings › RingCentral: turn the checks off, open the Dashboard, turn them on again | No row: a job you turned off isn't a problem | Computer |
| 4 | Administrator | Scroll the Dashboard | Each row's button is under its text and easy to press; no sideways scroll | Phone |
| 5 | IT specialist | Open the Dashboard | Needs you as before, never a row for background jobs | Computer |
| 6 | Administrator | Optional: at the connected MC in Settings › Google Workspace, put a Dispatch group email that doesn't exist. Look again after 3 hours between 7 AM and 7 PM Eastern, then put the right one back | System health says Failing after its next read; the Dashboard only after the 3 hours. The row goes when the group is read again | Computer |

**Edge cases from the rules sheet**
- [ ] Your plan for today never lists background jobs
- [ ] No Telegram message or email comes about a job

**Not on staging:** a job that hangs, lost settings, a refused key, Keeping records alone and IT's list failing to load; checked by tests and in the live demo.

**Send back:** the step number and what you saw, one line each.
