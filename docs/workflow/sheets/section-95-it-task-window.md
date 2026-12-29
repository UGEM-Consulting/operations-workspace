## Section 95: IT tasks in a window, and SMS and call recording when a number is closed

**Status:** drawn and reviewed Dec 24, 2026 (docs/reviews/section-95-it-task-window-design.md). **Approved by the user the same day with every default below.** Slice 1 on dev Dec 24, 2026 (8eb3ef4c). Slice 2 on dev Dec 28, 2026 (5b39df60). Slice 3 (the window, account and seat requests) on dev the same day (adedd1bb). Slice 4 (setups, removals and leave) on dev the same day (567e69d5). Slice 5 (help requests) built the same day on claude/it-task-window-5.

**Why:** the user (Dec 24): "I want to make the IT task ticket to open on modal. Add SMS, call recording removal should be added for IT remove step."

Screens: Design System section 95 (TaskWindow*Screen and NumberOff*Screen, source docs/it-task-window/pages106.cjs).

**Two readings, confirmed with the approval:**
- "IT task ticket" means every kind of IT task, not only help requests **(default, confirm)**.
- "Removal" of SMS and call recording means IT turns them off by hand in RingCentral and ticks them here **(default, confirm)**. RingCentral stays read only in the workspace (section 91 was archived), so there is no button that turns them off.

## Part A: SMS and call recording

### What exists and what is missing
| Where a number is closed | Today | New |
|---|---|---|
| Removal, their main number | Update asks for four ticks (user, SMS, inbound and outbound call recording) and Completed needs all four. The checklist itself doesn't show them | the four also show on the step |
| Removal, a number at another company | one sentence, "Do the same for their user at …", or nothing when they have only a number there. Completing the step counts that number as turned off | its own row and its own four ticks |
| "Close … account" request, Close the number | one sentence. Nothing is ticked | the same four ticks |
| "New accounts" request (a move), Close the number for the old one | the same | the same four ticks |

### States
- **The four parts:** user disabled, SMS off, inbound call recording off, outbound call recording off. Something that was never on counts as off, as today.
- Each part shows on the step as still to do ("Turn off SMS") or done ("SMS off"), in words as well as an icon.
- They are ticked in **Update**, as in the removal today. Some can be saved now and the rest later. The help line stays "Completed needs all four ticked. Something that was never on counts as off."
- **Close the number** can be Completed only with all four.
- **Numbers at other companies** sit in the removal's RingCentral step, one row each, as section 88's emails do in Google Workspace. **Record what I turned off** opens the four ticks. The row then says who recorded it and when. **Change** works until the step is Completed.
- **Update names whose ticks it holds:** "Turned off for the main number …" when there are others.
- **The RingCentral step** can be Completed only when their main number and every other number are recorded. It never completes by itself. The line under the numbers says "Still to record: …" (the main number too), then "Everything is recorded. Mark the step Completed with Update."
- **A number handed over to someone staying** has no ticks: "Keep open", then "Handed over to …. Keep the number: remove their user and give the number to …'s." This is decided number by number, for the main one too. One rule (`numberHandedOver`, digits compared) is used everywhere the hand-over is read.
- **A number someone staying also uses, not handed over,** shows the page's warning on its row.
- **A record belongs to the number it was made for.** If the number is corrected, its row is open again. A change to another company's number, or its hand-over, opens only that row and the step; the main number's ticks stay.
- **When the removal finishes,** a number counts as off when all four were recorded, or when its step was Completed before this with no record for it. A handed-over number never counts as off, so its account stays as it is. An account at another company with only a number then becomes Closed on their page; today it stays Active. "Nothing to close" on an account's email doesn't keep its recorded number open.
- **Already Completed** steps and finished requests stay as they are and say "Completed before the workspace asked for each part." Editing only the notes of a Completed step is allowed. The four are asked for when a step becomes Completed, and can't be unticked while it stays Completed.
- **Accounts at other companies** (the side card) stays, and says "Their numbers are in the RingCentral step" in place of "Remove each RingCentral user by hand".
- **Step texts** become "Disable the (RingCentral) user and turn off SMS and call recording. Don't delete it: the number stays with the disabled user." In a removal with other numbers: "Do the same for each number below, except one marked Keep open."

### Undo leaving and coming back
- A step In progress only because of another company's number doesn't ask IT to restore the main one.
- Other companies' numbers with all four recorded become Closed and are named, accounts with only a number included. One recorded in part stays Active and is named as partly turned off.
- A recorded number counts as "IT has started" in Cancel notice.

