## Section 95: IT tasks in a window, and SMS and call recording when a number is closed

**Status:** drawn Dec 24, 2026, waiting for the user's approval. Nothing is built.

**Why:** the user (Dec 24): "I want to make the IT task ticket to open on modal. Add SMS, call recording removal should be added for IT remove step."

Screens: Design System section 95 (TaskWindow*Screen and NumberOff*Screen, source docs/it-task-window/pages106.cjs).

**Two readings to confirm:**
- "IT task ticket" means every kind of IT task, not only help requests **(default, confirm)**.
- "Removal" of SMS and call recording means IT turns them off by hand in RingCentral and ticks them here **(default, confirm)**. RingCentral stays read only in the workspace (section 91 was archived), so there is no button that turns them off.

## Part A: SMS and call recording

### What exists and what is missing
| Where a number is closed | Today | New |
|---|---|---|
| Removal, their main number | Update asks for four ticks (user, SMS, inbound and outbound call recording) and Completed needs all four. The checklist itself doesn't show them | the four also show on the step |
| Removal, a number at another company | one sentence, "Do the same for their user at …". Nothing is ticked, but completing the step counts that number as turned off | its own row and its own four ticks |
| "Close … account" request, Close the number | one sentence. Nothing is ticked | the same four ticks |
| "New accounts" request (a move), Close the number for the old one | the same | the same four ticks |

### States
- **The four parts:** user disabled, SMS off, inbound call recording off, outbound call recording off. Something that was never on counts as off, as today.
- Each part shows on the step as still to do ("Turn off SMS") or done ("SMS off"), in words as well as an icon.
- They are ticked in **Update**, as in the removal today. Some can be saved now and the rest later.
- **Close the number** can be Completed only with all four.
- **Numbers at other companies** sit in the removal's RingCentral step, one row each, as section 88's emails do in Google Workspace. **Record what I turned off** opens the four ticks. The row then says who recorded it and when. **Change** works until the step is Completed.
- **The RingCentral step** can be Completed only when their main number and every other number are recorded. It never completes by itself.
- **A number handed over to someone staying** has no ticks: "Keep open". This is today's rule for the main number, asked for each number.
- **When the removal finishes,** a number counts as off only if it was recorded. An account at another company with only a number becomes Closed on their page; today it stays Active.
- **Already Completed** steps and finished requests stay as they are. The parts then say "Not recorded one by one".

### Refused, and why
- Completed without all four: "Tick each one turned off first: the user, SMS, and inbound and outbound call recording." (today's words)
- Completed with another company's number open: Completed isn't offered, and Update says which companies are left.
- Before their last day: "They're still working: record what you did from their last day." (today's words)
- A number that changed since the page loaded, a stale version, or a finished or cancelled task: 409, and the page offers Reload.

### Kept, and never kept
- The four parts, who recorded them and when. The history names the company and the parts, never the number.
- Nothing is sent to RingCentral, Google, Telegram or Claude.

## Part B: a task opens in a window

### What opens
| From the IT tasks list or board | Opens |
|---|---|
| Account requests, load board seat requests | window (slice 3) |
| Setups, removals, leave | window (slice 4) |
| Help requests, also one just added | window (slice 5) |
| Team lead sign-ins | as today: their button already opens a dialog in the list |

Until its slice is built, a kind opens as a page, as today. Links from anywhere else (Needs you, Accounts register, Compared with Google or RingCentral, Telegram) open the page **(default, confirm)**.

### How it behaves
- **Same content:** the window shows the task's own page: the same steps, buttons, refusals and View only note. There is one copy to maintain.
- **Address:** the address becomes the task's own, as today. Copying it, opening it in a new tab (Ctrl or middle click) or following a Telegram link shows the full page.
- **Refresh** shows the same task as a full page **(default, confirm)**. **Open as a page** in the window does the same.
- **Close:** the X, Esc and browser Back return to the list or board with the same filter, page and scroll. A click outside doesn't close it, like every dialog here.
- **A link inside to another IT task** changes the window to that task. Back returns to the first one; the X returns to the list.
- **Never a window on a window:** Update, Archive in Google and the other dialogs look as they do today, and take the task window's place while open. Closing or saving brings the task back at the same spot. Only the photo and PDF viewers open over it, as they fill the screen.
- **Unsaved changes:** a typed answer or note on a help request asks "Discard unsaved changes?" before the window closes, also on Back. Today the page loses it without asking; the full page gets the same question. Dialogs ask as today. Steps already saved never ask. While something saves, the window stays open.
- **The list behind** updates after each save and when the window closes, so a finished task leaves its tab and a card changes column.
- **Focus** starts on the task's title and stays inside the window. On closing it returns to the task's row or card. If that is gone, it goes to the list's heading.
- **Messages** ("Checklist task updated"), the "Your session ended" alert and **Co-driver** work inside the window. Co-driver still knows which task is open.
- **Phone:** the window fills the screen, with the X at the top right and buttons at least 44px high.
- **Loading, not found, can't load:** the window opens at once and says which, with Close, and Try again when it couldn't load.

## Both parts

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator, IT specialist | every IT task | open, tick, complete |
| Emergency administrator | the same | the same, without the Google buttons, as today |
| GM | every IT task | read only, with the View only note |
| Everyone else, View only included | nothing | nothing (403, as today) |

### Messages and alerts
None new. Telegram links don't change.

### Migration and rollback
Slice 1 adds one column, `it_account_requests."ringCentralOff"` (a list, empty by default). It is additive. The rollback refuses while any request has a part recorded. Slice 2 keeps its record in the removal's history, as section 88 does, with no migration. Slices 3 to 5 have none.

### During the deploy
- API first. An older API doesn't send the parts, so the page shows no ticks and works as today.
- An older page completing Close the number, or a RingCentral step with other numbers, gets: "Reload the page, then tick each one turned off." It can't finish without them, and nothing is lost.

### Live demo
A close request with two parts ticked, a removal with a number at another company, one handed over, and a finished request.

### Not included
- Turning anything off from the workspace, or checking SMS and recording in RingCentral: its API doesn't say enough (section 89).
- Record as closed on the Accounts register, and Close on a person's page: they record that an account is already closed, so they don't ask for the four parts **(default, confirm)**.
- Leave: the user and number stay on, so nothing is turned off.
- Next and Previous task in the window, and windows for other departments.

### Slices
1. **Close the number** gets the four ticks, and the removal's step shows its own (1 day).
2. **Numbers at other companies** in a removal (1–2 days).
3. **The window**, with account and seat requests (2 days).
4. **Setups, removals and leave** in the window, with Co-driver (2 days).
5. **Help requests** in the window, with the unsaved question (1–2 days).

Part A goes first because it is small and corrects a wrong record **(default, confirm)**.
