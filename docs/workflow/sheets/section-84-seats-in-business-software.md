# Rules sheet: Section 84, load board seats in the Business software step

**Status:** drawn Dec 18, 2026, for approval, with the screens (Design System section 84, group "Seats in Business software": SeatsSetupStepScreen, SeatsRemovalStepScreen, SeatsRemovalEndScreen, SeatsRemovalPasswordScreen, SeatsRemovalCompleteBlockedScreen, SeatsRemovalDoneScreen, SeatsLeaveStepScreen, SeatsEmptyStatesScreen, SeatsRefusalsScreen, SeatsSetupPhoneScreen, SeatsRemovalPhoneScreen). Changes how IT's setup, removal and leave checklists show load board seats (section 33, section 48; docs/areas/dispatch-accounts.md, "Load board accounts and seats"); the seat rules themselves stay as they are.

**Why:** the user, the only IT person, saw a dispatcher's DAT seat on the dispatcher page but not under Business software on IT's checklist. The setup only shows seats inside the step's Update dialog; the removal shows them in a separate card further down, with nothing to say which ones IT has dealt with, and every open seat ends by itself when the whole removal is finished.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, system administrator | the seats in the Business software step of every setup, removal and leave checklist | on a removal: record each seat as **Ended in DAT** (or Truckstop) or **Changed the password** |
| GM | the same lists, as today (they already read IT tasks) | nothing: no buttons (read only, as today) |
| Everyone else | nothing new (IT tasks answer 403 as today) | nothing |

Sign-in emails show exactly where they show today (IT's pages, to the roles above). Never a password.

### What changes
1. **Seats in the step row, on every checklist.** The Business software step lists the person's load board seats under its description: the account, DAT or Truckstop, the MC (or other company), the sign-in email, who else uses the same sign-in, and Suspended. The separate Load board seats card on the removal and leave pages goes away; the setup's Update dialog keeps its picker (Add a seat) unchanged.
2. **Older sign-ins** (a datEmail or truckstopEmail typed on the record, held as a seat on "DAT account not recorded" or "Truckstop account not recorded") show the same way, as "DAT · account not recorded", with "Recorded before the list" on setup and leave pages. An older API that sends no seats: the step shows the recorded DAT and Truckstop sign-ins from the profile instead, without buttons.
3. **Nothing recorded.** The step says "No load board seats recorded", then: setup "If they’ll use DAT or Truckstop, add the seat with Update."; removal "Check DAT and Truckstop by hand for a user under their name or email, and remove it."; leave "Check DAT and Truckstop by hand." On a removal the step stays as today (it is on the list only when the manager or the profile named business software).
4. **Recording a seat on a removal.** Each seat not yet recorded has one button: **Ended in DAT** (or **Ended in Truckstop**) when nobody staying shares the sign-in, **Changed the password** when someone does. Each asks first (SeatsRemovalEndScreen, SeatsRemovalPasswordScreen): "Do this in DAT first. Recording it ends the seat now, as Left; it doesn’t change anything in DAT." Both end the leaver's seat now as Left (if it is still open) and record who did it and how; the people staying keep their own seats. A seat already ended with their leaving (someone recorded as Left before IT's removal) gets the same button, and recording it changes only the record. The row then reads "Ended in DAT · Morgan Ellis · Dec 19, 5:10 PM" (or "Password changed · …"). There is no Undo **(default, confirm)**: the confirmation is the guard, and the seat's own history keeps who and when.
5. **Completed waits for the seats (default, confirm).** Business software can't be marked Completed on a removal while a listed seat isn't recorded: in the Update dialog Completed is disabled with "Record each load board seat first (1 left)." In progress and Blocked stay open. When the last seat is recorded the step doesn't complete itself (it also covers their other apps); its row says "All seats recorded. Complete the step when their other apps are done."
6. **Phones.** The same list sits in the Business software card; on a removal each seat has its button full width, and the confirmation is a Dialog.

