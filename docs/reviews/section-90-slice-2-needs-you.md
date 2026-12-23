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
