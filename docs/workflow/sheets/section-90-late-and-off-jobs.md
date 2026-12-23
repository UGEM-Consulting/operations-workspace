# Section 90: System health, late and switched-off jobs

**Status:** approved by the user Dec 22, 2026, with the five defaults and the list limits. Slice 1 is built and reviewed (docs/reviews/section-90-slice-1-job-states.md); slice 2 (Needs you) is next.

**Why:** the review of System health (docs/reviews/system-health-2026-12-22.md, findings 1, 6 and 7) found that a job that stops still says Working, a job turned off on purpose can say Failing for good, and nobody hears about either without opening the page. The user asked for this design on Dec 22. Findings 2 and 3 (jobs recorded as working while failing) are already fixed.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator, the emergency administrator included | System health, and the new row in Needs you | open the page the row or the job names |
| IT specialist | nothing new (System health is 403, as today) | nothing |
| Everyone else | nothing (403, as today) | nothing |

Nothing can be started, stopped or restarted from the page.

### States
The first one that fits wins. The API decides, in one plain function in `health/` that System health and Needs you both use; the web only puts it into words.

| State | When | Needs a look |
|---|---|---|
| **Off** | its switch is off. It says where, with a link when that is a page here; a server setting is named without a link | no |
| **No longer set up** | what it needs isn't set up on the server, and it worked in the last 30 days (its last good run): the setting was lost | yes |
| **Not set up** | the same, but it never worked or not for 30 days | no |
| **Failing** | its last real result was a failure, or its reads are paused for a reason we know (below) | yes |
| **Late** | it is on and set up, but hasn't finished a run for 3 of its usual times, and never less than 15 minutes | yes |
| **Nothing to do yet** | it runs on time and has had nothing to do so far | no |
| **Working** | everything else | no |

- **Finished** means the run ended: it worked, failed or found nothing to do. A run that stopped because another is still going hasn't finished. That is how a hung job becomes Late.
- **Late counts from** the latest of: last finished, when its settings last changed, and when an MC's key or the RingCentral credential last passed its test. So a check turned on in the evening isn't Late at once. In the same way, a failure from before that change or test no longer counts as Failing: a new key that passed its test at 8 PM isn't "Google refused the key" until morning. A job that has never finished counts from when the server started.
- **A restart doesn't clear Late.** The job stays Late until it finishes a run, with "Server restarted 10:19 AM" under it. An ordinary deploy makes nothing Late, because every job runs again well inside its time.
- **Google and RingCentral** count only 7 AM to 7 PM Eastern, so they never become Late overnight.
- **Paused reads are Failing with the reason,** because waiting or restarting can't help: an MC's key was refused, can't be opened on this server, or is new and hasn't been tested; or RingCentral refused the workspace's sign-in. Each links to its settings. The reasons are the ones the API already gives on Read now.
- **Keeping records** deletes on Mondays only. A Monday run that failed, or didn't end within 3 hours (a restart cut it off), is Failing until a later Monday's run ends: "Didn't finish · Runs again Monday, Dec 28". This is read from the newest retention_runs row, because the hourly checks after it count as finished.
- **One record a job gave up on isn't the job failing.** A claim video given up after 10 tries is on its claim's timeline, as today, and the job goes back to Working.

### Each job
One typed list beside `JOBS`; a job can't be added without its row. The timers read their interval from it.

| Job | Runs | Late after | Needs | Turned off in | Ends early because |
|---|---|---|---|---|---|
| Reading Telegram | 30 seconds | 15 min | bot | – | another program reads with the bot: failing, as built |
| Staff alerts | 2 min | 15 min | email or bot (new hires get theirs by email); without the bot it says "Emails only: the Telegram bot isn't set up" | – | still going |
| Applicant updates | 2 min | 15 min | email or bot | – | still going |
| Telegram group messages, Announcements | 1 min | 15 min | bot | – | still going; no bot: not set up |
| Last days, leave and overdue removals | 10 min | 30 min | – | – | another run has the lock: **still going** (today it is recorded as worked) |
| Safety reminders | 10 min | 30 min | email or bot | – | still going; neither set up: **not set up** (today recorded as worked); before the hour or done today: finished |
| Insurance reminders | 1 hour | 3 hours | – | – | still going |
| Keeping records | 1 hour, deletes on Mondays | 3 hours | – | Keeping records | still going; not Monday or already done today: finished |
| Signed copies, new hires and drivers | 2 min | 15 min | storage | – | still going; a failed copy waiting for its next try: finished, and still Failing |
| Clearing leftover files | 6 hours | 18 hours | storage | – | still going |
| Keeping claim videos | 1 min | 15 min | storage | – | no storage: **not set up** (today recorded as worked); a video being fetched: finished |
| Help requests | 10 min | 30 min | – | – | – |
| Follow-ups after removals | 1 hour | 3 hours | – | – | – |
| Reading Google Workspace, and each connected MC | 1 hour, 7 AM to 7 PM | 3 hours | the main company's key; an MC's own key | Settings › Google Workspace | another server is reading: still going |
| Google: moving leavers' Drive files | 15 min, 7 AM to 7 PM | 45 min | the main company's key | Google actions in Settings › Google Workspace, or the API's settings on Render | – |
| Reading RingCentral | 1 hour, 7 AM to 7 PM | 3 hours | the RingCentral credential | Settings › RingCentral | another server is reading: still going |

