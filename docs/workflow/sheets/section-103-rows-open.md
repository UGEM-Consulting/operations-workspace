## Section 103: Rows open their record

**Status:** approved by the user Dec 31, 2026, with the three defaults; design review done (docs/reviews/section-103-rows-open-design.md). All three slices are built and go to dev together (the user, Dec 31, 2026).

**Why:** the user (Dec 31): "I think it would better to make table rows clickable", and then "can we make it reusable?" Today only Teams opens from the whole row. Every other row lights up under the mouse but opens only from its name, which doesn't look like a link. Many approved screens already draw the whole row as clickable (Applications, Dispatchers, Load recovery, Load board accounts); the build left it out.

Screens: Design System section 103 (RowsOpen*Screen, source docs/clickable-rows/pages114.cjs).

### The rule
**If a row's name is a link, pressing anywhere on the row opens the same place.** Three lists need a word more:
- **Driver charges:** the row opens its claim, its only link.
- **Applications:** the name becomes the link that Review is today, for submitted applications only.
- **Drivers › Getting ready:** the name's link now goes to Ready for the road, as the Open button does today, so the name and the row stay the same.

A row never opens where rows have a tick box, or where there is nothing to open.

### Which lists
| The row opens | What |
|---|---|
| Dispatch: Dispatchers (every tab but Paperwork), Supports and updaters on a dispatcher's page, Promotions | the person |
| Dispatch: Teams; Announcements | the team; the announcement |
| Onboarding: Applications | the application |
| IT tasks, shown as a list | the task, in its window |
| Load board accounts (Lists, and Accounts register › Load boards); who uses an account | the account; the person |
| Settings: Google and RingCentral connections | the connection |
| Safety: Drivers (every tab), Units (Trucks, Trailers and Owners tabs), an owner's trucks | the driver, unit or owner |
| Safety: Expiring documents (every table except year-end permits), Safety home's lists | the driver or unit named **(default, confirm)** |
| Insurance: Claims, Driver charges, a driver's claims; Reports › Insurance: Loss run | the claim |
| Insurance: Company documents | the MC's documents |
| Load recovery | the recovery |
| View only: Dispatchers, Teams, a team's people, Safety drivers, Expiring documents (drivers) | the view-only page |

| The row doesn't open | Why |
|---|---|
| Staff accounts, Accounts register › People, IT guides | the name isn't a link; their one button opens a window **(default, confirm)** |
| Dispatch: Dispatchers › Paperwork | its rows mix ticking, Review and links to send |
| Safety: Expiring documents › year-end permits | rows are for ticking |
| Accounts register › Needs attention, Company emails and RingCentral numbers; Compared with Google and RingCentral | buttons record changes, and a row can name several people |
| Invitations | no page of its own; its reference opens the application |
| Policies, MCs and job titles, Telegram groups, alert routes, Security, Locks, Trusted devices, Keeping records, System health | no page, only actions or settings |
| Dispatch: Drivers, My team | no page for these people here; the buttons assign or ask |
| Needs you, the morning plan | the button says what to do |
| Possible matches on an application | a press would leave the review |
| Claims Claude missed | the row is a message, not the claim; its Open button stays |
| View only: Units | no links |
| Tables of documents, dates, history, imports and reports | nothing to open, or a button opens the file |

In a row that doesn't open, links and buttons work as today. It no longer lights up under the mouse.

### What each press does
- **The name stays a real link.** Tab, Enter, screen readers, right-click and "open in new tab" work on it as today. The row adds no second stop for Tab and no second announcement.
- **Ctrl (Cmd on a Mac) or the middle button anywhere on the row** opens a new tab. The browser's own right-click menu for links is on the name only.
- **Buttons, menus, copy buttons, phone, email and other links** do only their own job. No button is put inside a link.
- **Beside a button:** a press that misses a button does nothing. This covers any cell or group that holds buttons or contact controls: the buttons' column, the space around Copy, and on a phone the whole Call, Email and Telegram strip with its gaps and dashed "No Telegram" boxes. A button that is off or saving is the same.
- **A Status badge is part of the row**: a press on it opens the record.
- **A window, menu or form opened from a row** is not part of the row: a press inside it never opens the record.
- **Selecting text** by dragging never opens the record, and neither does the press that clears the selection. A double-click opens it once.
- **IT tasks** open in their window as from the name. However the window is closed, the focus returns to the name, with the row highlighted and the ring shown, or to the page title if the task has left the list. Unsaved-changes questions are asked as today.
- **Nothing new is allowed:** a row opens only what the person can already open today from its name or button.