### Refused, and why
- Not IT or an administrator → 403. The GM sees no buttons.
- The removal is finished → 409 "This removal is finished and cannot be changed." Cancelled → 409 "This removal was cancelled: the dispatcher is staying."
- They're still working (scheduled, before their last day) → 400 "They’re still working: record their seats from their last day." The buttons show "From Dec 19" instead, disabled.
- A stale page: the removal's version is sent; another change (a task, another seat, a seat change on the dispatcher page, which already moves the removal's version) → 409 "This request changed. Reload before saving."
- The seat isn't on this removal's list any more (moved or ended on the dispatcher page) → 404 "This seat is no longer on the list. Reload."
- Already recorded → 409 "This seat is already recorded."
- **Ended in DAT** while someone staying now shares the sign-in → 409 "Jordan Vale still uses this sign-in. Change its password instead." (names only people IT already sees on this page).
- Completed on Business software with a seat not recorded → 400 "Record each load board seat first: Ended in DAT or Changed the password." An older page shows it as its error.
- Too many in a minute → the IT task limit (it-task, 120 a minute), as task updates.

### Locks and versions
One transaction, in the removal's lock order: the removal row (FOR UPDATE), then the person, then the seat. The seat-change routes (Add seat, Change seat on the dispatcher page and an account's page) lock the person's open removal first, before the person and the seat, so every path takes removal → person → seat and two IT tabs can't deadlock (today a seat change takes person → seat → removal while finishing the removal takes removal → seats). The removal's version moves by one with each recorded seat.

### Kept, and never kept
- Kept: on the removal, one activity row per recorded seat (SEAT_RECORDED: the seat's id, DAT or Truckstop, how (ENDED or PASSWORD) and whether it was shared); the seat's own end (status Ended, endedHow LEFT, endedBy, endedAt) when it was open; in their dispatch history a SEAT_CHANGED event (action END, left, how, seatId). The removal's list of seats keeps the account's MC and whether it is a placeholder, so a finished removal still reads the same.
- Never kept or logged: passwords (there is no password field anywhere), the new password, the sign-in email in any event or activity row (as today).
- No migration: the activity and event rows are existing tables with JSON metadata.

### Messages and alerts
None new. The removal timeline gets "Load board seat ended in DAT" / "Password changed on a shared Truckstop sign-in" (never the email); the dispatcher's History gets "Seat on Lakeside DAT ended as they left". The manager's "Access removed" notice is unchanged.

### Migration and rollback
None.

### During the deploy
The API goes first; no quiet time needed.
- Older web, newer API: the older removal page has no seat buttons, so Completed on Business software with a seat not recorded is refused with the message above; IT reloads once the new web is out (minutes). Everything else works as today.
- Newer web, older API: the removal detail has no `done` on its seats, so the page shows the seats in the step without buttons and Completed is not held back (the older API ends the seats when the removal finishes, as today).
- A removal opened before the deploy keeps its list; the first refresh adds the MC and placeholder to it (no step reopens: the same sign-ins are already known).

### Live demo
demo/it.ts: the setup (Alex Kim) gets two seats, one on a real DAT account shared with Jordan Vale and one Truckstop sign-in "account not recorded"; the removal (Casey Hart) gets three: an open DAT seat nobody shares, a Truckstop seat shared with Jordan Vale, and one already recorded; the suspend checklist gets one active seat; one other setup keeps none, for the empty state. Recording answers a believable success (the seat's done line) and keeps nothing.

### Not included
- Doing it in DAT or Truckstop from the workspace (no provider connection is authorized).
- Undo of a recorded seat; a per-seat action on setups or leave (leave's Business software already suspends and resumes seats; setups add them in Update).
- Telling the person staying their new password (IT does that by hand), or any alert to them.
- Changing what counts as shared, the account list, or the Accounts register.

### Slices
One slice (1–2 days): the step list on the three checklists and phones, the removal route `POST it/removals/:id/seats/:seatId` (body: the removal's version and how: ENDED or PASSWORD) with its BFF allowlist entry, the Completed check, the lock order change in the seat routes, history and timeline wording, demo records and tests (who may act, every refusal above, the lock order with two transactions, an older page completing with a seat open).
