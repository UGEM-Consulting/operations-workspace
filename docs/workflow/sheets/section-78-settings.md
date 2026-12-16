## Section 78: Settings, made clear

**Why:** the only administrator finds Admin › Settings complicated and hard to search (Dec 16, 2026). It is 5.3 screens at 1366 and 8.7 on a phone, mixes links, reports and per-person actions with settings, splits Claude across two pages, has seven Save buttons with two models, and puts switches that post in groups or change Google beside everyday numbers. A clarity redesign only: **no new settings, no API change**, during the feature freeze. Review, inventory and old-to-new map: docs/settings-ux/review.md.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator | Settings and every page in its list | change everything, as now |
| IT specialist, GM, every other role | nothing in Settings (as now; routes answer 404/403) | — |

Unchanged: who sees Telegram (administrators, GM), Keeping records, Security, System health, IT guides.

### Layout
- **Settings has its own list on the left** (the Lists page's pattern), with a search box above it: **Overview, Sign-in, IT work, Help requests, Claude, Google Workspace.** Each is a page with its own address (`/settings`, `/settings/sign-in`, `/settings/it`, `/settings/help`, `/settings/claude`, `/settings/google`, `/settings/google/[id]`). Old links keep working: `/settings/claude` and `/settings/google` stay, and Settings' old `#` anchors land on the new page.
- **Overview** (the landing page): *Needs you* first (an MC's refused or expiring Google key, no emergency administrator, Claude not connected while a use is on, a use at 90% of its month), then one row per area: its name, one plain line, its state (e.g. "Connected · 6 of 8 uses on"), and Open. Last, one line "Elsewhere in Admin: Telegram, Security, System health, Keeping records".
- **Search** filters a fixed list of every setting (and those that live elsewhere: Telegram alert routes, Keeping records' deleting, claims keywords, emergency administrator) by name and common words ("limit", "2FA", "cost"); a result opens its page and highlights the field. Nothing is sent anywhere; no matches says so and offers the list.
- **Every page:** a title, one line saying what it changes, cards in the order of how often they change, and, last, a **Danger zone** card with a red border. Plain names (the map), one-line descriptions, longer explanations behind "What is sent" or "Technical details".
- **Phone (below 1024px):** the list is the Settings home (each row with its state and a chevron, search on top, Needs you first); a page opens with "‹ Settings". No side-by-side.

### Save model (every Settings page)
- Everything outside the Danger zone is **one form per page**. Changing anything shows a **save bar** stuck to the bottom of the window: "2 changes not saved · Discard · Save changes". Leaving the page with changes asks first (useLeaveGuard and beforeunload). After saving: toast "Saved", the bar goes, each card's foot says "Changed Dec 16 by Morgan Ellis" (where the API sends it).
- Behind the bar each card still saves to its own endpoint, in page order, with its own version, and only the changed ones. **(default, confirm)**
- **Danger zone actions are not in the form**: each has its own button, a dialog saying exactly what happens and who sees it, and applies at once. They are: Require two-step verification for all staff (and back); Read group chats for IT problems (on posts the one-time notice in every group); One-click actions that change Google (per connection); Remove an MC's connection (types the domain, as now).
- /it per group becomes ticks inside the Help requests form (saved with the bar), not instant switches.

### Refused, and why
- Someone else saved a card first (409): the bar stays, that card shows "Changed by someone else just now. Reload to see it; your other changes were saved." Cards saved before it stay saved.
- A value out of range: the field says its range; Save changes stays off until fixed.
- An older API without a card's endpoint (404): the card and its Overview row are hidden, as today, and its search entries too.
- Claude not connected: Claude's switches stay off (as now) and Overview says "Not connected". An MC's refused key: Needs you, with Replace key.
- A danger action whose page is stale: the dialog refuses with the 409 message and reloads.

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
- Each person's two-step verification and Google link: **Admin › Security › People**, as Reset two-step verification and Unlink Google in each row's menu beside Unlock and Forget devices, with today's dialogs. Its columns gain Two-step and Google. **(default, confirm)**
- Is Claude helping?: its own page under Claude, `/settings/claude/results`, opened from the Claims group ("See how Claude did"). Still administrators only. **(default, confirm)**
- Links that repeat the sidebar (Security, Telegram, System health, IT guides, Keeping records): removed; search and Overview's last line find them.

### Not included
No new settings or switches; no settings for IT specialists or the GM; Telegram's, Keeping records' and Security's own pages stay as they are (apart from the People row menu); no change to what Claude reads or to any limit; no light-theme work; no settings history page.

### Slices
1. **List, Overview and pages (2 days):** the Settings list and search box (search empty for now), Overview with Needs you and states, phone home; today's cards moved unchanged onto Sign-in, IT work and Help requests; the per-person table moved to Security › People; old anchors redirected.
2. **Words, save bar, danger zones (2 days):** the map's names and one-line descriptions on Sign-in, IT work, Help requests and Google Workspace; the save bar and leave guard; Danger zones with their dialogs; /it ticks inside the form; Technical details disclosures.
3. **Claude and search (2 days):** Claude regrouped by department with each use's switch, month and cost in one row, the help uses moved in, How Claude did on its own page; the search list.
