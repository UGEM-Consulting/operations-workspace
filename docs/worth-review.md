# Worth review: what is worth maintaining (Dec 15, 2026)

This is an analysis only. Nothing was changed, removed or merged. The question for every feature is: **one person (the IT manager, who is also the only administrator) maintains all of this with AI help. Does the feature earn its keep?**

## The numbers behind this review

All of these come from the repo, at dev `1eafa1e`.

| Measure | Value |
|---|---|
| Age | First commit Oct 21, 2026, so about 8 weeks |
| Commits on dev | 544. 134 of them have "fix" in the message. One week (W50, Dec 7–13) had 211 commits |
| TypeScript | API about 3.4 MB (38.9k very long lines). Web about 3.2 MB (31.8k lines). Live demo 0.26 MB. API tests 20.5k lines |
| Pages | 81 workspace pages, plus the applicant and driver pages |
| Migrations | 111 in total. **98 refuse to roll back** once their tables hold data |
| Background jobs | 17 (`health/job-runs.ts` JOBS) |
| Outside connections | Telegram (one bot doing alerts, claims intake, help desk and group reading), Google Admin SDK (read and write), Google OAuth, SMTP, Google Cloud Storage, Anthropic Claude (5 authorized uses) |
| Not on main | dev is 39 commits ahead of main: section 71 part B slices 1–3, section 76 slice 1, CI and workflow, and UX slice B. Three migrations are waiting: RemovalFollowUps, DeleteNowFollowUps and CoDriverGuides. Branches not merged: section 75 design, `google-delete-demo`, and a flows design review |

**API module size and churn.** Module sizes are in KB because lines are very long. "fix" counts commits whose message contains "fix".

| API module | Size | Commits | "fix" commits | Commits since Dec 1 |
|---|---|---|---|---|
| dispatch | 554 KB | 85 | 30 | 21 |
| safety | 524 KB | 49 | 17 | 21 |
| updates (Telegram: alerts, claims bot, help bot, Claude) | 419 KB | 90 | 34 | **79** |
| insurance | 253 KB | 49 | 16 | **49** |
| it | 249 KB | 90 | 30 | **54** |
| auth | 141 KB | 52 | 17 | |
| onboarding | 128 KB | 45 | 15 | |
| google | 126 KB | 17 | 8 | 17 |
| documents | 82 KB | 16 | 4 | |
| reports | 76 KB | 11 | 5 | |
| load-boards and company-accounts | 119 KB | 24 | 8 | |
| retention | 38 KB | 22 | 7 | |

Web features follow the same order: safety 4.5k lines, dispatch 4.3k, insurance 3.2k and IT 1.9k.

**The main finding.** The churn is not in the core. Since Dec 1, the Telegram, Claude, claims and IT help-desk code (updates, insurance and it) touched **115 distinct commits**. Dispatch and Safety, the work coworkers do every day, touched 33. Most new effort is going into automation around the edges: bots, AI, Google writes and the help desk. It is not going into making the daily work solid.

## What I could not see: production usage

I can't see production. Each verdict marked **(usage?)** below could change with real numbers. To check:

- **Reports** (`/reports`): counts per department and period. Use the IT tab for help requests and on-time rate, the Insurance tab for claims, and Dispatch and Safety for hires, leavers and drivers.
- **The counts on list pages**: the IT tasks tabs, the Claims tabs, Safety › Drivers tabs and the Dispatchers tabs.
- **Settings › Claude**: the monthly usage counters for each Claude use, and "Is Claude helping?" for claims.
- **System health**: last run and failures for each of the 17 jobs, and failed outbox messages.
- **Directly in the production database**, read-only and counts only, for example `select count(*) from help_tickets where source = …`, claims by `source`, and `view_grants`. Run them as the administrator. Never copy rows out.

A simple rule: if a feature had **fewer than 5 uses in its first month in production**, treat it as **Freeze** or **Hide**, whatever this table says.

## 1. Feature table

How to read it:

- **Value** is about coworkers' daily work.
- **Cost** is the cost of keeping it working: code, rules and edge cases, migrations, jobs and outside connections.
- **Risk** is personal data, legal weight, security, and what breaks when it fails.
- **Verdicts:**
  - **Keep.**
  - **Simplify**: cut the named part.
  - **Freeze**: keep it, build nothing more.
  - **Hide**: turn it off behind a setting or remove the menu item; leave the tables.
  - **Remove**: see "How to remove safely" at the end of this section.