### How it looks
- **Highlight, underlined name and hand** when the mouse is on a row that opens. The row is highlighted too whenever its name has the focus, with the focus ring on the name.
- **Rows that don't open lose the highlight** they have today, so the highlight always means "press here".
- **An arrow at the end of the row on a computer** only where a button is removed: Applications, Getting ready, Missing details and the Google and RingCentral connections (after their More menu). Teams keeps its arrow. The arrow is part of the row, not a button.
- **Phone:** an arrow at the right of the name's line on every row that opens; the whole row is the target, at least 56px high. In these rows, buttons stand on their own line at the end, at least 40px high. On Claims and Load recovery the Status moves from the top right to its own line under the text: beside the arrow, "Filed with insurer" would squeeze the claim's name. Rows that don't open keep today's layout.
- **Titles, descriptions, tabs and columns stay as they are**, except the Next step column on Missing details, "Not submitted" in place of "Not yet" in the Submitted column on Applications, and the arrows.

### Buttons we remove
A button that only opens what its row opens is removed.

| Button | Instead |
|---|---|
| Review on Applications | the row |
| Open on Getting ready | the row, at Ready for the road |
| Check scans, Send catch-up link, Record review and Open on Missing details, which all only open the driver | the row, and a plain Next step column with the same words |
| Open unit on Expiring documents | the row; the button that changes the date stays |
| Open on a Google or RingCentral connection, also in its More menu | the row; Test connection, Replace key and Replace credentials stay |

**Next step** has no "Open": it says "Finish the paper file" while paper items are left, otherwise "Check the catch-up link" (it was sent and nothing came back yet, or it ran out). The words change in the one function that has them today (existingMissing).

Buttons that do something (Approve, Edit, Archive, Renew) stay.

### Reusable: built once
- It goes into the shared table every list already uses. A list marks the link its row opens, in one line; highlight, hand, phone arrow, new tab and text selection come with it. A new list gets it the same way.
- A cell or group of buttons is marked the same way. The table's present "action" mark isn't used for this: Claims and Load recovery have it on Status.
- The same piece works for the few lists that aren't tables (Safety home, connections, Supports and updaters).
- The row passes the press on to the real link, so the IT window and unsaved questions need no second version.
- Teams' own version is removed.

### Refused, kept, messages, migration, deploy
Nothing. The web only: no API change, no migration, nothing stored or sent, no deploy order.

### Live demo
No new records.

### Not included
- New pages for records that have none.
- Ticking a row by pressing it.
- Cards (IT tasks' board, dashboards, team page).

### Slices
1. The shared piece, with Dispatch, Announcements, Applications and their view-only lists (2 days). First the middle button and the double-click are tried in Chrome, Edge, Firefox and Safari. Tests: a press on a button, a marked group, a window inside the row or selected text doesn't open it; a plain cell and a Status badge do.
2. IT tasks, load board accounts and connections (1 day). Test: after the window closes, with X or Esc, the focus and the ring are on the row's name.
3. Safety, Insurance and Load recovery (1–2 days), with the view-only Load recovery list if section 102's slice 2 is on dev by then. Load recovery and the Accounts register only after asking the sessions working on them.

### Decisions
1. A row about a driver's document, date or incident opens the driver. **Default: yes.**
2. Staff accounts, Accounts register › People and IT guides: not now; their button stays the way in. **Default: not now.** The other choice: the name itself opens the window and the button is removed. It can be added later without rework.
3. Remove the buttons in the table above, because the row does the same. **Default: yes.**
