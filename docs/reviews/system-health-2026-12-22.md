# System health: review of the page as built (Dec 22, 2026)

Review only, on `origin/dev` 623ea3a7. No product code changed. The bar is docs/workflow/review.md.

**How it was checked:** the code, area docs and approved screens (section 67, 68) were read. Twelve scenarios ran on local test databases with fictional data, in throwaway tests that weren't kept. They call the real job and health code with stand-ins for Google, Telegram and storage, and apply the page's own rule for its banner. The page was opened in the live demo at 1920, 1366 and 390px. Two read-only reviewers (engineer, UX) also read it, and their findings were checked against the code. Security, wording, accessibility and tests had no separate reviewer. Staging and production weren't opened, so what they show today isn't known.

"Proved" means the scenario was run or seen. "Read" means it follows from the code.

## Answers
1. **Is it true?** Not reliably. It shows "Everything is working" when jobs never ran, stopped, hung, or failed at all their work. It also stays amber for things that are fine.
2. **Is it complete?** All 18 recorded jobs have a line and words. Sign-in and verification emails, bot replies and four background loops are missing, and Set up has no RingCentral line. See the list at the end.
3. **Can the administrator act on it?** Partly. Common failures are explained in plain words, but there are no links, many codes show raw, and some advice is wrong.
4. **Does anyone find out without opening it?** Only about failed or stuck messages, on the administrators' home page. A failing job is shown nowhere else, and nothing sends an alert.
5. **Is it clear and usable?** It is readable at all three widths, with good contrast. The failing job isn't named at the top, and the phone page is very long.
6. **Is it safe?** Yes. No problem found.

## What works
- Administrators only, at the API and the page; an IT specialist gets 403 (existing test).
- No names, addresses, message text or raw errors are sent. Codes come from short safe lists.
- Recording never stops a job, and overlapping runs keep their own failures.
- Try again works once, within 7 days, and is refused while its channel is off.
- An older API shows "Not available yet"; an empty list says "Nothing undelivered".
- No sideways scroll at 1920, 1366 or 390px. Text contrast is 5.4:1 or better in the light theme. The dialog opens by keyboard with focus on its title.

## Blockers
None. Findings 1 to 4 come closest: each can hide a real outage behind a green message.

## Should fix
**1. A job that never ran, stopped or hung shows as fine. Proved.** `apps/web/src/features/health/system-health.tsx:37, 41, 70`; `apps/api/src/modules/health/job-runs.ts:26`
- The page only asks whether the last failure is newer than the last success. It never compares the last run with how often the job should run.
- Examples: with no job ever recorded, the banner is green and says every job's last run worked. With every job last run 3 days ago, all say Working.
- A hung run is worse: later ticks count as "skipped" and move the last run time. Safety reminders showed a run 0 minutes ago while its last success was 48 hours old. No job was found that can wait forever, but storage calls weren't traced.
- A restart mid-run records nothing, so it looks the same as a stop.
- Fix: the API gives each job a "late after" time, judged on its last real result, and returns late. The banner is green only when nothing is failing, late or unrecorded. Jobs need to tell "nothing to do" from "still running".

**2. Jobs record success when all their work failed. Proved for three, read for two.**
- Signed copies, both jobs: every copy failed to save and the job said Working. `storage/signed-copies.ts:68`
- Keeping records: it stops and deletes nothing when it meets a table it doesn't know, and says Working. `retention/retention.service.ts:30, 142`. Only the Keeping records page tells you.
- Google Drive transfers: Google refused every check and the job said Working. `google/google-actions.ts:602`
- Claim videos (read): `insurance/claim-reports.ts:473` onward.
- Google's Dispatch group (read): a failed group read is shown on Settings, not here. `google/google.service.ts:326`
- Fix: call `noteJobFailure` in each catch, and give Keeping records a `failed` check. One or two lines each. (Paths are under `apps/api/src/modules`.)

**3. Telegram can be unread while the page says Working. Proved.** `updates/updates.service.ts:339`
- When Telegram answers "another program is reading" (409), the read counts as a success with nothing new.
- Example: a second program uses the bot's token. Claim reports and help requests stop arriving, and Reading Telegram stays Working. One conflict is normal; lasting ones aren't.
- Fix: record a conflict as skipped, and as failed after about 5 minutes with no real read.