### What the page says
- **Banner, something needs a look (amber):** the state first, then the job: "Failing: Reading Google Workspace · Late: Safety reminders". From the third on: "and 2 more jobs". Undelivered messages are counted under it. With only undelivered messages it is today's banner.
- **Banner, green:** "Everything is working", when no job needs a look and no message is undelivered. Under it: "Every job that is on and set up is running on time. 2 jobs are turned off and 1 isn't set up." A part that is 0 is left out.
- **While the Telegram bot isn't set up,** the banner says "Telegram alerts are being skipped" instead of "No undelivered messages", because skipped alerts aren't counted.
- **Banner, blue:** when nothing needs a look but the bot isn't set up (never was, or lost over 30 days ago), it isn't green: "Telegram isn't set up", "Telegram alerts are being skipped. Every job that is on and set up is running on time."
- **See background jobs** is a link to that card. The card's title takes the focus and clears the top bar. The Needs you row lands there too.
- **Background jobs** lists what needs a look first, then the rest as today, then Off and Not set up. "Last run" becomes "Last finished"; never is "Not yet". The card says "Finished means the run ended, even if it failed or had nothing to do." A time that isn't today shows its date.
- **What these problems mean** (today "What these failures mean") sits beside the jobs, above Set up; in one column right after them. It gains Late, No longer set up, a key that can't be opened, a key not tested, and a Monday run that didn't finish. Reading Telegram late adds: "Don't wait: Telegram keeps unread messages for about a day."
- **No list grows without a limit,** at any width. Each opens and closes like Needs you's "Show more":
  - **Jobs:** the ones that need a look, 10 at most; the rest open with "Show 17 other jobs". When some of those need a look too it says so: "Show 9 more jobs, 5 need a look". With none: "No job needs a look" and "Show all 19 jobs".
  - **Messages not delivered:** 10, then "Show 90 more messages". Stuck ones come first, then the newest. The page still reads 100 at most, and says so when there are more: "Only the first 100 of 130 are listed here" (finding 13).
  - **What these problems mean:** 5, then "Show 2 more problems"; the jobs' problems come first, then the messages'.
  - A button names its list, and the second half of a list has its own name for screen readers and the same column widths (design check, Dec 22).
  - On a phone, links in these lists are at least 40px high.
- **On a phone the banner's link and every Needs you row's button go under the text,** 44px high. This changes all Needs you rows, not only the new one.

### Needs you (administrators)
- **One row for all jobs**, in red at the top, because a stopped job can be why the rest of the list looks empty. It opens System health at Background jobs.
- One job: "Late: Safety reminders", "Last finished 6:40 AM · should have finished by 7:10 AM". Several: "5 background jobs need a look", then the banner's words: two names, "and 3 more jobs".
- **When:** Late or No longer set up at once; Failing once the job hasn't worked for its own Late time. One bad read doesn't flash on the home page.
- **Keeping records alone** is an amber row with the undelivered messages, below overdue work, because nothing can be done before Monday.
- An MC's line is left out only while Google refused its key and "Replace the Google key" is shown to this person. The emergency administrator doesn't get that row, so keeps this one.
- It goes by itself when the job works again. Nobody can dismiss it.
- The card's text says "Background jobs first, then overdue…" only while the row shows.
- It comes from its own small administrators-only read when the home page opens, not from IT tasks and not from another background job.

### Refused, and why
Nothing new can be pressed. The new read is 403 for everyone but administrators. If it can't be read, the row is left out and the rest of the home page shows.

### Kept, and never kept
- **Kept:** one more time per job, when it last finished. No history.
- **Never:** names, addresses, message text or raw errors. An MC's name shows, as today.
- **Not sent to Claude:** the morning plan doesn't get this row, and doesn't offer itself when it is the only one.

### Messages and alerts
None. See Not included.

### Migration and rollback
One nullable time column on job_runs, filled once from the last run, so a job that only ever had nothing to do isn't Late on release day. The page shows the latest of it, the last good and the last failed run. Additive. The rollback drops it; nothing else is lost.

### During the deploy
API first, no quiet time.
- **Older API, newer web:** no state is sent, so the page uses today's rule and Needs you has no job row. A state the web doesn't know shows in grey, as recorded.
- **Newer API, older web:** ignores the new fields. An MC whose checks are off is now listed; its old failure isn't sent, so the older page doesn't call it Failing.
- **Both APIs running:** the older one doesn't record "finished", but its good and failed runs count.

### Live demo
A failing Google read, late Safety reminders, one Off, one Not set up, one Nothing to do yet, and the row in Needs you.

### Not included
- **A Telegram message or email for a job that stays down.** First see how the row works. Telegram can't report its own outage, so it needs its own design.
- The other review findings: sign-in emails (4), waiting messages (5), 30-day warnings (8), missing words (9), wrong advice (10), links on messages (11), Try again (12). Counting skipped alerts is with 5.
- **A lost Drive transfer (404).** Moving files is turned off by the user's decision of Dec 15, so no transfer can be running.
- Restarting or running a job from the page.

### Slices
1. **The states** (2 to 3 days, with the migration): the list, the shared rule, the page, the banner, the demo. Tests: for every job, its lock held, its setup missing, its switch off and its service failing; every state and reason has words.
2. **Needs you** (half a day): the row, its read, the phone layout.

### Defaults (confirmed Dec 22, 2026)
1. A job is Late after 3 missed times, and never under 15 minutes.
2. A job that lost its setup counts as a problem for 30 days, then only says Not set up.
3. The Needs you row sits at the top, above overdue work; Keeping records alone sits below it.
4. A failing job reaches the home page once it hasn't worked for its Late time (15 minutes to 3 hours, 18 for leftover files); System health shows it at once.
5. No Telegram message or email for now.
