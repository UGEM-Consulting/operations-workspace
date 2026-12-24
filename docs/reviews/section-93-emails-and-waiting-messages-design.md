# Section 93, System health, emails and waiting messages: design review (Dec 23, 2026)

Rules sheet: docs/workflow/sheets/section-93-emails-and-waiting-messages.md. Screens: Design System section 93 (12 Health*Screen; source copy docs/health-messages/pages104.cjs).

## Pass 1
- **Reviewers:** UX, accessibility, wording and architect (always); database (what can be read with no migration, and the deploy overlap). Not privacy or security: no new personal data, nothing new sent outside, no new route.
- **Judge:** no Blockers, 19 Should fix. All were fixed in the design, most of the Later ones too:
  1. The mailer's code can't tell a mistyped address from the server refusing us: decided by the failed command, with one shared never-retry list.
  2. A passing check cleared a refused message: it now only records that it finished, for 24 hours.
  3. Telegram's setting lost, the case behind this section, wasn't drawn; group messages wait then, with advice that couldn't work.
  4. Waiting messages one by one could hide failed ones that can be tried again: one line for each kind.
  5. "One alert" had no definition.
  6. Alerts somebody was told about (batched help alerts, a bell notice) would be listed.
  7. Skip reasons, email off and applicants weren't covered; each line now links to its page.
  8. "5 tries take 50 minutes" is wrong for Safety reminders: the hour counts from the last try.
  9. Stuck messages were missing from the banner.
  10. "No undelivered messages" above a turned-off account's failure.
  11. Try again advised against the retry that proves the fix: three versions.
  12. Focus lost after Try again.
  13. A bare "Not offered" on phones.
  14. The page could be green while staff can't get sign-in codes (no sender).
  15. What counts as undelivered was in two places: one shared count.
  16. Whether waiting counts go to Claude's morning plan: they don't.
  17. The blue banner contradicted itself.
  18. Wrong advice for "Gave up after 5 tries".
  19. The toast still said the message went.

## Pass 2
Each reviewer checked its own findings: all fixed, or fixed another way that is right. No Blockers. The fixes brought four new points, fixed without a third pass, as review-panel.md says:
- Staff codes with no sender never reached Needs you, because other emails keep succeeding: worked out from the setting, and shown there at once (architect, database).
- The same state made Try again say other emails would fail (UX, wording).
- The line said "Checked every 10 minutes" while a refused sign-in is checked hourly (wording).
- The hourly check could turn the line Late after an accepted email: only a refused sign-in under an hour old skips a check (architect). The database reviewer thought the 2-hour Late rule fitted; job-states.ts returns Failing first, so it could never apply, and it was dropped.

For the build: check that every help and claims caller queues its copies in one transaction (slice 4 depends on it).

## Judgement calls for the user
1. Waiting messages: one line for each kind (recommended, drawn), or every message on its own row.
2. Blue banner: only while a Telegram or email setting was missing (recommended, drawn), or for a person who hasn't connected Telegram too.
3. Waiting: an hour after the last try (recommended, drawn), or 2 hours after the message was made.
4. An alert that reached only the bell: counts as reached (recommended, drawn), or is listed.
5. Alerts that reached nobody: the card, built last (recommended, drawn), or only a banner with the count.

## Later
- Whether Google slows an account after repeated refused sign-ins isn't known; hourly checks are the precaution.