### Core platform

| Feature | What it does | Who | Value | Cost (evidence) | Risk | Verdict |
|---|---|---|---|---|---|---|
| Staff sign-in, passwords, two-step (TOTP, email codes, recovery), trusted devices | Secure staff login | Everyone | High | Med (auth 141 KB, 52 commits, 17 fixes; stable now) | High if broken, but well tested | **Keep** |
| First administrator bootstrap CLI | Creates the first admin | IT | High (once) | Low | Low | **Keep** |
| Emergency administrator (section 67) | A break-glass admin that may write only auth, security and settings. Every sign-in alerts the other admins | IT | Med | Med-high (allowlist of writable areas, a guard against removing the last admin, excluded from every picker) | It alerts "the other administrators", and there are none | **Keep, but fix the gap.** Its value with one admin is that someone else can get in. Give the sealed password to a trusted second person (the GM or the owner) and route its alert to them. Otherwise it only protects the IT person from themself |
| Notifications outbox and Telegram alerts | Staff alerts with retries; names are never in the text | Everyone | High | Med (plumbing that everything uses) | Med: blank alerts during overlapping deploys (known) | **Keep** |
| Telegram groups and alert routes (section 34) | Link department and team groups; choose where each alert goes | Admin | High | Med | Low | **Keep** |
| Managed lists (MCs, job titles) | Lists applicants and staff pick from | Managers, admin | High | Low | Low | **Keep** |
| Search: as-you-type and Ctrl K | Find people and records | Everyone | High | Low-med | Low | **Keep** |
| Dashboard and role homes (Safety home, GM home, Needs you) | The landing page for each role | Everyone | High | Med (dashboard: 26 commits, 15 fixes) | Low | **Keep** |
| System health and job runs (section 67) | Last run of the 17 jobs, failed outbox messages, retry | IT | High *for a one-person IT* | Med | Low | **Keep.** It is the IT person's early warning |
| Security page (section 67) | Two-step methods, lockouts, unlock | IT | Med | Med | Med (recovery powers) | **Keep** |
| Live demo (demo mode) | Fictional copy of the app for showing people | IT, trainers | Med | **Med-high**: 0.26 MB of records, 69 commits, 21 fixes. Every feature that adds API fields has to update it | None (never deployed) | **Freeze.** Stop adding phases. Keep the records only for pages people actually train on, and stop requiring demo updates for IT-only and Google screens |
| Retired hosted demo CLI | Clean-up tool for the old demo | IT | None now | Low | Low | **Remove** once it has been run on the old database (code only, no migration) |
| CI, rules sheets and the release list (Dec 14 workflow) | Checks every commit; turns ideas into slices | IT | High (protects everything else) | Low | Low | **Keep** |

### Dispatcher onboarding (hiring)

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| Invitations, applicant form and sessions | An applicant fills in the form from a link with an email code | Applicants, dispatch managers | High | Med (onboarding 128 KB, 45 commits) | Personal data | **Keep** |
| Review workflow (approve, reject, ask for changes) | The manager decides | Dispatch managers | High | Med | Low | **Keep** |
| Applicant email (SMTP) and status updates (email, Telegram) | Codes and decision messages | Applicants | High | Med (Telegram polling, bot-swap handling) | Low | **Keep** |
| Documents and e-signatures (NDA/SOP, selfie and ID selfie, signed-copy archive) | Sign hiring documents on the page | Applicants, managers | High | **High** (very high in rules; 2 jobs) | High: ID photos and legal signatures | **Keep** |
| Field placer and snap to lines (section 16) | Place signature fields on a PDF | Admin, a few times a year | Low | Med | Low | **Freeze** |
| Returning applicants: more time, code limit (section 42) | Unstick an applicant | Managers | Med | Low | Low | **Keep** |
| Already here check | Stops duplicate people | System | High | Med | Low | **Keep**, and make it the *only* "whose email or person is this" check (see Former owners) |

