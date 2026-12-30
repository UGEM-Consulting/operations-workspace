## Section 100: Creating something opens in a window

**Status:** drawn and reviewed Dec 30, 2026, waiting for the user's approval.

**Why:** the user's rule, repeated Dec 30, 2026: creating something opens in a window over the page you are on, never on a page of its own. New load recovery and Report a stopped load follow it since that day. Asked about the four forms that are still pages, the user said "Yes, all four".

Screens: Design System section 100 (FormWindow*Screen, source docs/form-windows/pages111.cjs).

### What opens in the window
| Form | Who, as today | Opened from | Behind the window |
|---|---|---|---|
| New claim | Claims manager, administrators | Claims › New claim, or Start a claim on a Telegram report | Claims, or From Telegram |
| New announcement | Dispatch managers, administrators; a team lead for their own teams | Announcements › New announcement (Dispatch's and the team lead's), or Send announcement on a team's page | that page |
| Edit amounts | Recovery manager, GM, administrators | a load recovery's Amounts card, menu, or a link to a missing amount | that load recovery |
| Add existing dispatchers (Upload a file) | Dispatch managers, administrators | Dispatchers › Upload a file | Dispatchers |

Roles, fields, checks, limits and messages stay as they are. View only accounts and everyone else see no button, and the API refuses them as today.

### Which window
Both look the same: the title, the form, and a footer that stays in sight with Cancel on the left and the one main button on the right.
- **New claim: the large window** IT tasks open in (section 95), with a new footer. It is the only one Co-driver works beside, and Co-driver reads the report from its address.
- **The other three: the Dialog** New load recovery opens in, in a new wide size (1152px, as the large window). It already has the footer, the question about unsaved text, the lock while saving and the return of the focus. Edit amounts' footer also says what the first driver gets.
- The form's own buttons at its end go, and so does each form's own question about leaving, so nothing asks twice.
- **On a phone** the window fills the screen. In both, Cancel and the main button share one row at the bottom, and small buttons are at least 40px high.
- **Co-driver on New claim:** its button sits above the footer. Its panel closes after it fills in the form, as today. Opened again, the window makes room for it from 1280px wide; on smaller screens it covers the window until it is closed, as on IT tasks.

### How it behaves
- **Address:** New claim keeps its address (/insurance/claims/new, with report and kind). A refresh, a new tab or a link opens it over From Telegram when it names a report, else over Claims; that page never gets the form's own query. The other three have no address of their own: a refresh closes them, and their old addresses go to the page behind: Announcements (a team lead's own), the load recovery, Dispatchers.
- **Closing:** X, Esc and Cancel do the same, and the page behind keeps its filters and place. New claim: Back closes it too, and opened from a link, closing goes to the page behind it, never to another site. The other three: Back leaves the page behind, as with every dialog.
- **Typed text:** leaving with something typed or chosen asks once, inside the window, with Keep editing and Discard changes. The browser's own question comes only on a refresh or closing the tab. Add existing dispatchers asks once a file has been checked, and no longer asks after the people are added. While it saves, the window stays open.
- **Focus:** opening puts it on the title. A link to a missing amount opens Edit amounts on that field. A new step of Add existing dispatchers starts at the top with the focus on its heading or result. Closing returns it to the button that opened the window, found by its whole address on New claim (so the right report's Start a claim); a menu item returns it to the menu's button; when the button is gone, to the page's title.
- **After saving:** New claim opens the new claim, in place of the form's address, so Back never brings back an empty form. New announcement opens the sent announcement. Edit amounts closes and the load's page shows the new amounts. Add existing dispatchers shows its last step, with the rows left out and why; closing it refreshes the list.
- **Upload a different file** sits beside the file's name, not in Cancel's place, and asks first once a choice was made.
- **A dialog inside** (Estimate miles, "Add 48 people?") opens over the window, and the window is as it was after it.
- **Links out:** a claim named in "This may already be a claim" opens in a new tab, so the form stays.

### Refused, and why
- Every refusal scrolls into view and takes the focus, as on a load recovery; a mistake in one field goes to that field. What was typed is kept.
- **Someone changed the amounts meanwhile:** the footer offers Reload in place of Save draft, and says that reloading clears what was typed.
- **The report was already handled, or isn't there any more:** the window says so, as the page does now. Handled has only Close.
- **Telegram isn't set up, or no team has a group:** the window says so, with only Close.
- **The amounts can't be changed any more** (approved meanwhile): the window closes and the load's page shows why, as today.
- **It can't load:** the window says why with Try again; the page behind stays.

### Kept, and never kept
Nothing new is stored, logged or sent. Typed text is not kept after closing or a refresh.

### Messages and alerts
None.

### Migration and rollback
None. The web only. New announcement reads its teams when it opens, so the web's allowlist gains one read it doesn't have today (GET announcements/options); the API already answers it, with its own role check.

### During the deploy
Nothing to order: no API change. A page already open keeps its old form, which still saves.

### Live demo
No new records.

### Not included
- Record pages (a claim, a load recovery, a driver) stay pages; only making or editing in a form of its own moves.
- **Three more upload forms are pages too:** Add claims from a spreadsheet, Add existing drivers and Add units from a file. **They stay pages (default, confirm):** they are for loading old records once, and moving them is 1–2 days more.

### Slices
1. The wide Dialog, with Edit amounts (1–2 days).
2. New announcement, for Dispatch and team leads (1 day).
3. New claim in the large window, with its footer, Co-driver beside it and opening from a link (2 days).
4. Add existing dispatchers (1–2 days).

### Decisions
1. Refreshing the browser closes New announcement, Edit amounts and Add existing dispatchers; the browser asks first when something was typed. New claim opens again. **Default: yes.**
2. The three other upload forms stay pages. **Default: yes.**