**4. Failed sign-in and verification emails never appear. Read.** `auth/mfa.service.ts:487`; `safety/driver-access.service.ts:85`; `onboarding/onboarding.service.ts:207`; `email/email.service.ts`
- These emails go straight out and only the log keeps the failure. "Email: Set up" only means the setting is there.
- Example: the Google app password is revoked. Staff who use email codes can't sign in and applicants get no code, while the page stays green until some other email fails.
- An applicant's failed code does show on their own invitation.
- Fix: record an Email line like a job, from the shared send function: worked, or the safe code. One bad address shouldn't mark it failing.

**5. Messages that wait or were never sent aren't counted. Proved.** `health/system-health.ts:49, 58`; `it/it.service.ts:365`; `updates/notifications.service.ts:149`
- A staff alert waiting for 2 days, one skipped because the bot is off and one skipped because the person has no Telegram: the page was green and listed none.
- Example: the Telegram setting is lost in a deploy. Every staff alert is skipped and the page says "No undelivered messages".
- Fix: count messages waiting over an hour (docs/workflow/sheets/deploy-overlap.md already proposes this) and those skipped because the bot is off. Alerts that reached nobody need a decision, below.

**6. A job switched off on purpose stays Failing. Proved.** `health/system-health.ts:62`
- Example: a Google or RingCentral read fails and an administrator turns its checks off. The page says "background job failing" with no way to clear it.
- One failed run of Keeping records also stays Failing for at least a week, because its other runs have nothing to do.
- Fix: return "off" from each job's own switch, show Off, and leave it out of the banner. MC connections already do this.

**7. Nobody is told when a job fails. Read.** `it/it.service.ts:365-373`; `apps/web/src/features/dashboard/needs-you.tsx:41`
- Needs you counts messages only. The main company's refused Google key isn't there either; only MC keys are.
- Example: last days stop being processed. The home page can say "Nothing overdue, due today or blocked".
- Fix: one Needs you row for failing or late jobs, from the same rule as finding 1.

**8. Old failures keep the page amber for 30 days. Proved.** `system-health.tsx:41`; `health/system-health.ts:24`
- One failure from 29 days ago keeps the warning on, even after later messages arrived. The home page counts 7 days, so the two disagree.
- An alert for an account that is turned off also counts, though the page says to do nothing.
- Fix: base the banner on the last 7 days, as the approved screen did, and keep 30 days in the list.

