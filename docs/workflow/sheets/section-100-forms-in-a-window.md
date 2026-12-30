## Section 100: Creating something opens in a window

**Status:** drawn Dec 30, 2026, waiting for the user's approval.

**Why:** the user's rule, repeated Dec 30, 2026: creating something opens in a window over the page you are on, never on a page of its own. New load recovery and Report a stopped load follow it since that day. Asked about the four forms that are still pages, the user said "Yes, all four".

Screens: Design System section 100 (FormWindow*Screen, source docs/form-windows/pages111.cjs).

### What opens in the window
| Form | Who, as today | Opened from | Behind the window |
|---|---|---|---|
| New claim | Claims manager, administrators | Claims › New claim, or Start a claim on a Telegram report | Claims, or From Telegram |
| New announcement | Dispatch managers, administrators; a team lead for their own teams | Announcements › New announcement, or Send announcement on a team's page | Announcements, or the team's page |
| Edit amounts | Recovery manager, GM, administrators | a load recovery's Amounts card or menu | that load recovery |
| Add existing dispatchers (Upload a file) | Dispatch managers, administrators | Dispatchers › Upload a file | Dispatchers |

Roles, fields, checks, limits and messages stay exactly as they are. View only accounts and everyone else see no button, and the address refuses them as today.

### Which window
- **The large window** IT tasks already open in (section 95), not the smaller dialog: these forms have something beside them (the preview, the result, Co-driver) or tables and steps, and Co-driver must work next to New claim. Short forms (Add one person, New load recovery) stay in the smaller dialog.
- **New: a footer that stays in sight** with Cancel on the left and the one main button on the right. The form's own buttons at its end go. On Edit amounts the footer also says what the first driver gets.
- The **Co-driver button** sits above the footer, so it never covers the main button. When its panel opens, the window makes room for it on screens from 1280px wide, so the form and its main button stay in reach. On smaller screens the panel covers the window until it is closed, as on IT tasks.
- **On a phone** the window fills the screen and the footer stays at the bottom.
- There is no Open as a page: there is no page any more.

### How it behaves
- **Address:** kept as it is (/insurance/claims/new?report=…, /dispatch/announcements/new?team=…, /load-recovery/…/amounts, /dispatch/dispatchers/add), so old links and Co-driver keep working. A refresh, a new tab or a link opens the page in the "behind" column with the window over it **(default, confirm)**.
- **Closing:** X, Esc, Cancel and Back do the same. The page behind keeps its filters and place, and the focus goes back to the button that opened it. Opened from a link, closing goes to the page behind.
- **Typed text:** closing with something typed asks once, in today's words for each form. While it saves, the window stays open.
- **After saving:** New claim opens the new claim, New announcement opens the sent announcement, and Edit amounts closes and the load's page shows the new amounts. Add existing dispatchers shows its last step in the window; closing it refreshes the list.
- **A dialog inside** (Estimate miles, "Add 48 people?") takes the window's place while it is open, and the window comes back as it was.

### Refused, and why
- Every refusal shows above the footer, and what was typed is kept, as today.
- **Someone changed the amounts meanwhile:** the footer offers Reload in place of Save draft, and says that reloading clears what was typed.
- **The report was already handled, or isn't there any more:** the window says so, as the page does now. Handled has only Close.
- **Telegram isn't set up, or no team has a group:** the window says so, with only Close.
- **The amounts can't be changed any more** (approved meanwhile): the address goes to the load recovery's page, as today.
- **It can't load:** the window says so with Try again; the page behind stays.

### Kept, and never kept
Nothing new is stored, logged or sent. Typed text is not kept after closing or a refresh.

### Messages and alerts
None.

### Migration and rollback
None. The web only.

### During the deploy
Nothing to order: no API change. A page already open keeps its old form, which still saves.

### Live demo
No new records.

### Not included
- Record pages (a claim, a load recovery, a driver) stay pages; only making or editing in a form of its own moves.
- **Three more upload forms are pages too:** Import claims, Add existing drivers and the units import. They work like Add existing dispatchers. **They move to the same window as a last slice (default, confirm).**

### Slices
1. The footer and the "behind" page for links, with New announcement (1–2 days).
2. New claim, with Co-driver beside it (1–2 days).
3. Edit amounts (1 day).
4. Add existing dispatchers (1–2 days).
5. The three other uploads, if confirmed (1–2 days).

### Decisions
1. A refresh or a link opens the window over its list, and what was typed is lost after the browser's own question. **Default: yes.**
2. The three other upload forms move too. **Default: yes, last.**