### Refused, and why
- Completed without all four: "Tick each one turned off first: the user, SMS, and inbound and outbound call recording." The API and the page say the same sentence.
- Completed with another company's number open: Completed isn't offered, and Update says which companies are left. From an older page: "Record each number at other companies first. Reload if you don't see them."
- Before their last day: "They're still working: record what you did from their last day." (today's words)
- A number that changed since the page loaded, a stale version, or a finished or cancelled task: 409, and the page offers Reload.

### Kept, and never kept
- The four parts, who recorded them and when. The history names the company and the parts ("Number at Harbor Line: user and SMS off"), never the number.
- For another company's number, each save is its own event in the removal's history with the full list of parts off after it. The latest one counts, and an empty list opens the row again. Saves check the removal's version, in section 88's lock order.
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
- **Same content:** the window shows the task's own page: the same steps, buttons, refusals and View only note. There is one copy to maintain, and one page header that knows how to draw itself in the window.
- **Address:** the address becomes the task's own, as today. Copying it, opening it in a new tab (Ctrl or middle click) or following a Telegram link shows the full page.
- **Refresh** shows the same task as a full page **(default, confirm)**. **Open as a page** in the window does the same. On a phone that button is left out: the window already fills the screen.
- **Close:** the X, Esc and browser Back all do the same: back to the list or board, with the same filter, page and scroll. X and Esc ask about unsaved text first, then go back. A click outside doesn't close it, like every dialog here.
- **A link to another IT task** (from a task or Co-driver) shows that task in the window, and closing it goes back to the one before. Pressed on a task's full page, it opens a window over that page.
- **How it is built:** a fixed panel over the page, with the page behind it switched off (inert: the sidebar, top bar and content, not Co-driver or messages). For screen readers it is a dialog named by its title, without aria-modal, which would hide Co-driver and messages from them. It is not a browser dialog, because those would switch off Co-driver, messages and menus. They stay where they are and keep working over the window.
- **Never a window on a window:** Update, Archive in Google and the other dialogs take the task window's place while open, so each names the person or task under its title. Closing or saving brings the task back at the same spot, with anything typed in it still there. Only the photo and PDF viewers open over it, as they fill the screen.
- **Unsaved changes:** a typed answer or note on a help request asks "Leave without sending what you typed?" on every way out: X, Esc, Back, Open as a page and links. It is the browser's own question, as on other pages, so Cancel returns to the same place. Today the page loses the text without asking; the full page gets the same question. Dialogs ask as today. Steps already saved never ask. While something saves, the window stays open.
- **The list behind** updates after each save and when the window closes, so a finished task leaves its tab and a card changes column.
- **Focus** starts on the task's title and stays in the window, Co-driver and messages. After a dialog closes it returns to that dialog's button; if a save changed the button, it goes to the next number still to record, or the step's Update. When the window changes to another task or state, it goes to the new title. On closing it returns to the task's row or card, or the list's heading if that is gone.
- **Back with Update open** closes both when nothing was changed, and asks when something was.
- **Esc** closes a menu first, then Co-driver, then the window. Closing Co-driver returns focus to its button.
- **"Your session ended"** shows in the window, with Sign in.
- **Phone:** the window fills the screen, with the X at the top right and its own buttons at least 44px high.
- **Loading, not found, can't load:** the window opens at once and says which, with Close, and Try again when it couldn't load.

## Both parts

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator, IT specialist | every IT task | open, tick, complete |
| Emergency administrator | every IT task | nothing (403), as today |
| GM | every IT task | read only, with the View only note |
| Everyone else, View only included | nothing | nothing (403, as today) |

### Messages and alerts
None new. Telegram links don't change.

### Migration and rollback
Slice 1 adds one column, `it_account_requests."ringCentralOff"`: `text[] NOT NULL DEFAULT '{}'`, limited to the four known parts, as the removal's own column is. It is additive, numbered above dev's newest. The rollback refuses while any request has a part recorded. Slice 2 keeps its record in the removal's history, as section 88 does, with no migration. Slices 3 to 5 have none.

### During the deploy
- API first. An older API doesn't send the parts, so the page shows no ticks and works as today.
- An older page completing Close the number gets: "Reload the page, then tick each one turned off." These steps wait until the new web is live, some minutes later. Nothing is lost.
- A step the older API completes meanwhile counts as today (see "When the removal finishes").

### Live demo
A close request with two parts ticked, a removal with a number at another company, one handed over, and a finished request.

### Not included
- Turning anything off from the workspace, or checking SMS and recording in RingCentral: its API doesn't say enough (section 89).
- Record as closed on the Accounts register, and Close on a person's page: they record that an account is already closed, so they don't ask for the four parts **(default, confirm)**.
- Leave: the user and number stay on, so nothing is turned off.
- Next and Previous task in the window, and windows for other departments.

### Slices
1. **Close the number** gets the four ticks, the removal's step shows its own, and hand-over is decided by number (1–2 days). Until slice 2, the sentence about other companies' numbers leaves out a handed-over one and says to keep it.
2. **Numbers at other companies** in a removal, with Undo leaving (2 days).
3. **The window**, with Co-driver, messages, the session alert and menus working over it, and account and seat requests (3 days). The visual check in CI also opens a task from the list.
4. **Setups, removals and leave** in the window (1–2 days).
5. **Help requests** in the window, with the unsaved question on the full page too (1–2 days).

Part A goes first because it is small and corrects a wrong record **(default, confirm)**.