**9. Many real failure codes show raw, with no explanation. Proved.** `apps/web/src/features/health/words.ts:34-65`
- Missing: REJECTED (Telegram's answer for most refusals, a bad token included), UNLINKED, FAILED (every failure of the last-days job), all RingCentral codes, database codes, and mail codes such as ECONNECTION and SEND_FAILED.
- Examples: "rc token 400", "econnection", "57014". Seven group message kinds are raw too, such as "onb last day".
- Fix: add the words, a fallback for unknown codes, and a test that every kind and code has words.

**10. Some advice is wrong. Read.** `words.ts:50-62`
- For a message that already failed, it says "Nothing: the bot waits and sends again" or "the next run tries again". Nothing sends it again.
- For the main company's Google key it says to add it in Settings. That key is in the API's secret settings; only MC keys are added on the page.
- "Gave up after 5 tries" says the last reason counts, but that code replaces the reason.
- Fix: separate advice for messages and for jobs, and for the main key.

**11. Rows lead nowhere. Proved.** `system-health.tsx:52-61`
- The approved screen had Link the group again and Check the group. The page says "Not offered" and names Admin › Telegram as plain text.
- "Ask the person to unblock the bot" doesn't say which person.
- Fix: link group and announcement rows to Telegram, and the explanations to the pages they name.

**12. Try again promises more than it does. Read; the dialog was seen.** `system-health.tsx:32, 87-91`; `updates/updates.service.ts` (`deliver`)
- "Sent again" shows when the message is only back in the queue. The row then disappears and the page can turn green while it waits.
- The dialog doesn't show why it failed. If the bot is still blocked, the only retry is wasted.
- An applicant update is checked when you press the button, not when it is sent, so an outdated decision could go out later.
- Fix: say "Put back to send", show the reason and what to fix first, and check the application again at sending.

**13. A big outage is cut at 100 rows without saying so. Proved.** `health/system-health.ts:50`
- With 130 failures the banner says 130 and the list holds 100. The newest come first, so an older stuck message can drop off.
- Fix: put stuck ones first and say "Showing 100 of 130".

**14. The banner doesn't name the failing job. Proved.** `system-health.tsx:43-44, 67`
- It says "1 background job failing", followed by a sentence about message text. The job is 1,000px further down at 1366, and 1,800px down at 390, in a fixed order.
- Fix: name failing jobs in the banner and sort them first.

**15. An MC whose key can't be opened still says Working. Read.** `google/google-sources.ts:78`
- Example: the encryption key changes. That MC is never read again, and its line keeps its last good state.
- Fix: show it as failing when its key doesn't open, and as needing a test after a new key.

## Later
- Bot replies: a failed IT answer shows only on its ticket (`updates/help-bot.ts:109`); claims bot messages only in the log.
- Four loops have no line: video fingerprints, held help comments, group notices, and the claims bot's clean-up and translations.
- During a deploy, the last-days job on a second instance records success although the first one has the work (`dispatch/dispatch.service.ts:741`). Insurance reminders with nobody to tell also count as Working (`insurance/reminders.ts:78`).
- An announcement that may have arrived is labelled "Not delivered". Safety's daily summary always says "A Safety Manager", whoever it was for.
- After a retry, keyboard focus is likely lost, because the button it returns to disappears (read). All the buttons read only "Try again".
- At 390px the page is 4,100px tall with 14 jobs; the real one has at least 18. The status badge stretches across its column at every width.
- "Claude … this month" counts claims checks only, not Co-driver or IT's uses.
- The demo lacks stuck messages and four jobs (help requests, RingCentral, follow-ups, transfers), and the main company's Google read.
- Tests cover recording and one happy path. Nothing tests the page's green rule.

## What is covered
| Background work or connection | On the page? |
| --- | --- |
| Reading Telegram | Yes; wrong in finding 3 |
| Staff alerts, applicant updates, Telegram groups, announcements | Yes, jobs and messages |
| Safety reminders, insurance reminders | Yes |
| Last days, leave, overdue removals, returns | Yes, one line; the code is always FAILED |
| Keeping records, signed copies, claim videos | Yes; wrong in finding 2 |
| Clearing leftover files, help requests, removal follow-ups | Yes |
| Google main company and each MC | Yes; findings 2, 6, 15 |
| Google Drive transfers | Yes; wrong in finding 2 |
| RingCentral hourly read | Job yes; no Set up line |
| Sign-in, applicant and driver code emails | **No** |
| Help bot and claims bot messages | **No** |
| Video fingerprints, held comments, group notices, claims bot clean-up | **No** |
| Claude failures (any use) | **No**; only on or off and the claims count |
| Storage and email reachable | **No**; only whether they are set |

## Design first, or not
- **No design needed:** 2, 3, 8, 9, 10, 12, 13, 14, 15, and the group links in 11 (already drawn).
- **A small design first:** Late and Off states (1, 6), the Email line (4), waiting messages (5), the Needs you row (7), and links to a person's page (11).

## Decisions for the user
- **Should a failing job send an alert?** Suggest a Needs you row first, and Telegram only if a job is late for hours. Telegram can't report its own outage, so that one needs email.
- **Should a row link to the person or application?** Suggest yes, as a link only, so no name shows here.
- **Should an alert that reached nobody count as a problem?** Suggest yes, but only when no recipient had Telegram.
- **Should failed group messages, Safety reminders and announcements get Try again?** Suggest no, as approved.

## Do first
Findings 2 and 3, in one small slice with tests. They are the clearest false "Working", need no design and are a few lines each. Then design 1, 6 and 7 together, since they share one rule.
