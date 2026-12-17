## Section 78: Settings, made clear

**Approved Dec 16, 2026** with every recommended default: the list on the left; Google one-click actions in the Danger zone; /it ticks saved with the page; How Claude did on its own page; Claude's help-request switch and limits on Claude (linked from Help requests); IT work and Help requests as two pages.

**Why:** the only administrator finds Admin › Settings complicated and hard to search (Dec 16, 2026). It is 5.3 screens at 1366 and 8.7 on a phone, mixes links, reports and per-person actions with settings, splits Claude across two pages, has seven Save buttons with two models, and puts switches that post in groups or change Google beside everyday numbers. A clarity redesign only: **no new settings, no API change**, during the feature freeze. Review, inventory and old-to-new map: docs/settings-ux/review.md.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator | Settings and every page in its list | change everything, as now |
| IT specialist, GM, every other role | nothing in Settings (as now; routes answer 404/403) | — |

Unchanged: who sees Telegram (administrators, GM), Keeping records, Security, System health, IT guides.

### Layout
- **Settings has its own list on the left** (the Lists page's pattern), with a search box above it: **Overview, Sign-in, IT work, Help requests, Claude, Google Workspace.** Each is a page with its own address (`/settings`, `/settings/sign-in`, `/settings/it`, `/settings/help`, `/settings/claude`, `/settings/google`, `/settings/google/[id]`). Old links keep working: `/settings/claude` and `/settings/google` stay; `/settings/claude?period=…` (today's Is Claude helping?) redirects to `/settings/claude/results?period=…` on the server; Settings' old `#` anchors are sent to their new page by a small script in the browser (the part after `#` never reaches the server; nothing links to them today, so this is for bookmarks).
- **Overview** (the landing page): *Needs you* first (an MC's refused or expiring Google key, no emergency administrator, Claude not connected while a use is on, a use at 90% of its month), then one row per area: its name, one plain line, its state (e.g. "Connected · 7 of 9 uses on"), and Open. Last, one line "Elsewhere in Admin: Telegram, Security, System health, Keeping records".
- **Search** filters a fixed list of every setting (and those that live elsewhere: Telegram alert routes, Keeping records' deleting, claims keywords, emergency administrator) by name and common words ("limit", "2FA", "cost"); a result opens its page and highlights the field. Nothing is sent anywhere; no matches says so and offers the list.
- **Every page:** a title, one line saying what it changes, cards in the order of how often they change, and, last, a **Danger zone** card with a red border. Plain names (the map), one-line descriptions, longer explanations behind "What is sent" or "Technical details".
- **Phone (below 1024px):** the list is the Settings home (each row with its state and a chevron, search on top, Needs you first); a page opens with "‹ Settings". No side-by-side.

### Save model (every Settings page)
- Everything outside the Danger zone is **one form per page**. Changing anything shows a **save bar** stuck to the bottom of the window: "2 changes not saved · Discard · Save changes". Leaving the page with changes asks first (useLeaveGuard and beforeunload). After saving: toast "Saved", the bar goes, each card's foot says "Changed Dec 16 by Morgan Ellis" (where the API sends it).
- Behind the bar each card still saves to its own endpoint, in page order, with its own version, and only the changed ones. **(default, confirm)**
- **Danger zone actions are not in the form**: each has its own button, a dialog saying exactly what happens and who sees it, and applies at once. They are: Require two-step verification for all staff (and back); Read group chats for IT problems (on posts the one-time notice in every group; its dialog shows the bot's exact English words, with the Russian a click away); One-click actions on IT checklists (per connection; an MC's needs an authenticator code in the dialog); Remove an MC's connection (types the domain, as now).
- **Sign in with Google has one home, Sign-in:** one row per Google account. The main company's is a switch in the form; each MC's is a Turn on/Turn off button whose dialog asks for the authenticator code and applies at once (as today); an account whose key was refused shows Off with the reason; one not set up in the server's settings shows "Not set up" with no button. The Google Workspace pages show sign-in as a state with "Change on Sign-in".
- **Danger buttons wait for the form:** a danger action often saves to the same record as the form (Read group chats is in the help settings; one-click actions in each Google connection), so while the page has unsaved changes every danger button is off and says "Save or discard your changes first", with a Save changes button right beside that message. After a danger action the page reloads that card. Turning Read-only checks off also turns one-click actions off, and its switch says so.
- /it per group becomes ticks inside the Help requests form (saved with the bar), not instant switches. While reading is on, a newly ticked group warns that saving posts the IT notice there, and Save changes asks once before posting. With more than 8 groups, a filter (department or team) and a search show above the list.
- An MC's two Admin-console confirmations move into its form and save with the page, as the main company's do (today they save at once and move the connection's version, which would make the next Save look like someone else's change). The settings POST already takes them; no API change.
- Saves that go to another page's record: Claude › IT help's switch and two limits live in the help settings, so the Claude page reads settings/help and sends its other fields back as they are. Security › People reads the staff list as well as the security list and joins them for the Google column. No API change either way.

### Refused, and why
- Someone else saved a card first (409): the bar stays, that card shows "Changed by someone else just now. Reload to see it; your other changes were saved." Cards saved before it stay saved.
- A value out of range: the field says its range; Save changes stays off, and the bar says "1 field needs fixing" with a button that jumps to it.
- The server can't be reached, or times out part way: "Couldn't reach the server; some changes may be saved. Reload to check." Nothing retries by itself.
- After a refused card, Reload brings the other person's values. Keeping a list of what you had typed is left out of slice 2 (Reload asks before throwing it away); add it if it turns out to matter.
- Two-step for all staff and the /it ticks carry no version: the last save wins, as today.
- An older API without a card's endpoint (404): the card and its Overview row are hidden, as today, and its search entries too. A field an older API doesn't send (Read group chats, a Claude limit, the morning plan, translations, an MC's sign-in) hides its row and its search entry, as today.
- Claude not connected: a part that is on stays on and can be turned off; one that is off can't be turned on (as now). Overview says "Not connected", and Needs you lists it only while a part is on. An MC's refused key: Needs you, with Replace key.
- A danger action whose page is stale: the dialog refuses with the 409 message and reloads.
- A danger button that can't be used says why beside it (and the API refuses the same): unsaved changes; problem words not saved ("Save problem words first"); one-click actions with read-only checks off ("Turn read-only checks on first"); an MC's actions before a test has passed and both confirmations are saved ("Test the connection and confirm both first"); an MC whose key Google refused ("Replace the key first"); sign-in not set up in the server's settings ("Not set up").

### Kept, and never kept
Nothing new is stored. Search runs in the browser over a fixed list; nothing typed is sent or kept. No secret is ever shown (Google keys stay as today: ID and dates only).

### Messages and alerts
None new. Turning on Read group chats for IT problems still posts its one notice per group (section 74); the dialog says so first.

### Migration and rollback
None. Web only.

### During the deploy
Web only, so no overlap: the new web calls the same endpoints. A page whose endpoint answers 404 hides its card, as today.

### Live demo
Uses the demo's existing settings records. Adds nothing except a refused MC key (already there: Cedar Line Carriers) and no emergency administrator (already there), so Overview's Needs you shows both.

### Moved out of Settings (not settings)
- Each person's two-step verification and Google link: **Admin › Security › People**, as Reset two-step verification and Unlink Google in each row's menu, with today's dialogs. Forget devices (today a button in its own column) joins the same menu. Each item shows only when it applies: Unlock while locked, Forget devices with a trusted device, Reset with two-step on, Unlink with Google linked. Today's columns stay (Person, Role, Two-step, Trusted devices, Last sign-in) and Google is added. **(default, confirm)**
- Is Claude helping?: its own page under Claude, `/settings/claude/results`, opened from the Claims group ("See how Claude did"); its Period select stays on that page. Still administrators only. **(default, confirm)**
- Links that repeat the sidebar (Security, Telegram, System health, IT guides, Keeping records): removed; search and Overview's last line find them.

### Not included
The save bar sits above the closed Co-driver button; an open Co-driver panel covers its right end until it is closed (built that way in slice 2).
No new settings or switches; no settings for IT specialists or the GM; Telegram's, Keeping records' and Security's own pages stay as they are (apart from the People row menu); no change to what Claude reads or to any limit; no light-theme work; no settings history page.

### Slices
1. **List, Overview and pages (2 days; built Dec 16):** the Settings list, Overview with Needs you and states, phone home; today's cards moved unchanged onto Sign-in, IT work and Help requests; the per-person table moved to Security › People. The search box waits for slice 4 (an empty box would be a dead control). The old Settings page had no anchors, so nothing needed redirecting. A page whose settings fail to load (not a 404) stays in the list, marked Couldn't load.
2. **Words and the save bar (2 days; built Dec 16):** the map's names and one-line descriptions on Sign-in, IT work, Help requests and Google Workspace; the save bar, leave guard and its failure cases on those pages; /it ticks and an MC's confirmations inside the form; Sign in with Google gathered on Sign-in; Technical details disclosures.
3. **Danger zones (1–2 days; built Dec 16):** each Danger zone with its dialog (the bot's exact notice, the code where needed), the waiting rule and every reason a button is off.
4. **Claude and search (2 days; built Dec 16):** Claude regrouped by department with each use's switch, month and cost in one row, the help uses moved in (the save bar across up to 5 records, the hardest part), How Claude did on its own page with the old `?period` link redirected; the search list.
