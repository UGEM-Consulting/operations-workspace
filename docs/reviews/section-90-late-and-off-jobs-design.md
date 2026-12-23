# Section 90, System health, late and switched-off jobs: design review (Dec 22, 2026)

Rules sheet: docs/workflow/sheets/section-90-late-and-off-jobs.md. Screens: Design System section 90 (12 JobHealth*Screen; source copy docs/late-jobs/pages101.cjs).

## Pass 1
- **Reviewers:** UX, accessibility, wording and architect (always); database (a migration). Not privacy or security: no personal data, nothing sent outside, and the one new read is administrators only.
- **Judge:** 40 findings merged into 14 Should fix and 10 Later. No Blockers. All were fixed in the design, the Later ones too:
  1. The general rules didn't fit the real jobs: one table now says for each job what it needs, its switch, and what each early return means. A hung last-days run would have said Working for good.
  2. Google and RingCentral reads paused on purpose became Late, with advice that can't work: now Failing with the real reason and a link.
  3. A Monday Keeping records run cut off by a restart showed as fine: now Failing until a later Monday.
  4. Waiting cleared Late at every restart: removed, with its blue banner and screen.
  5. A check turned on in the evening was Late at once.
  6. The 90-day key reminder hid a failing read.
  7. "Nothing is lost" was untrue for Telegram.
  8. A green page could say every job is on time while Telegram isn't read.
  9. State first ("Late: Safety reminders"), and "No longer set up" for a lost setting.
  10. The Needs you row had no limit.
  11. Times from another day had no date.
  12. The jump skipped the advice and had no focus target.
  13. Phone screens with nothing wrong and with the list open weren't drawn.
  14. Phone buttons differ from the built parts: the sheet says both change.

## Pass 2
Each reviewer checked its own findings: all fixed, or fixed another way that is right, except that passing RingCentral's test wasn't counted. No Blockers. The fixes brought new points, fixed in the design without a third pass, as review-panel.md says:
- A failure from before a new key or passed test no longer counts; RingCentral's test counts too (architect, database).
- Staff alerts needs email or the bot, not only the bot: it also emails new hires. Checked in notifications.service.ts. This corrects the judge's item 1.
- The green banner could still contradict itself while the bot isn't set up: blue, "Telegram isn't set up".
- The jobs fold whenever the page is one column, not only on phones.
- RingCentral's refusal uses the workspace's own words.

## After the review
The user asked for limits on the lists (Dec 22): jobs, messages and advice stop at 10, 10 and 5, at every width, with the pattern Needs you already uses. This takes in finding 13. Not seen by the reviewers.

## For the build
- Slice 1's tests: for every job, its lock held, its setup missing, its switch off, its service failing. A job without a row in the list fails.
- Every state and reason the API can send has words and advice.
- The phone list is chosen by CSS, so the table doesn't flash.

## Not checked
- Dark mode wasn't pictured. No contrast was measured; only existing colors are used.
- Whether production's Render service sleeps: render.yaml says it doesn't; the dashboard wasn't opened.

## The user's choices (defaults on the sheet)
1. Late after 3 missed times, never under 15 minutes (recommended), or sooner.
2. A lost setting counts as a problem for 30 days (recommended), or until someone fixes it.
3. The row at the top of Needs you, above overdue work (recommended), or below it.
4. A failing job reaches the home page after its Late time (recommended), or at the first failure.
5. No Telegram message or email for now (recommended), or design one next.
