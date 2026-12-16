# UX/UI review of staging (Dec 14, 2026)

A read-only review of the staging web app (deployed from `dev` at 613182e). Nothing was changed. Each finding names the page, the width and the role, what is wrong, the likely cause and a suggested fix. Findings that come from one shared component are grouped, worst first.

**How it was checked**
- Staging, signed in as the Stage administrator (sees every menu), dark appearance, at 1366×800, 1920×1080 and 390×844.
- Every menu page plus one detail page of each kind: a dispatcher, a Safety driver, a claim, an IT removal and a help request.
- A script on each page measured sideways overflow, clipped and wrapped elements, badge heights, button heights, heading sizes and table widths. Screenshots confirmed what it found.
- Role homes that the administrator doesn't see (the GM's home, the Safety home and the team lead's My team) were checked in the local live demo. The demo renders the same pages with fictional records.
- Compared with the approved Design System screens in `harness/index.html`: DashboardScreen, AdminItHomeScreen (section 67), ItTasksDuePhoneScreen, and sections 58 and 59 for the phone Show select.
- **Not covered:** light appearance, tablet width (768), and signing in to staging as each of the other roles (the demo stood in for their homes).

---

## P1: broken or seen on many pages

### 1. Status tabs run off the edge with no sign that more exist (shared: `components/ui/tabs.tsx`, `components/ui/filter-bar.tsx`)
| Page | Width | Role | What happens |
| --- | --- | --- | --- |
| IT tasks | 1366 | Admin, IT | 12 tabs. About 410px of tabs is hidden: *Removal, Scheduled, Finished, All* can't be seen. Still cut off at 1920 (1392px of tabs in a 1078px box). |
| IT tasks | 390 | Admin, IT | Only 2½ of the 12 tabs show. |
| Claims | 1366 | Admin, Claims manager | 9 tabs. *All 9* is cut off. |
| Safety › Drivers | 1366 | Admin, Safety | 8 tabs. *Closed* is cut in half and *All* is hidden. |
| Invitations | 390 | Admin, Dispatch manager | The tab strip opens scrolled to *All*, so the first tabs are hidden on the left. |
| Lists (side menu) | 390 | Admin | *Load board accounts* is cut off. |

**Cause:** the segment list is `overflow-x-auto` with `[scrollbar-width:none]`, so it scrolls but shows no scrollbar, fade or arrow. On phones, the `phoneSelect` "Show" select (approved in sections 58 and 59) is switched on only for Dispatchers and Safety › Drivers. Claims has its own version.

**Suggested fix:**
- Phones: turn `phoneSelect` on for every FilterBar with more than 4 statuses. That covers IT tasks, Invitations, Applications, Teams, Staff accounts and Lists. It could also become the default.
- Desktop: either let the segment list wrap onto a second line (`flex-wrap`) or use the Show select below `2xl` when there are more than 6 statuses. **Needs a quick design check.**

### 2. The admin and IT home doesn't match the approved design (`app/(workspace)/dashboard/page.tsx`, `features/dashboard/needs-you.tsx`)
- **Where:** Dashboard at all widths, for the administrator and IT specialist.
- **On staging:**
  - "Needs you" is a full-width card **above the page heading**, with no limit on its rows. On staging it has about 50 rows, so "Welcome back" starts about 2,100px down at 1366 and about 2,800px down on a phone.
  - The four tiles are missing. Below the list comes the older dispatch-manager dashboard.
- **Approved design** (AdminItHomeScreen and AdminItHomePhoneScreen, section 67): the heading, then four tiles (Overdue, Due today, Blocked, Alerts not delivered), then Needs you **beside** the department cards. On a phone: four tiles, then Needs you.
- **Also:** a second, screen-reader-only `<h2>Needs you</h2>` is rendered after the card, so the heading is announced twice.
- **Suggested fix:**
  - Build the section 67 layout: PageHeader first, then a tile row, then a two-column grid with Needs you and the department cards.
  - Cap Needs you at about 8 rows, with "Show all N" linking to IT tasks › Overdue.
  - Remove the duplicate sr-only heading.