### Dispatch (teams and records)

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| Teams, members, MC and team history | The org's spine | Dispatch managers, team leads, admin | High | High (dispatch 554 KB, 85 commits, 30 fixes) | Personal contacts | **Keep** |
| Dispatchers table, filters, CSV, At a glance (section 36) | Daily list | Dispatch managers | High | Med | Low | **Simplify**: 7 tabs and 8 filters; drop the per-browser column memory if it breaks again |
| Supports, Support vs Updater type, whole-team supports | Assistants to dispatchers | Dispatch managers, team leads | Med | Med-high (a type that only changes a label has its own route, event and migration; whole-team adds a CHECK and LEFT JOINs) | Low | **Simplify**: make Support/Updater a plain job-title label. Freeze whole-team **(usage?)**: if no team uses it, hide it |
| Team leads, sign-ins, promotions, Promote from page (section 44) | Team lead logins; support promoted to dispatcher | Team leads, dispatch managers, IT | Med | High (sign-in sync runs on every lead change, with lock ordering) | Med (generated passwords) | **Simplify**: two ways into one approval (the lead's request, and Promote from page). Keep one |
| Offboarding: mark left, notice periods, LeavingSweeper, manager hand-over | Someone leaves; IT gets a removal | Dispatch managers, IT | High | High | Med (accounts left open) | **Keep** |
| On leave, IT suspend and restore | Leave with account steps | Dispatch managers, IT | Med | High | Low | **Keep** |
| Leave covers (section 34) | Move drivers to a covering dispatcher, then back | Dispatch managers | Low-med **(usage?)** | High (4 outcomes; moves Telegram groups) | Low | **Freeze**, and **Hide** if it was used fewer than 3 times in a month |
| Seats suspended on leave, move and rehire (section 48) | Load board seats follow the person | IT | Low-med | High | Low | **Freeze** |
| Undo leaving (30 days) and Rehire (section 41) | Bring someone back | Dispatch managers, IT | Med (rare events) | **Very high**: the most complex code in Dispatch, with account restore, retirement, seats and places | Med | **Simplify**: keep Rehire; drop Undo leaving, or make it "Rehire with the same dates". Two ways back cost double |
| Existing dispatchers import and form; catch-up links (section 46) | Load current staff; get their NDA and photos | Dispatch managers, admin | High until everyone is in, then low | High (dispatch `existing.service.ts`, 1,146 lines) | ID selfies | **Freeze**. After everyone is in, **Hide** the CSV import. Keep the one-person form and catch-up links |
| People who left and other names (sections 33, 34, 43) | Former staff and older names | Dispatch managers, IT | Low after the load | High (FILL, DIFFERENT and CAME_BACK choices; places with companies and notes) | Legal names | **Freeze**; **Hide** the import after the load |
| Correcting details and Changing name (section 45) | Fix a record; legal name change | Admin, dispatch managers | Med | Med, and they overlap | Low | **Simplify**: one "Edit details" dialog with "this is a name change" as a choice |
| Complete History (section 38) | One timeline from about 25 sources | Dispatch managers, admin | Med | High (every new change type must be added as a source) | Low | **Freeze**: no new sources unless a manager asks |
| Photos for people added by hand; paper scans | Admin uploads photos and paper NDAs | Admin | Med | Med | ID photos | **Keep** |
| Team pages and org chart, team announcements (section 37) | Team page; post to team groups | Managers, team leads | Med | Med-high (48-hour take-back with DELETE_PENDING and DELETE_AGAIN states) | Low | **Simplify**: drop the take-back; people can delete in Telegram |
| Former owners check (section 44, 6 entry points) | Warns when an email or number belonged to a leaver | Dispatch managers, IT | Low-med | High | Low | **Simplify**: fold it into the Accounts register's state LEFT_OPEN, so there is one check instead of three |

### Dispatchers' accounts (records only, done by hand)

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| Company email and RingCentral on the record; One Accounts card (section 47) | Who has which account | Dispatch managers, IT | High | Med | Med | **Keep** |
| Load board accounts and seats, seat requests (sections 33 and 48) | Paid DAT and Truckstop seats and who holds them | IT, dispatch managers, team leads | High (it costs money) | High (6 request states, 4 sources) | Sign-in emails | **Keep** |
| Old Telegram, extension and load board sign-in fields | Legacy fields, kept in sync with seats | — | Low | Med (two systems in sync) | Low | **Remove** the load board sign-in field once seats cover it (hide first, drop the column later) |
| Company accounts at other MCs, account requests close and move | Accounts at sister companies | IT | Med | Med-high | Med | **Keep** |
| Shared email and number (section 35) | One owner, other users, hand-over | Dispatch managers, IT | Med | High | Low | **Freeze** |
| Accounts-only MC; onboarding Telegram group posts (sections 48 and 49) | Edge MC type; group posts | Admin, dispatch managers, IT | Low-med | Med | Low | **Freeze** |
| Accounts register (section 67) | Every email and number with holders; seat counts; CSV | IT | High *for IT* | High (5 states) | Med | **Keep**: this is IT's source of truth |

### IT checklists and help desk

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| IT setup and removal checklists, due dates, holidays, Needs you (section 67) | IT's daily work list | IT | High | High (it 249 KB, 90 commits, 30 fixes; about 8 due rules) | Med (missed removals) | **Keep**. Freeze the due-date rules |
| IT people and overdue-removal escalation to the GM | Alerts and escalation | IT, GM | High (the only check on a one-person IT) | Med | Low | **Keep** |
| Help requests via `/it` and private chat (section 69) | Staff ask IT in Telegram; a ticket is opened | All staff, IT | Med-high **(usage?)** | **Very high**: dozens of edge cases, password detection and deletion, auto-close, reopen | High: reads group traffic, handles passwords, stores screenshots | **Simplify**: keep `/it`, forward-to-bot and Add by hand. Cut the Claude sorting of @mentions and the 30-minute merging |
| IT requests from everywhere (section 73): forward, reply-tag, board, help numbers | More ways in, plus a Kanban board | IT | Med | Very high (2-minute forward grouping, 15-second pending-comment wait, "quiet" tickets) | Med-high | **Simplify**: keep forward-to-bot and Add by hand. Drop reply-tag if Reports shows few, and drop the board (the tabs already do this for one person) |
| IT keywords in group messages (section 74) | The bot reads every message in help groups; Claude judges problem words | IT | Low-med | Very high (caps, LOST, CAP and LIMIT states, notices in each group) | **Highest privacy risk in IT**: reads ordinary staff chat and sends it to an outside AI | **Hide (keep `keywordsOn` off) and Remove later**. It is a third way into the same ticket, for one IT person who already gets messaged directly |
| IT guides (section 68/76 slice 1) | A how-to for each checklist step; Claude can draft | IT | Low (one IT person knows the steps) | Med; migration CoDriverGuides is on dev only | Low | **Freeze** at slice 1. Useful only when a second IT person or a cover arrives; keep `guidesOn` off until then |
| Co-driver (section 76 slices 2–5) | A floating AI chat for IT | IT | Low-med | High (limits, about 9 chat states, a 13-month log, screenshots) | Med-high (ticket text and screenshots to an outside AI) | **Stop**. The IT person already has Claude Code and claude.ai. See section 2 |
| Section 68 morning plan and drafts | AI plans IT's day | IT | Low (the doc itself rates it lowest) | Med | Low | **Drop** |

### Google Workspace

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| Read-only checks and "Compared with Google" (section 71) | An hourly directory read; flags accounts left active | IT | High: it catches a leaver's mailbox still open, which is a real security gap | High (lease, advisory lock, about 9 states) | Low-med (read-only) | **Keep** |
| Sign in with Google (section 71) | Staff on the main domain sign in with Google | Main-domain staff only | Low-med **(usage?)**: most dispatchers are on MC domains | High (OIDC, linking, unlinking) | Med (a second sign-in path) | **Freeze**. If fewer than about 10 people use it, **Hide** it (`signInOn` off) |
| One-click actions part A (create, archive, suspend, restore) | Google changes from the checklist | IT | Med: saves clicks, but only for main-domain accounts | Very high (PARTLY and UNKNOWN results, 403-means-missing workaround) | **High**: an admin role that can create, suspend and delete | **Freeze**. Narrow the role to what is actually used |
| Part B: Delete, Delete with Drive transfer, removal follow-ups (on dev, not main) | Irreversible deletes from the app | IT | Low-med (rare, and the Google Admin console does it already) | Very high (job GOOGLE_TRANSFERS, 2 migrations) | **Highest**: an irreversible delete driven by code one person maintains | **Ship only slice 1** (forwarding follow-up reminders, low risk). **Hold slices 2–3**. If held long, revert them on dev before the next release (see the plan) |
| Section 75: other MCs' Google domains (design only) | Repeat all of the above for each MC, with encrypted keys in the database | IT | Med | **Very high**: multiplies every Google path by the number of MCs, plus a new secret in the database | High (super admin keys for every MC in one database) | **Stop**. See section 2 |

### Safety (drivers and compliance)

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| Driver records, application (SSN encrypted), scans, screening, consents, clearance, 391.21 history | The driver qualification (DQ) file process | Safety roles, drivers | **High**: legal duty under FMCSA | High (safety 524 KB, 49 commits) | **Highest**: SSNs, MVRs, drug test results, FCRA timing | **Keep**: core. Test it hardest |
| Drug and alcohol results, visible only per 40.321 | Results only, restricted readers | Safety manager, admin, GM | High | High | Highest | **Keep** |
| Expiring documents, holds for Dispatch, renewals, yearly reviews (391.25), incidents | Ongoing compliance | Safety roles | High | High | Legal | **Keep**. **Simplify** renewals: drop the "Not readable" state if it is unused |
| Safety reminders (60, 30, 7 and 0 days; weekly summary; drivers' Telegram) | Expiry reminders | Safety roles, drivers | High | **High**: the heaviest Safety piece | Med | **Keep**. Freeze the rules |
| Notice letters (FCRA) | Pre-adverse and final letters | Deciders | High (legal) | Med | Legal | **Keep** |
| Units, owners, permits, unit import | Trucks, trailers and dates | Safety roles | Med-high **(usage?)**: overlaps Samsara | Med-high | Low | **Keep** the list and dates. **Hide** the import after the first load |
| Existing drivers import | Load drivers already on the road | Safety roles | High once, then low | High | DQ files | **Hide** after the load |
| Contracts (driver and owner e-sign; IC and lease uploads) | Acknowledgements | Safety roles, drivers | Med | Med-high | Legal | **Keep** |
| Ready for the road (8 steps) and the Telegram group-change net (section 59) | After clearance: unit, permits, camera, group | Safety roles | Med | Med, with a fragile group-change calculation | Low | **Simplify**: replace the group-change net with a plain checklist step |

### Insurance and claims

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| Claims, evidence lists, statuses, due dates, policy check, litigation hold, loss run (sections 50 and 56) | The claims file | Claims manager, GM | High **for one person** (the claims manager) | High (insurance 253 KB, 49 commits all since Dec 3) | Legal (litigation hold) | **Keep**. Freeze the workflow |
| Policies, company documents, carrier packet | Each MC's documents | Claims manager, broker setup | High | Low-med | Low | **Keep** |
| Payments and driver charges | Who paid; charge decision | Claims manager | Med | Med | Driver pay disputes | **Keep** (no money moves). Note: this edges into finance, which the user said waits for a finance department |
| Claims and charges spreadsheet import | Load old claims | Claims manager | One-time | Very high (header guessing, name matching) | Low | **Hide** after the load, **Remove** later (code only) |
| Claim reports from drivers' Telegram groups (the bot reads every message) | Catches /claim, #claim and keywords | Drivers, claims manager | Med-high **(usage?)** | **Very high**: updates 419 KB, 79 commits since Dec 1; polling lease, supergroup moves, retries | High: privacy mode is off in every driver group | **Simplify**: keep `/claim`, `#claim` and the keyword list |
| Claims helper bot (section 53): buttons, kinds, follow-up questions, pinned how-to | Asks the driver for details | Drivers | Med | Very high (send reservations, pin states, holding photos 24 h) | Med | **Simplify**: keep "Is this a claim?" and the photo list; cut the pinned how-to state machine and the follow-up questions |
| Claude reads flagged messages (sections 61, 64, 70) and "Is Claude helping?" | Claude judges keyword hits | Claims manager | Low-med **(usage?)** | High | Med-high (names stay unmasked; clear non-claims deleted silently) | **Freeze** and check its numbers. If "Is Claude helping?" shows a low hit rate, **Hide** it |
| Driver language and translation; drafts in Russian and Kyrgyz (section 66) | Bot speaks the driver's language | Drivers, claims manager | Med (drivers speak Russian and Kyrgyz) | Very high (language heuristics, the KYRGYZ_CHECKED gate) | Med | **Freeze**. Keep translation to English; drop the Kyrgyz path if it is unused |
| Group left and returned (section 65) | Rejoined-group matching | Claims manager | Low (rare) | Med-high | Low | **Simplify**: treat a rejoined group as a new group and let staff relink it |
| Claim videos: from Telegram (section 54) and uploads up to 250 MB (section 72) | Dashcam and phone videos | Claims manager | Med: overlaps Samsara video | Very high (2 jobs, resumable uploads, bucket CORS, an unused fingerprint) | Legal evidence | **Simplify**: keep Telegram videos and the upload; drop the fingerprint job |

### Admin

| Feature | What it does | Who | Value | Cost | Risk | Verdict |
|---|---|---|---|---|---|---|
| Keeping records (retention, section 34) | Deletes on legal schedules | Admin | High (legal) | High; halts on unknown tables | **High**: irreversible deletes | **Keep**, deleting off until tested once on staging with every table |
| Reports (section 62) | Department tabs, CSV | GM, managers, every department | High | Med-high (counting rules) | Low | **Keep**. Freeze new tabs |
| GM role (section 51) | The GM sees everything; receives escalations | GM | High | Med | High (SSNs, test results) | **Keep** |
| View-only access (section 39) | Grants for outside viewers | Outside viewers | Low **(usage?)** | Med-high (an allowlist of routes, 12 view pages) | Med (personal data outside the company) | **Freeze**. If there are no active grants, **Hide** the menu item |
| Staff accounts and Settings | User admin | Admin | High | Med | Med | **Keep** |

### How to remove something safely

98 of 111 migrations refuse to roll back once their tables hold data. So **never "remove" with a rollback**. Use this order:

1. **Hide.** Turn the setting off, or remove the menu item and the BFF allowlist entry. Leave the API and tables. This can be undone in one commit.
2. **Stop the job.** Remove its scheduler and its JOBS entry so System health stops showing it.
3. **Export, then drop forward.** After about 30 days with no complaints, export the rows if the law requires keeping them. Then add a **new** additive migration that drops the tables, and remove the code in the same release. Respect retention: DQ files, claims and signed documents have legal keeping periods, so their *data* stays even when a *feature* goes.
4. **Never** delete the data of a Safety or claims record type just because its screen is gone.

## 2. Stop starting

These are paused or dropped. Each line is one decision for you.

| Item | State | Recommendation | Why |
|---|---|---|---|
| **Section 76 Co-driver, slices 2–5** | Approved Dec 15; slice 1 on dev | **Stop after slice 1.** Keep guides off | You are the only IT user, and you already have Claude. It adds a 6th Claude use, screenshots to an outside service, and another chat state machine. Revisit when there is a second IT person |
| **Section 68 morning plan and drafts** | Approved, not built | **Drop** | Needs you already orders the day; its own doc rates it lowest |
| **Section 75 other MCs' Google domains** | Approved Dec 15, 4 slices, not built | **Stop** | It multiplies the riskiest code (Google writes) by every MC and puts super admin keys in the database. Doing those accounts by hand costs minutes a week |
| **Section 71 part B slices 2–3** (Delete, Delete with Drive transfer) | On dev, not main; not tested on staging | **Hold. Release only slice 1** | Irreversible deletes; the Admin console already does this safely |
| **Section 74 IT keywords in groups** | On main, off | **Keep off.** Remove later | Reads all staff chat for a problem the bot and direct messages already solve |
| **Section 73 extras** (reply-tag, board, pending-comment wait) | On main | **No more work.** Cut per the table if usage is low | A third and fourth way into one ticket |
| **Section 63 native app** | On hold since Dec 9, branch not on origin | **Drop for now** (not just hold) | A second codebase, store accounts and push. Doubles the one-person maintenance. The phone layouts of the web app (section 58) cover the need |
| **Section 55 Russian pages for drivers** | Designed Dec 7, waiting on a legal adviser | **Park** until the adviser answers. Don't redesign | Real need (drivers), but it has legal weight (49 CFR 391.11 English proficiency, FCRA) and doubles every driver text |
| **Claims Telegram add-ons**: more Claude uses, more bot questions, more languages, local Bot API, voice messages | Ideas and partial work | **Stop** | 79 commits on updates since Dec 1; it is the most fragile area |
| **More demo phases** | Phases 1–4 done | **Stop** | Every feature pays a demo cost |
| **Any finance-adjacent work** (driver charges beyond recording) | — | **Stop** | Your own rule: no features without a department |

## 3. Before coworkers rely on it

The core daily work is:

- hiring a dispatcher;
- Dispatch records and leaving;
- IT setup and removal;
- the Safety DQ file;
- claims for the claims manager.

Finish and test these, and nothing else first:

1. **Release dev to main once, with no new features in it** except section 71 part B slice 1. Decide on slices 2–3 and Co-driver slice 1 first (see the plan). Use `npm run release:list`, and the CI must be green.
2. **The staging test of the core paths, end to end, as each real role** (not as admin):
   - invite → apply → sign → approve → IT setup → done;
   - mark left → removal → Google shows it closed;
   - driver application → screening → clearance → Ready for the road → expiring reminder;
   - a claim from `/claim` to closed.

   Use docs/workflow/staging-test-list.md.
3. **Fix the UX review's P1 items** (docs/ux-review-staging.md): status tabs running off the edge on IT tasks, Claims and Safety. Coworkers notice this on day one.
4. **Backups and restore, tested once:** a database restore and a storage restore on staging. With SSNs and DQ files, "we have backups" must be proven.
5. **The bus-factor kit.** This is the biggest risk, more than any feature:
   - give the emergency administrator's sealed password to the owner or the GM;
   - write one page on how to restart, roll forward and reach Render, Vercel, Google and Telegram;
   - write one page on what to do by hand if the app is down: a paper DQ checklist and a removal checklist.
6. **Retention tested once on staging** with every table, before deleting is turned on in production.
7. **Watch System health daily for 2 weeks** after release. A job that fails silently (reminders, LeavingSweeper, signed copies) is worse than a missing feature.

## 4. A short plan

**Weeks 1–2: feature freeze.** No new Design System sections and no new Claude, Google or Telegram uses. Only bug fixes, the UX P1s and the items in section 3. This would also be the moment for the waiting Prettier reformat, while nothing new is open.

**Order to finish and release what is waiting:**

1. Decide on section 71 part B slices 2–3 and Co-driver slice 1 (decisions below). If they wait, revert them on dev first, so main gets a clean release. The migrations are additive and not yet on main, so a revert on dev is safe *if staging's database is handled*. Staging already ran them, so either keep their tables there or reset staging. A simpler choice is to release them **hidden** behind their switches.
2. Release dev → main with slice 1 and the CI and workflow changes.
3. Run the core staging test (section 3, item 2). Fix only what blocks.
4. Turn on, in production, only what coworkers need. Keep `keywordsOn`, `guidesOn` and the Google delete actions off.

**Simplify first,** in this order. Biggest saving for the least risk:

1. **Help desk** (sections 69, 73, 74): one way in (`/it`, forward, add by hand); hide keywords, the board and reply-tag. This is the largest churn after the claims bot.
2. **Claims bot** (sections 53, 65 and 54's fingerprint): cut the pinned how-to state machine, the follow-up questions, the rejoined-group matching and the unused fingerprint job.
3. **One-time imports** (existing dispatchers, people who left, existing drivers, units, claims): hide each after its load, and remove the code a month later.
4. **Dispatch duplicates:** Undo leaving vs Rehire, Correct details vs Change name, Promote from page vs the team lead's request, and Former owners vs Already here vs the Accounts register.
5. **Demo:** stop requiring demo records for IT, Google and admin screens.

**After 30 days in production:** read Reports, Settings › Claude usage and System health. Turn each **(usage?)** verdict in this table into Keep or Hide.

## Decisions for you (one per line)

1. Feature freeze for 2 weeks: **yes / no**
2. Co-driver: stop after slice 1, guides kept off: **yes / continue**
3. Section 75 (other MCs' Google): stop: **yes / continue**
4. Section 71 part B slices 2–3: hold (revert on dev or release hidden): **hold / release**
5. Section 74 keywords: keep off, remove later: **yes / no**
6. Section 63 native app: drop (not just hold): **drop / hold**
7. Section 55 Russian pages: park until the adviser answers: **yes / no**
8. Help desk simplification (one way in, no board): **yes / no**
9. Claims bot simplification (cut how-to state machine, follow-ups, rejoined groups, fingerprint): **yes / no**
10. Hide the one-time imports after their loads: **yes / no**
11. Give the emergency administrator to a second trusted person: **yes / no**
12. Stop adding demo phases: **yes / no**
