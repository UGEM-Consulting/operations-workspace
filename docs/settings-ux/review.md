# Admin › Settings: UX review and proposal (Design System section 78)

Drawn Dec 16, 2026 at the user's request ("Settings is very complicated: not clear, and hard to find things"). A clarity redesign of what exists: no new settings, no API change (see the rules sheet, docs/workflow/sheets/section-78-settings.md). Looked at in the live demo as an administrator at 1920, 1366 and 390px.

## 1. What is there now

Settings (`/settings`) and its two sub-pages are for **administrators only** (`settings` in auth/policy.ts). IT specialists and the GM never see them; the GM sees Telegram, IT sees IT tasks and IT guides.

| Page | Height at 1920 / 1366 / 390 | Save buttons |
|---|---|---|
| Settings | 4,705 / 4,784 / 7,322 px (4.4 / 5.3 / 8.7 screens) | 3, plus 2 group switches that save at once |
| Settings › Claude | 4,666 px at 1366 | 4 |
| Settings › Google Workspace | about 2,600 px at 1366 | 1, plus Test connection, Replace key, per-MC Save |

### Every setting

How often: **R** rarely (once at setup, or a few times a year), **S** sometimes (monthly), **O** often (weekly). Risk: **Low** (only changes the workspace's own timing or wording), **Med** (changes what staff see or what is sent to Anthropic), **High** (reaches people or systems outside the page: posts in groups, changes Google, locks people out, deletes).

| # | Where now | Setting | What it does | How often | Risk | Also referred to |
|---|---|---|---|---|---|---|
| 1 | Settings › Security | Two-step verification required for (Administrators only / All staff) | Who must use two-step verification | R | High (All staff: everyone without it is stopped at their next request) | Account security; Staff accounts |
| 2 | Settings › Security › Staff table | Reset two-step verification (per person) | Signs them out everywhere, set up again | S | High | Admin › Security (People) has Unlock and Forget devices for the same people |
| 3 | Settings › Security › Staff table | Unlink Google (per person) | Signs them out, password only until relinked | R | Med | Account security; Google Workspace (2 people linked) |
| 4 | Settings › Security | Card linking to Security | Link only | — | — | Sidebar Admin › Security (duplicate) |
| 5 | Settings › Messages | Card linking to Telegram | Link only | — | — | Sidebar Admin › Telegram (duplicate) |
| 6 | Settings › Messages | Card linking to Claude, with "On." | Link and a one-word state | — | — | — |
| 7 | Settings › Messages | Card linking to System health | Link only; not a setting | — | — | Sidebar Admin › System health (duplicate) |
| 8 | Settings › IT › IT targets | New hire setup, Company account requests, Team lead sign-ins, Load board seats (business days, 1–15) | When IT tasks fall due | R | Low | IT tasks (Due dates), home page Needs you |
| 9 | Settings › IT › Cover when IT is away | Who gets IT's alerts, overdue removal count to the GM, emergency administrator | Read-only status, no setting | — | — (but "no emergency administrator" is a real risk) | Staff accounts (where the emergency administrator is marked) |
| 10 | Settings › IT › Help requests | Answer within (IT hours, 1–40) | When a help request is due | R | Low | IT tasks › Help |
| 11 | ″ | Requests one person may open an hour (1–50) | Flood limit | R | Low | — |
| 12 | ″ | Private chats with the bot | Staff may write the bot privately | R | Med | Account security (Telegram) |
| 13 | ″ | Read @mentions of IT in groups with /it on | Mentions become requests | R | Med | — |
| 14 | ″ | Let Claude sort unclear mentions + Claude's sortings a month | Claude use | R | Med (sent to Anthropic) | Settings › Claude "Every use" says "On Settings › IT" |
| 15 | ″ › IT words | Look for IT problems in group messages | Reads group chats for problem words; **posts a notice in every group once, can't be undone** | R | High | Claude "Every use" |
| 16 | ″ › IT words | Problem words (list) + Add suggested words | Which words count | S | Low | — |
| 17 | ″ › IT words | Keyword checks a month | Claude limit for #15 | R | Med | Claude |
| 18 | ″ › IT words | This month's counts | Read-only report | — | — | Reports › IT |
| 19 | ″ › IT words | Try a message | Test tool (counts toward Claude's month) | S | Low | — |
| 20 | ″ › Groups | /it on or off per group | **Saves the moment it is ticked**, unlike the rest of the card | R | Med | Admin › Telegram (the same groups) |
| 21 | Settings › IT | Card linking to IT guides | Link; content, not a setting | — | — | Sidebar IT › IT tasks › IT guides (duplicate) |
| 22 | Settings › IT | Card linking to Google Workspace | Link, no state shown | — | — | — |
| 23 | Settings › Records | Card linking to Keeping records | Link | — | — | Sidebar Admin › Keeping records (duplicate). The deleting switch (High) is there |
| 24 | Claude | Every use (table) | Overview of 7 uses; the help one says "On Settings › IT" | — | — | — |
| 25 | Claude | Is Claude helping? (period, agreed %, missed claims, table) | Claims report, not a setting, above every switch | S (read) | — | Reports |
| 26 | Claude › Claude reads flagged messages | Ask Claude about messages the keywords flag | Claims Claude use | R | Med | Insurance › From Telegram › Groups and keywords |
| 27 | ″ | Ask "Is this a claim?" only when Claude thinks it's one | Fewer questions in drivers' groups | R | Med | ″ |
| 28 | ″ | Most messages a month | Limit | S | Low | — |
| 29 | Claude › Try a message | Test tool | — | S | Low | — |
| 30 | Claude › Translations and drafts | Switch + a month | Claude use | R | Med | From Telegram; Groups and keywords |
| 31 | Claude › IT and admin | Draft IT guides, Morning plan, Draft notes and vendor messages, uses a month | Claude uses | R | Med | IT guides, home, checklists |
| 32 | Claude › Co-driver | Co-driver, Screenshots, questions a month, each person each day | Claude use | R | Med (Screenshots: High for privacy) | Co-driver button on every page |
| 33 | Claude | How Anthropic handles what is sent | Text | — | — | — |
| 34 | Google › Connections | Add an MC's Google account, Replace key, Open | Connections | R | High | Account security, IT checklists |
| 35 | Google › Main | Test connection | Check | S | Low | — |
| 36 | ″ | Read-only checks | Hourly reads of Google | R | Med | IT checklists, Compared with Google |
| 37 | ″ | Dispatch group | Which group the checklist step means | R | Low | IT checklists |
| 38 | ″ | Sign in with Google | Staff may sign in with Google | R | High | Sign-in page, Account security |
| 39 | ″ | One-click actions | Buttons on checklists that **change Google** | R | High | IT checklists |
| 40 | ″ | Two administrator confirmations (licenses, forwarding) | Gate for Create in Google | R | Med | IT checklists |
| 41 | Google › an MC | Its own checks, Dispatch group, two Admin-console confirmations (saved at once), actions and sign-in (each needs an authenticator code to turn on), Replace key, Remove connection | As 36–40, per MC | R | High | ″ |
| — | Elsewhere | Telegram: linked groups and where each alert goes | — | S | Med | Settings card (duplicate link) |
| — | Elsewhere | Keeping records: Delete records past their period, holds | — | R | High | Settings card |
| — | Elsewhere | Insurance › From Telegram › Groups and keywords (claims keywords, languages) | — | S | Med | Claude page talks about it |

## 2. The problems

1. **Grouped by technology, not by task.** "Messages" holds Telegram, Claude and System health. Claude's switches are split: four on Settings › Claude, two (sorting mentions and the IT words limit) inside IT › Help requests, and the Claude page says "On Settings › IT". To answer "what does Claude read and what does it cost?" you visit two pages.
2. **Half the page is links the sidebar already has.** 5 of the 12 cards (Security, Telegram, System health, IT guides, Keeping records) only repeat Admin menu items. "Security" appears three times (group heading, card, menu item) meaning two different things.
3. **Things that aren't settings take most of the room.** The per-person two-step table (12 rows today, growing with staff) is the first and biggest thing on the page, and it is a second per-person security table beside Admin › Security's People table. Cover when IT is away is a status. Is Claude helping? is a claims report sitting above every Claude switch. Monthly counts sit in the middle of forms.
4. **Too long, no way to jump.** 5.3 screens at 1366, 8.7 on a phone, Claude another 5.2 screens; no in-page menu and no search. Google Workspace is two clicks deep with no state shown on the way.
5. **Several save models on one page.** Save requirement, Save targets, Save (help), four Saves on Claude, one Save on Google for three switches; but /it per group saves the moment it is ticked, in the middle of a card whose other fields wait for Save. Nothing says what is unsaved, and leaving loses changes without asking.
6. **Dangerous switches sit next to everyday ones, under the same Save.** "Look for IT problems in group messages" (posts a notice in every group, once, for good) is a checkbox between "answer within hours" and the problem words, saved by the same button. "All staff" two-step verification is a dropdown with an outline Save. One-click actions (changes Google) is a switch beside the Dispatch group text field.
7. **Jargon and inside words.** "/it on", "IT words", "section 69's words decide", "masked", "Every use", "Sensitivity", "About each", "Render's settings", "OAuth client", "redirect URI", "Checks paused", "Keyword checks" vs "Claude reads flagged messages" for the same thing. Section numbers leak into staff-facing text.
8. **Explanations are either far too long or missing.** The help card opens with a 40-word sentence; IT words carries three paragraphs; the Claude privacy lists are repeated per card. Yet nothing on Settings says whether Google is connected, how many groups take /it, or that an MC's key was refused, until you open its page.
9. **Phones.** Everything is one column, 8.7 screens; the two-step table becomes stacked cards; each Save is far below its fields.

## 3. Three layouts

**A. A settings home with search and categories, each its own page.** Settings opens on a search box and six category tiles (status on each); a tile opens its own page with a Back link. Short pages and good on phones, but every switch between categories goes back through the home, and the admin loses sight of where they are.

**B. Left list inside Settings (recommended).** The same pattern as Admin › Lists: a 240px list on the left (Overview, Sign-in, IT work, Help requests, Claude, Google Workspace), with a search box above it; each item is its own page and address (`/settings/help`). Overview is the landing page: what needs you, then one line per area with its state. On a phone the list *is* the home and each item opens a page. One click between any two settings pages, you always see where you are, and it reuses a component staff already know.

**C. Move each setting to its feature, Settings keeps only workspace-wide ones.** IT due dates and Help requests under IT tasks (a gear button), Claude for claims under From Telegram, Google under IT. Each setting sits beside what it changes, but the only administrator then has to remember six places, Claude's uses would be scattered again (problem 1), and IT specialists can't change them anyway, so the feature pages would grow admin-only corners.

**Recommendation: B**, borrowing from C only where something isn't a setting: the per-person two-step and Google actions go to Admin › Security's People table (beside Unlock and Forget devices), and Is Claude helping? gets its own page under Claude. Everything else stays in Settings, regrouped.

## 4. Old to new

| # | Now | New place | New name |
|---|---|---|---|
| 1 | Security › Required for | Sign-in › Danger zone | Require two-step verification for all staff (button + dialog); administrators always |
| 2–3 | Security › Staff table | Admin › Security › People, row menu | Reset two-step verification; Unlink Google (same dialogs) |
| 4, 5, 7, 21, 23 | Link cards | Removed from Settings (sidebar has them); Overview's "Elsewhere in Admin" line and the search find them | — |
| 6 | Messages › Claude card | Left list › Claude, with its state on Overview | Claude |
| 8 | IT › IT targets | IT work › Due dates | Due dates for IT tasks |
| 9 | IT › Cover when IT is away | IT work › When IT is away (read-only); no emergency administrator also shows in Overview's Needs you | When IT is away |
| 10–13 | IT › Help requests | Help requests › How requests come in / Answering | Private chats with the bot; @mentions of IT; Answer within; Requests per person an hour |
| 14 | Help › Let Claude sort unclear mentions + limit | Claude › IT help | Sort unclear mentions of IT; a month |
| 15 | Help › Look for IT problems in group messages | Help requests › Danger zone | Read group chats for IT problems (button + dialog) |
| 16, 19 | Help › Problem words, Try a message | Help requests › Problem words | Problem words; Try a message (opens below) |
| 17 | Help › Keyword checks a month | Claude › IT help, on the row Read group chats for IT problems (its state follows Help requests) | Group chat checks a month |
| 18 | Help › this month's counts | Help requests › Problem words, one line under the list | This month |
| 20 | Help › Groups /it on | Help requests › Groups that take /it, ticks saved with the page | Groups that take /it |
| 22 | IT › Google card | Left list › Google Workspace, its state on Overview | Google Workspace |
| 24 | Claude › Every use | Claude, as the page itself: one row per use with its switch, month and cost, grouped Claims / IT help / IT and admin / Co-driver | — |
| 25 | Claude › Is Claude helping? | Claude › Claims › "See how Claude did" → its own page `/settings/claude/results` | How Claude did on claims |
| 26–28 | Claude › Claude reads flagged messages | Claude › Claims | Check flagged claim messages; Ask in the group only when Claude thinks it's a claim; a month |
| 29 | Claude › Try a message | Claude › Claims, Try a message (opens below) | — |
| 30 | Claude › Translations and drafts | Claude › Claims | Translate and draft for claims; a month |
| 31 | Claude › IT and admin | Claude › IT and admin | Draft IT guides; Morning plan; Draft notes and vendor messages; a month |
| 32 | Claude › Co-driver | Claude › Co-driver | Co-driver; Screenshots; a month; each person a day |
| 33 | Claude › How Anthropic handles | Claude, one "What is sent and how Anthropic keeps it" line at the top, opening the text; each use's "What is sent" opens in its row | — |
| 34 | Google › Connections | Google Workspace (one row per connection, state badges) | — |
| 35–37, 40 | Google › Main | Google Workspace › Main company | Read-only checks; Dispatch group; Administrator confirmations |
| 38 | Google › Sign in with Google (main and each MC) | Sign-in › Sign in with Google, one row per account (main in the form; an MC's asks for its code); Google pages show the state | Sign in with Google |
| 39 | Google › One-click actions | Google Workspace › a connection › Danger zone | One-click actions on IT checklists (button + dialog) |
| 41 | Google › an MC: checks, Dispatch group, confirmations | Google Workspace › that MC, all saved with the page | Read-only checks; Dispatch group; Before Create in Google |
| 41 | Google › an MC: actions, Remove | Google Workspace › that MC › Danger zone (actions ask for a code in the dialog) | One-click actions on IT checklists; Remove this connection |
| — | Technical facts (service account, key, redirect URI, last read) | A "Technical details" disclosure on each connection | — |

## 5. Design review (Dec 16) and the calls left for you

A fresh review against docs/workflow/design-review.md found three serious points, all fixed in the screens and the sheet: (1) danger buttons and the save bar can write the same record, so danger buttons wait while the page has unsaved changes; (2) an MC's page had lost its Dispatch group and two Admin-console confirmations, and its sign-in needs an authenticator code, so it moved to the Danger zone; (3) ticking a group while group chats are read would post the notice silently, so it now warns and Save asks first. Also fixed: missing failure cases (network, out-of-range off-screen), one name per thing, older-API fields, empty and not-connected states, Security keeping today's columns, counts that match, the "needs you" marks readable without colour, and the phone Danger zone.

Judgement calls (the first option is the default, drawn):
1. **Google one-click actions:** (a) in the Danger zone, off while changes are unsaved; or (b) back in the form, with Save asking for a code. Recommend (a).
2. **/it group ticks:** (a) saved with the bar, with the posting warning; or (b) instant ticks with a toast, as today. Recommend (a): one save model everywhere.
3. **Is Claude helping?:** (a) its own page under Claude, administrators only; or (b) on Reports › Insurance, where the claims manager would see it too. Recommend (a): no change in who sees it.

## 6. Second review (Dec 16), fixed

A second session checked the design against the API and web code. Fixed: an MC's two confirmations move into its form (they shared the connection's version with the save bar); the notice dialog shows the bot's exact words (help-keywords.ts NOTICE_WORDS); every reason a danger button is off is listed and shown; Sign-in lists every Google account, Cedar Line included, and is now the one place to turn Google sign-in on and off; the old `/settings/claude?period=` link redirects; Security's Forget devices column joins the row menu, each item only when it applies; `#` anchors are redirected in the browser; the danger zones became their own slice; the waiting danger button has Save changes beside its message.

Two placements left for you:
- **Claude for help requests:** (a) its switch and limits on Claude, with a line on Help requests linking there (drawn: Claude is the one place for what AI reads and costs); or (b) on Help requests, with Claude's page listing them with a link. Recommend (a).
- **IT work and Help requests:** (a) two pages as drawn; or (b) one page "IT" with Due dates, When IT is away and Help requests as its cards (about 2 screens). Recommend (b) only if you think of them as one place; the names alone don't say which holds what.

**Approved Dec 16, 2026** with every recommended option: Claude for help requests stays on Claude (a); IT work and Help requests stay two pages (a).