### 3. The sidebar menu scrolls sideways on every page (`components/sidebar.tsx:63`)
- **Where:** every page from 1280px up, for every role with an Insurance section. It shows on Windows, where scrollbars take up space.
- **What:** the menu shows a horizontal scrollbar above the account button, because the content is 8px wider than the menu.
- **Cause:** each section's `<ul className="grid gap-0.5">` has an `auto` column that grows to the items' min-content width. The Insurance items (with count pills) measure 232px against 216px of room, and the vertical scrollbar takes 15px more.
- **Suggested fix:** `grid grid-cols-[minmax(0,1fr)] gap-0.5` on the `<ul>`, or `min-w-0` on each `<li>`. Adding `overflow-x-hidden` to the nav as well is a safety net.

### 4. Status badges wrap onto two lines (`components/ui/status-badge.tsx:16`)
- **Where:**
  - "To acknowledge" in a dispatcher's Paperwork card (1366, admin and dispatch manager): the badge is 44px tall instead of 24.
  - "Waiting for IT" in the IT tasks table (1366).
- **Cause:** `Badge` has `max-w-full` but no `whitespace-nowrap`, so a narrow table cell breaks the label.
- **Suggested fix:** add `whitespace-nowrap` to `Badge`. If a badge must shrink, `truncate` it with a title rather than wrapping.

### 5. Tables squeezed or spilling at 1366 (shared: `components/ui/table.tsx` and each page's columns)
At 1366 the content area is about 1,021px, and `hideBelow: 'xl'` (1280px) never hides anything at that width.

| Page | Problem at 1366 |
| --- | --- |
| Onboarding › Invitations | 7 columns need 1,086px in 1,021px, so the table scrolls sideways. *Employment* is squeezed to 4 lines ("Dispatcher · Stage Freight · Avery Stage"), while *Expires or decided* runs off the right edge. |
| Lists › MCs | *Used by* is about 50px wide: "35 dispatchers · 1 load board account · 3 accounts at other companies" takes 7 lines, so each row is about 100px tall. |
| Dispatch › Dispatchers | 10 columns. MC names wrap to 3 lines ("QA Haulers Qatb7"), and *Helped by* stacks 3 names with roles, so rows are 80–90px tall. |
| Dispatch › Drivers | *Type* wraps to 3 lines ("Company driver · CDL Class A") while the other columns have room to spare. |
| Safety › Expiring documents | Driver names and the Safety Manager wrap to 2 lines. |
| My team (team lead, demo) | The dispatchers table sits in the 2/3 column and needs 761px in 637px, so it scrolls sideways and cuts off *Request promotion*. Emails are truncated. |

**Suggested fix:**
- Mark short values `nowrap`: MC, dates, type and counts.
- Add a `2xl` (1536px) option to `hideBelow`, and hide the lower-priority columns below it. For example: Invitations' *Created*, Dispatchers' *Helped by* and *Drivers*, and Lists' *DOT number*.
- On Lists, shorten *Used by* to "35 dispatchers +2" with the full text in a tooltip.
- On My team, let the table use the full width at 1366 (the requests column goes under it below `2xl`).

---

## P2: inconsistent from page to page

### 6. Header buttons drop under the description on some pages (`components/workspace-ui.tsx:8`, PageHeader)
- **Where (1366):** Claims, Safety › Drivers and Insurance › From Telegram. These have two buttons and a long description, so the buttons sit on their own line below the text, on the left. One-button pages (Units, Policies, Teams) keep the button on the right.
- **Cause:** `flex flex-wrap items-end justify-between` with a text block that is `min-w-0` but not `flex-1`. The description is `max-w-2xl` (672px), plus about 340px of buttons, which is more than 1,021px, so the row wraps. `items-end` also lines the buttons up with the description's last line instead of the title.
- **Suggested fix:** `<div className="min-w-0 flex-1 basis-80">` for the text, and align the buttons to the top or centre as in DashboardScreen. **Needs a quick design check.**

