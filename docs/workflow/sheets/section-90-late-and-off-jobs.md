# Section 90: System health, late and switched-off jobs

**Status:** drawn Dec 22, 2026, for approval. Nothing is built.

**Why:** the review of System health (docs/reviews/system-health-2026-12-22.md, findings 1, 6 and 7) found that a job that stops still says Working, a job switched off on purpose can say Failing for good, and nobody hears about either without opening the page. The user asked for this design on Dec 22. Findings 2 and 3 (jobs recorded as working while failing) are already fixed.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator, the emergency administrator included | System health, and the new row in Needs you | open the page the row or the job names |
| IT specialist | nothing new (System health is 403, as today) | nothing |
| Everyone else | nothing (403, as today) | nothing |

Nothing can be started, stopped or restarted from the page.

### States
The first one that fits wins. The API decides, in one function that System health and Needs you both use; the web only puts it into words.

| State | When | Needs a look |
|---|---|---|
| **Off** | an administrator turned it off: Google checks, RingCentral checks, Google actions (Drive files), or deleting in Keeping records. It names the setting and links to it | no |
| **Not set up** | what it needs isn't set up on the server (the Telegram bot, email, file storage, Google or RingCentral) | only if it worked in the last 30 days: then the setting was lost |
| **Failing** | its last real result was a failure, as today | yes |
| **Late** | it hasn't finished a run for 3 of its usual times, and never less than 15 minutes | yes |
| **Waiting** | it would be late, but the server restarted since, so it gets the same time again | no |
| **Nothing to do yet** | it runs on time and has had nothing to do so far | no |
| **Working** | everything else | no |

**Late, in numbers:** 15 minutes for jobs that run every 2 minutes or more often, 30 minutes for every 10 minutes, 45 minutes for every 15, 3 hours for every hour, 18 hours for every 6. For Google and RingCentral only the time from 7 AM to 7 PM Eastern counts, so they are never late overnight.

**A run counts as finished** when it worked, failed, or found nothing to do. It doesn't count when it stopped because another run is still going. That is how a hung job becomes Late; today those skipped runs keep it looking alive.

- **Keeping records** works on Mondays only. If a Monday run fails it stays Failing until the next Monday, and says "Runs again Monday, Dec 28". A Monday run cut off by a restart shows as Late, not as fine.
- **Each connected MC's Google line** follows the same rule. A connection whose key can't be opened is never read, so it becomes Late (finding 15). With its checks off it is listed as Off; today it isn't listed.
- **One record a job gave up on isn't the job failing.** A claim video given up after 10 tries is noted on its claim's timeline, as today, and the job goes back to Working.

### What the page says
- **Banner, something needs a look:** names the jobs, such as "Reading Google Workspace is failing · Safety reminders are late", with See background jobs. From the third on: "and 2 more jobs". Undelivered messages are counted beside it, as today.
- **Banner, only waiting:** "3 jobs haven't run since the server restarted", in blue.
- **Banner, green:** "Everything is working", only when no job needs a look or is waiting and no message is undelivered. Off jobs are said under it: "2 jobs are switched off."
- **Background jobs** lists what needs a look first, then waiting, working, off and not set up. "Last run" becomes "Last finished". Failing says when it last worked. Late says when it should have finished.
- **What these failures mean** gains Late and Not set up, each with what to do. For Late: wait for one more run, then restart the API service in Render.
- **On a phone** the jobs that need a look are listed, and the rest open with "Show 15 other jobs".

### Needs you (administrators)
- **One row for all jobs**, at the top of the card, because a stopped job can be why the rest of the list looks empty. It opens System health at Background jobs.
- One job: "Safety reminders are late", "Last finished 6:40 AM · should have finished by 7:10 AM". Several: "3 background jobs need a look", then their names.
- **When:** a job that is Late or lost its setup shows at once. A Failing one shows when it hasn't worked for 15 minutes, so one bad minute doesn't flash on the home page. The hourly jobs therefore show at once.
- An MC's line is left out while Needs you already says "Replace the Google key" for that MC.
- It goes by itself when the job works again. Nobody can dismiss it.
- It is worked out when the home page opens, not by another background job, so it still works when every job has stopped.

### Refused, and why
Nothing new can be pressed, so nothing new is refused. If the job states can't be read, the row is left out and the rest of the home page shows.

### Kept, and never kept
- **Kept:** one more time per job, when it last finished. No history.
- **Never:** names, addresses, message text or raw errors. An MC's name shows, as today.
- **Not sent to Claude:** the morning plan leaves this row out, because job states aren't in what Claude may read. The row stays at the top of Needs you.

### Messages and alerts
None. See Not included.

### Migration and rollback
One nullable time column on job_runs, filled from the last good or failed run. Additive. The rollback drops it; nothing else is lost.

### During the deploy
API first, no quiet time.
- **Older API, newer web:** no state is sent, so the page uses today's rule and Needs you has no job row.
- **Newer API, older web:** ignores the new fields.
- **Both APIs running:** the older one doesn't record "finished". The restart gives every job its time again, so nothing shows Late because of the deploy.

### Live demo
A failing Google read, late Safety reminders, one Off, one Not set up, one Nothing to do yet, and the row in Needs you.

### Not included
- **A Telegram message or email for a job that stays down.** First see how the row works. Telegram can't report its own outage, so it needs its own design.
- The other review findings: sign-in emails (4), waiting messages (5), 30-day warnings (8), missing words (9), wrong advice (10), links on messages (11), Try again (12), the 100-row cut (13).
- **A lost Drive transfer (404).** Moving files is turned off by the user's decision of Dec 15, so no transfer can be running. Decide it if that is ever turned on.
- Restarting or running a job from the page.

### Slices
1. **The states** (1 to 2 days, with the migration): the shared rule, the page, the banner, the demo.
2. **Needs you** (half a day): the row, and the morning plan leaving it out.

### Defaults (confirm)
1. A job is Late after 3 missed times, and never under 15 minutes.
2. A job that lost its setup counts as a problem for 30 days, then only says Not set up.
3. The Needs you row sits at the top, above overdue work.
4. Failing waits 15 minutes before it reaches the home page.
5. No Telegram message or email for now.