### 7. Some workspace headings use the display font (Anton) (`app/globals.css:221` styles every `h1` with Anton)
- **Where:**
  - IT › Help request (1366, admin and IT): "H-0005" is in Anton at 20px *semibold*, which renders as a heavy faux-bold, and it sits 28px lower than other pages' titles.
  - The page also uses a "← IT tasks" back link and its own header, where every other detail page uses PageHeader and breadcrumbs. Its breadcrumb says "Details" instead of the number.
- **Same pattern in:**
  - `app/(workspace)/view/no-access/page.tsx:17`
  - `features/drivers/history-section.tsx:162` (the dispatcher History page; check whether Anton is intended there)
  - The applicant pages use Anton on purpose.
- **Suggested fix:** use `PageHeader` in `features/it/help-ticket.tsx:70-77`, with title = number, badge = the status badges and meta = the "From … · …" line. Add `font-sans` to the other workspace `h1`s.

### 8. "No value" is shown in six different ways
- **Examples:**
  - *Not recorded* (italic, claim Details)
  - *Not set* (italic, Lists and the Safety lead)
  - *Not provided*, *Not known yet* and *None yet* (Safety driver)
  - a muted "–" (claim Who pays, Units)
  - a **bold** "–" beside the muted ones (claim › Who pays › Insurer's reserve), with an inline "Record" link floating at the far right
- **Design:** section 58's DispatchersNothingRecordedScreen settled on "one quiet dash".
- **Suggested fix:** a small shared `<NotSet />` that renders a muted "–" with an sr-only reason. Use it in DescriptionList-style rows, and keep words only where the reason matters ("Assigned after approval").

### 9. Heading sizes don't follow one scale
- **Settings:**
  - The group heading "Security" is 16px.
  - The next heading, "Two-step verification", is **18px**, larger than its group.
  - Card titles are 15px.
- **Dashboard:** "IT setup" is 18px, "Dispatch" is 16px, and the cards are 15px.
- **Suggested fix:** page title 22px, section heading 16px semibold, card title 15px. Change the Settings page (`app/(workspace)/settings`, `features/settings`) and `features/dashboard/work-queues.tsx:151` (`text-lg`) to match.

### 10. Phone card rows: action buttons squeeze the title, and labels show in the code font (`components/ui/table.tsx:22-24`)
- **Code font:** on phones, columns marked `mono` show their *label* in the monospace font, for example "MC number" and "DOT number" on Lists › MCs. The `before:` label inherits `font-mono` from the cell.
  - Fix: add `max-sm:before:font-sans max-sm:before:text-[13px]` to `stack`.
- **Squeezed titles:** when a row has 2–3 actions, they share the title row and squeeze the name.
  - Lists: Edit, Accounts only and Archive beside "Ozon".
  - Settings › Staff: Unlink Google and Reset, so the email is cut to "itmanager@…".
  - Fix: on phones, put a row with more than one action on its own last line, or behind a "…" menu.

---

## P3: small polish

11. **System health › Messages not delivered, empty state** (all widths): "Nothing undelivered." touches the card's left edge and bottom, with no padding. Cause: `features/health/system-health.tsx:52`, a bare `<p className="mt-3 …">` inside the Card. Fix: wrap it in `CardBody`, or use `px-4 pb-4 sm:px-5`.
12. **Onboarding › Documents** (1366): the eyebrow "Dispatcher onboarding" above the title puts this page's title 16px lower than every other list page. Drop the eyebrow; the breadcrumb already says where you are.
13. **Accounts register:** the search box is a labelled field *outside* the card. Every other list page has search inside the card's filter bar. Move it into the FilterBar.
14. **Dashboard, "Ready for your review" beside "Updates"** (1366): the two cards end at different heights. Fix: let both cards stretch (drop `items-start` on the grid). The approved DashboardScreen has the same uneven cards; the build follows best practice anyway.
15. **Staging banner** (390): the text wraps to two lines and takes about 40px. Use a shorter phone text, for example "Staging: test data only".
16. **IT tasks › Help request rows** (1366): "Help request" and "Urgent" stack as two badges in the *Task* column, making the row taller than the others. Put them on one line (`flex-wrap gap-1`), or show *Urgent* only as the red due date.

---

## Fix plan, if approved

Each item is small and can be its own slice. The user decided (Dec 14) that the live app follows UI best practice even where an approved screen has the same flaw. So polish fixes (alignment, spacing, wrapping, overflow, consistency) go straight to the build, and the report names any approved screen that shares the flaw. Only real layout changes get a design check first: the admin home (2) and how tabs and header buttons behave on desktop (1, 6).

| Slice | Files | Design check |
| --- | --- | --- |
| A. Sidebar overflow (3), badge nowrap (4), phone label font (10a), System health padding (11), card heights (14) | sidebar.tsx, status-badge.tsx, table.tsx, system-health.tsx, work-queues.tsx | No |
| B. Phone Show select everywhere (1, phones) | filter-bar.tsx and its callers | No (approved in sections 58 and 59) |
| C. Desktop tabs that fit (1, desktop) and PageHeader actions (6) | tabs.tsx, workspace-ui.tsx | Yes |
| D. Admin and IT home as designed (2) | dashboard/page.tsx, needs-you.tsx | No (AdminItHomeScreen approved); confirm the cap |
| E. Table columns at 1366 (5) | table.tsx (`2xl`), invitations, dispatchers, lists, dispatch drivers, expiring, team | Light: which columns hide |
| F. Headings and empty values (7, 8, 9, 12, 13) | help-ticket.tsx, a new NotSet, settings, documents, accounts register | Light |

## Slice A: built (Dec 14)

Items 3, 4, 10a, 11 and 14, on `claude/admiring-hypatia-2129a9`:
- **Sidebar (3):** each section's list is `grid-cols-[minmax(0,1fr)]`, so nothing pushes the menu sideways.
  - That alone left "Expiring documents" and "Company documents" cut off beside their counts, because Windows' 15px scrollbar took the room.
  - So the menu also gets a thin scrollbar, with a reserved gutter that stands in for its right padding (full width only; the rail is unchanged), and the sidebar is **256px instead of 248px**. Every label now fits beside a one-digit count. A longer count falls back to an ellipsis, with the full label on hover.
  - The approved shell screens still show 248px.
- **Badges (4):** `whitespace-nowrap`, so "To acknowledge" and "Waiting for IT" stay on one line.
- **Phone card rows (10a):** labels use the normal font, even in `mono` columns.
- **System health (11):** "Nothing undelivered." has the card's padding.
- **Dashboard (14):** "Ready for your review" and "Updates" stretch to the same height. DashboardScreen has the same uneven cards; the build follows best practice.

**Staging test list**
1. At 1366 and 1920 on Windows: the sidebar shows no sideways scrollbar, and "Expiring documents", "Company documents" and "From Telegram" show in full beside their counts. Below 1280, and when collapsed, the icon rail looks as before.
2. Open a dispatcher who started before the workspace (Paperwork card): "To acknowledge" and "To sign" are one-line badges. IT tasks: "Waiting for IT" is one line.
3. On a phone, Lists › MCs: "MC number" and "DOT number" are in the same font as "Used by".
4. System health with nothing undelivered: the sentence sits inside the card with even padding.
5. Dashboard as the administrator or a dispatch manager at 1366: the review and Updates cards end on one line.

**Staging test, Dec 15:** all five tests passed at 1366, 1920 and 390; the icon rail is unchanged.
The test also found a missed gap: System health's **Set up** card had its rows flush against the card's left edge (1px in, against the title's 21px). Its list now has the card's side and bottom padding, and long values (a migration name) wrap instead of running past the card. To check: System health › Set up, rows line up with the title at 1366 and 390.

## Slice B: built (Dec 15)

- **Phone Show select wherever tabs wouldn't fit (1, phones):** FilterBar switches to its Show select below 640px by itself when the tabs' estimated width passes the 320px a 390px phone leaves (about 7px a character, 24px of padding a tab and 26px a count). `phoneSelect` true or false still decides it for a page.
  - Checked in the demo at 390: IT tasks, Invitations, Applications, Promotions and Dispatch › Drivers now get the select, and Dispatchers and Safety › Drivers keep theirs.
  - Teams, Staff accounts, Lists and Expiring documents keep their tabs, because they fit.
  - No page scrolls sideways. Desktop is unchanged (the desktop tabs are slice C).
- **Lists side menu (1, phones):** it wraps onto a second line instead of scrolling with "Load board accounts" cut off.

**Staging test list** (390 wide)
1. IT tasks, Invitations, Applications, Promotions and Dispatch › Drivers: a "Show" select with every status and its count replaces the tabs, and picking one opens that list.
2. Teams and Staff accounts: the tabs show in full, with no select.
3. Lists: MCs, Job titles and Load board accounts all show in full, wrapping onto two lines.
4. At 1366 the same pages show tabs, not the select.

**Staging test, Dec 15:** slice B passed all four tests; picking "Removal" in IT tasks' Show select opened that list.
The test also found a missed bug: at 1366 the **Invitations page scrolled 71px sideways**. It was 8px before slice A, and the 8px wider sidebar made it worse.
- **Cause:** the Table's screen-reader-only "Action" header (absolutely positioned) had no positioned ancestor inside the table's scroll box, so it escaped the clipping and widened the page.
- **Fix:** the scroll box is `relative` (`components/ui/table.tsx`); every wide table is covered.
- **To check:** Invitations at 1366 has no page scrollbar at the bottom, and only the table scrolls sideways.

## Slice D: built (Dec 15)

The admin and IT home (item 2) is built as AdminItHomeScreen and AdminItHomePhoneScreen (section 67):
- **Layout:** "Welcome back" with the design's subtitle, then four tiles, each opening its list in IT tasks: Overdue, Due today, Blocked, and Alerts not delivered. An IT specialist, who can't see message failures, gets Scheduled removals instead.
- **Needs you** sits beside the department cards. It shows the 8 most urgent rows, and the rest open in place behind "Show N more". The duplicate screen-reader heading is gone.
- **Department cards** use the GM home's existing card style, each only for a role with that menu:
  - Onboarding: waiting for review; approved, sent to IT setup.
  - Dispatch: leaving and on leave, with their dates, and seat asks from team leads.
  - IT tasks: open, scheduled removals and finished this month.
- **Phones:** title, tiles, Needs you, then the cards.
- **What goes:** the administrator's old sections under it (the review list, Updates, Dispatch tiles, Leaving soon and IT setup), as the design says. Updates stay in the bell.
- **What stays:** the dispatch manager's home and the GM's home.

**Differences from the screen, and why:**
- The greeting is "Welcome back", not "Good morning": the server doesn't know the reader's time of day.
- The third card is "IT tasks", not "IT this week": it counts the month's finished tasks.
- The cards' links use the GM home's "Open applications →" style instead of an "Open" button, so the workspace has one card style.

**Staging test list**
1. As the administrator at 1366: title and four tiles first, then Needs you (8 rows and "Show N more") beside Onboarding, Dispatch and IT tasks. "Show N more" opens the rest, and "Show fewer" closes them.
2. Each tile and count opens its list, for example Overdue opens IT tasks › Overdue.
3. As the IT specialist: the fourth tile is Scheduled removals, and only the IT tasks card shows.
4. On a phone: title, tiles two by two, Needs you, then the cards; no sideways scroll.
5. As the dispatch manager and the GM: their homes are unchanged.

## Slice E: built (Dec 15)

Tables at 1366 (item 5). The Table has a `2xl` option (1536px) for `hideBelow`. These columns leave the table below 1536px wide; they still show on wider screens and in the phone cards:

| Page | Hidden below 1536 | Checked in the demo at 1366 |
| --- | --- | --- |
| Onboarding › Invitations | Application reference, Created | Fits its card (was 1,086px in 1,013px); Employment has room |
| Dispatch › Dispatchers | Helped by, Load boards | Fits; the tallest row is someone with three status badges |
| Lists › MCs | DOT number | Fits; "Used by" gets room (it wrapped to 7 lines) |
| Dispatch › Drivers | Truck, Cleared | Fits; the tallest row went from 138px to 82px |
| Safety › Expiring documents | Driver reminded | Every table fits |
| My team (team lead) | n/a: "Your requests" goes under the table below 1536 instead of beside it | Fits |

Keeping Dispatch › Drivers' Type on one line was tried and dropped: it widened the table to 1,120px.

**Staging test list**
1. At 1366, these pages have no sideways scrolling inside their tables: Invitations, Dispatchers, Lists › MCs, Dispatch › Drivers (All), Expiring documents.
2. At 1920, the hidden columns are back: Invitations shows Application reference and Created, and Dispatchers shows Helped by.
3. On a phone, an invitation's card still shows Application reference and Created.
4. As the team lead at 1366: My team's table fits, with Your requests below it; at 1920 Your requests sits beside it.

**Staging test, Dec 15:** slice E passed tests 1 to 3 at 1366, 1920 and 390. My team (test 4) was checked in the demo only.
On staging's real data, Lists › MCs still wrapped "Used by" to 4 lines beside three action buttons (271px).
- **Change:** each row keeps Edit as its button, and Accounts only (or Make active) and Archive (or Restore) move into a "…" menu named "More actions for {MC}", the workspace's one-button-and-a-menu pattern. While one saves, the Edit button says "Saving…".
- **Demo:** the Actions column went from 271px to 149px, Archive from the menu worked, and on a phone the MC name has full room beside Edit and "…".
- **To check:** Lists › MCs at 1366 with staging's data: "Used by" takes 1 or 2 lines, and the "…" menu's Accounts only and Archive work.

## Slice F: built (Dec 16)

- **Help request header (7):** it uses the shared PageHeader: the number at 22px in the normal font (it was the logo font, faux-bold), its badges beside it, the "From …" line under it. The breadcrumb names the ticket ("IT tasks › H-0012") and the extra back link is gone.
- **View only, no access (7):** its heading uses the normal font. The driver's own application pages keep the logo font on purpose, like the applicant pages.
- **Documents (12):** the "Dispatcher onboarding" eyebrow is gone, so the title sits where every list page's does.
- **Settings headings (9):**
  - Two-step verification is a 14px subheading (h3) under the 16px Security group (it was 18px, with a 40px gap), and its Staff card title is an h3.
  - Settings › Google's "Main company" heading is 16px (it was 18px).
- **Accounts register (13):** the search box is the same as every list's (magnifier, hint inside, no label above), 320px beside Export CSV and full width on a phone. It stays above the tabs because it filters every tab.
- **IT tasks (16):** a help request has one badge, "Urgent help request" in red or "Help request" in blue, instead of two that stacked.
- **Claim › Who pays (8, in part):** an unrecorded insurer's reserve shows the same quiet dash as the other empty values (it was bold).

**Not done:**
- The rest of item 8 (one shared way to show "no value" across every page) is a larger change across many pages; it's left for its own slice.
- The live demo has no Onboarding › Documents records, so that page fails there (500) whatever this slice does. That's a gap in the demo, found while checking.

**Staging test list**
1. Open a help request: number in the normal font with its badges beside it, "From …" under it, and a breadcrumb reading "IT tasks › H-…".
2. IT tasks › Help: each help request shows one badge, red "Urgent help request" or blue "Help request".
3. Onboarding › Documents: the title is level with other list pages' titles, with no "Dispatcher onboarding" above it.
4. Settings: under Security, "Two-step verification" is smaller than "Security"; Settings › Google's "Main company" heading is the same size as other section headings.
5. Accounts register: the search box has the magnifier and "Search email, number or name" inside it, and typing filters every tab.
6. A claim with no insurer's reserve: the dash beside "Insurer's reserve" is quiet, like the dashes below it.

## Slice C: designed (Dec 16), waiting for approval

Drawn as Design System section 77, "Tabs that fit and header buttons", with 8 screens in `harness/index.html`. Nothing is built yet.
- **Tabs that fit:** status tabs show in order while they fit on one line, and the rest go into a **More** menu with their counts. The tab you're on always shows. The search moves to the line below when it doesn't fit beside the tabs. Phones keep the Show select.
- **Header buttons:** the buttons sit at the top right, level with the title, and the description wraps beside them (at least 320px of text). The Design System's PageHeader already did this; the built component differs.
- **Not included:** fewer IT tasks tabs (one "Type" filter instead of Setup, Sign-ins, Leave, Accounts and Seats).

## Slice C: built (Dec 16)

- **Tabs that fit:** TabLinks (segmented) measures each tab out of sight and shows them in order while they fit, then a More menu (Radix dropdown, real links, counts on the right). The tab you're on takes the last place on the row. It measures again when the window changes size.
- **Search below when crowded:** FilterBar keeps tabs and search on one line at 1536px and wider only when every tab still fits beside the search.
- **Header buttons:** PageHeader's text block is `flex-1 basis-80` and the row is `items-start`, so the buttons stay top right, level with the title.
- **Claims:** its own phone Show select is replaced by FilterBar's `phoneSelect`, which looks and works the same. It had to go because its wrapper hid the tab row on phones, and that would have left More showing.
- **Checked in the demo:**
  - **1366:** IT tasks shows 8 tabs and More (5). Picking Finished from More with the keyboard opens it, and it shows last and selected. Claims and Safety › Drivers have their buttons top right and More.
  - **1920:** in the demo every IT tasks tab fits, with the search below. Teams keeps its search on the tab line.
  - **390:** Claims shows the Show select and no More. Teams keeps its tabs.
  - No page scrolls sideways.

**Staging test list**
1. IT tasks at 1366: the tabs end with More. Open it: each hidden tab is listed with its count. Pick Finished: the list opens and Finished shows selected at the end of the row.
2. Narrow and widen the window: tabs move in and out of More, and none is ever cut in half.
3. Claims, Safety › Drivers and Insurance › From Telegram at 1366: both header buttons sit at the top right beside the title.
4. Claims on a phone: the Show select works as before, with no More button.
5. Teams, Invitations, Staff accounts: unchanged, with no More.

**Staging test results** (Dec 16, dev at 4490df2, signed in as the staging IT specialist test account)
1. **Pass.** IT tasks at 1366 shows 8 tabs and More. Its 5 hidden tabs (Load board seats, Removal, Scheduled, Finished, All) are listed with their counts. Choosing Finished with Enter opened the Finished list (46), and Finished shows selected at the end of the row.
2. **Pass.** 1024 shows 7 tabs and More with 6; 1366 shows 8 and More with 5; 1920 shows 11 and More with 2. No tab is cut and nothing scrolls sideways. The search sits below the tabs at every width.
3. **Partly tested.** IT tasks' header buttons sit at the top right, level with the title. Claims, Safety › Drivers and From Telegram aren't open to this account; they passed in the demo.
4. **Pass.** On a phone (390), IT tasks shows its Show select ("Finished (46)") with no tabs and no More, and nothing scrolls sideways. Claims on a phone passed in the demo.
5. **Not tested on staging:** none of this account's pages has tabs that all fit. Teams passed in the demo.
