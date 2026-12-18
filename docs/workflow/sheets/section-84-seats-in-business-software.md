# Rules sheet: Section 84, load board seats in the Business software step

**Status:** drawn Dec 18, 2026, revised after its design review the same day (docs/reviews/section-84-seats-design.md), for approval, with the screens (Design System section 84, group "Seats in Business software": SeatsSetupStepScreen, SeatsRemovalStepScreen, SeatsRemovalEndScreen, SeatsRemovalPasswordScreen, SeatsRemovalRefusedScreen, SeatsRemovalCompleteBlockedScreen, SeatsRemovalDoneScreen, SeatsLeaveStepScreen, SeatsEmptyStatesScreen, SeatsRefusalsScreen, SeatsSetupPhoneScreen, SeatsRemovalPhoneScreen). Changes how IT's setup, removal and leave checklists show load board seats (section 33, section 48; docs/areas/dispatch-accounts.md, "Load board accounts and seats"); the seat rules themselves stay as they are.

**Why:** the user, the only IT person, saw a dispatcher's DAT seat on the dispatcher page but not under Business software on IT's checklist. The setup only shows seats inside the step's Update dialog; the removal shows them in a separate card further down, with nothing to say which ones IT has dealt with, and every open seat ends by itself when the whole removal is finished.

### Decisions for the user (each has a default)
- **A. Where a shared sign-in's password change is recorded:** in Business software, per seat **(default, confirm)**. The Shared passwords step is reworded to "Change any other shared password they knew, such as carrier portal logins. Record shared load board sign-ins in Business software.", and Co-driver's load board mapping moves to Business software. The other way: shared seats' buttons under Shared passwords instead.
- **B. How IT records seats:** one button per seat with a confirmation, ending the seat at once **(default, confirm)**. The other way: a tick per seat inside Business software's Update dialog (like RingCentral's ticks), with no new route; the seats then end when the removal finishes.
- **C. No Undo** of a recorded seat **(default, confirm)**; the confirmation is the guard. The other way: Undo until the removal finishes.
- **D. Completed waits** until every listed seat is recorded **(default, confirm)**. The other way: only a warning.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, system administrator | the seats in the Business software step of every setup, removal and leave checklist | on a removal: record each seat |
| GM | the same lists, as today (they already read IT tasks) | nothing: no buttons |
| Emergency administrator, View only, everyone else | nothing new | nothing (403, as today) |

Sign-in emails show exactly where they show today (IT's pages, to the roles above). Never a password.

### What changes
1. **Seats in the step row, on every checklist.** The Business software step lists the person's load board seats under its description: the account, DAT or Truckstop and the MC (or other company), the sign-in email, who else uses the same sign-in, and Suspended. The list has a heading ("Load board seats · 3") outside it. The separate Load board seats card on the removal and leave pages goes away. Where a checklist has no Business software step (a support's setup that didn't ask for it, a leave without it), the seats show in a "Load board seats" card under the checklist, "Not a step on this checklist. Check them anyway." The setup's Update dialog keeps its picker (Add a seat); the step's caption says "Add a seat with Update. Change a seat on their page." with "their page" linked to the dispatcher's Accounts tab.
2. **Older sign-ins** (a datEmail or truckstopEmail typed on the record, held as a seat on "DAT account not recorded" or "Truckstop account not recorded") show the same way, under that account name, with "Recorded before the list" (setup and leave add "Move it to its real account on their page", linked). Every API since section 48 sends seats, so the web's branches for an API without seats are deleted, not redrawn.
3. **Nothing recorded.** The step says "No load board seats recorded", then: setup "If they’ll use DAT or Truckstop, add the seat with Update."; removal "Check DAT and Truckstop by hand for a user under their name or email, and remove it."; leave "Check DAT and Truckstop by hand, and sign them out of any user they use alone."
4. **Recording a seat on a removal.** Each seat not yet recorded has one button, chosen by the API (the detail sends `record`: ENDED, or PASSWORD when someone staying shares the sign-in): **Record ended in DAT** (or **Record ended in Truckstop**) or **Record password changed**. Each asks first (SeatsRemovalEndScreen, SeatsRemovalPasswordScreen): "Do this in DAT first… The seat ends now. Their page shows it as Ended when they left. This can’t be undone here." Both end the leaver's seat now (status Ended, endedHow LEFT, if it is still open) and record who did it and how; the people staying keep their own seats. A seat that already ended when they left (someone recorded as Left before IT's removal) gets the same button, and recording it changes only the record. The row then reads "Ended in DAT · Morgan Ellis · Dec 19, 5:10 PM" (or "Password changed · …"). After a save, focus moves to the next seat's button (or, when none is left, to the step's Update button), and a status line says "Lakeside DAT recorded. 1 seat left to record." A refusal keeps the dialog open and replaces its body with the API's message as sent, in an alert titled "Not recorded", with Close and Reload and offers Reload (SeatsRemovalRefusedScreen). The shared-sign-in alert at the top stays until every shared seat is recorded, and points to Record password changed.
5. **Completed waits for the seats.** While a listed seat isn't recorded, the Update dialog's Status Select leaves Completed out, with the hint "Completed comes back when each load board seat is recorded (1 left: Northwind Truckstop). Use its button in the step." In progress and Blocked stay. Before their last day the existing "They’re still working" reason shows instead (only one hint at a time). The step doesn't complete itself when the last seat is recorded (it also covers their other apps). The API sends `seatsLeft`; the web never counts.
6. **Which seats a removal lists.** Open and suspended seats, and seats that ended when they left **this** time: one date-bounded rule in load-boards/seats.ts ("ended with this leaving"), used by both removalSeats and bring-back's notBack. A rehired person's seat from an earlier leaving isn't listed, and for someone not yet Left (a removal before their last day) no ended seat is listed (leftAt may be empty).
7. **The gate can't be skipped.** A removal that lists any seat always has Business software, from the moment it opens (createRemoval already adds it when there are seats). When a seat change adds an unrecorded seat to an open removal's list (any sign-in, known or new), Business software reopens (or is added). The removal's finish checks the same thing, so it never finishes with a listed seat unrecorded.
8. **Phones.** The same rows stack below 640px: details, then the button full width. One component serves both.

### Refused, and why
- Not IT or an administrator → 403. The GM sees no buttons.
- The removal is finished → 409 "This removal is finished and cannot be changed." Cancelled → 409 "This removal was cancelled: the dispatcher is staying."
- They're still working (scheduled, before their last day) → 400 "They’re still working: record their seats from their last day." The row shows "Record from Dec 19, their last day" as text, not a disabled button.
- A stale page: the removal's version is sent; another change → 409 "This request changed. Reload before saving."
- The seat isn't this removal's: the locked seat row must belong to the removal's person and be on the live list → otherwise 404 "This seat is no longer on the list: it was moved or ended on their page. Reload."
- Already recorded → 409 "This seat is already recorded."
- Ended asked while someone staying now shares the sign-in → 409 "Jordan Vale now also uses this sign-in. If you removed the user in DAT, add it back, change its password and give the new one to Jordan Vale. Then reload and use Record password changed." (names only people IT already sees on this page).
- Completed on Business software with a seat not recorded → 400 "Record each load board seat first, with its button in the Business software step. Reload if you don’t see the buttons."
- Too many in a minute → the IT task limit (it-task, 120 a minute), as task updates.

### Locks and versions
The person is locked first, as every seat writer already does (what follows it varies; the person lock is what keeps them apart). The new route reads the removal without a lock to learn the person, locks the person (FOR UPDATE), the seat, then the removal, and only then checks finished, cancelled, scheduled and the version. The seat routes don't change. The removal's finish (removalTask) also takes the person's lock before the removal's, which removes today's cycle between Change seat and finishing a removal. The removal's version moves by one with each recorded seat.

### Kept, and never kept
- Kept: on the removal, one activity row per recorded seat (SEAT_RECORDED: the seat's id, DAT or Truckstop, how (ENDED or PASSWORD) and whether it was shared); the seat's own end through one helper beside endSeatsOnLeaving (endSeatAsLeft: status, endedHow LEFT, endedBy, endedAt, and its SEAT_CHANGED event with action END, left, how, seatId). One helper reads which seats are recorded, for the detail, the route and the Completed check. The stored list of a removal's seats keeps the shape it has today; the finished page reads it with the activity rows.
- Never asked for or logged: passwords. No field asks for one and the dialogs say never to type one. Notes are free text: a password typed there would be kept with the notes and reach Co-driver masked as notes are, as on today's Shared passwords step.
- Never: the sign-in email in any event or activity row (as today).
- Co-driver gets nothing new: a step question still reads the step's fixed words, status and masked notes; the seats, sign-ins and who shares them stay on the page.
- No migration: the activity and event rows are existing tables with JSON metadata.

### Messages and alerts
None new. The removal timeline gets "Load board seat ended in DAT" / "Password changed on a shared Truckstop sign-in", with the account name (never the email). The dispatcher's History gets "Seat on Lakeside DAT ended when they left", or "Seat on Northwind Truckstop ended when they left; password changed for the others". The manager's "Access removed" notice is unchanged.

### Migration and rollback
None.

### During the deploy
The API goes first; no quiet time needed.
- Older web, newer API: the older removal page has no seat buttons, so Completed on Business software with a seat not recorded is refused with the message above, which says to reload; the new web follows within minutes.
- Newer web, older API: the seats have no `record`, so the page shows them in the step without buttons and Completed is not held back (the older API ends the seats when the removal finishes, as today).
- The stored list's shape doesn't change, so no open removal's version moves at deploy.
- A removal open at the deploy has no records yet. Its seats get buttons whatever Business software's status; completing any step that would finish the removal is refused with the Completed message above until each is recorded.
- A removal finished before the deploy, or by an older instance during it, has no records: its seats show "Ended when the removal finished · Dec 12" with no button. Both cases are tested.

### Live demo
demo/it.ts: the setup (Alex Kim) gets three seats: a real DAT account, a Truckstop sign-in shared with Jordan Vale and a DAT sign-in "account not recorded"; the removal (Casey Hart) gets three: an open DAT seat nobody shares, a Truckstop seat shared with Jordan Vale, and one already recorded; the suspend checklist gets two; one other setup keeps none, for the empty state. Recording answers a believable success (the seat's done line) and keeps nothing.

### Not included
- Doing it in DAT or Truckstop from the workspace (no provider connection is authorized).
- A per-seat action on setups or leave (leave's Business software already suspends and resumes seats; setups add them in Update).
- Telling the person staying their new password (IT does that by hand), or any alert to them.
- Refusing notes that look like a password (a Later item).
- Changing what counts as shared, the account list, or the Accounts register.

### Slices
One slice (1–2 days): the step list on the three checklists and phones; the removal route `POST it/removals/:id/seats/:seatId` (body: the removal's version and how: ENDED or PASSWORD) with its one BFF allowlist entry; `record`, `done` and `seatsLeft` in the detail; endSeatAsLeft and the recorded-seats helper; the date-bounded "ended with this leaving" rule; the Completed check and the reopen in refreshRemovalSeats; the person lock in removalTask; Shared passwords' words and Co-driver's mapping; history and timeline wording; demo records; tests (who may act, emergency administrator and View only 403, every refusal above, another member's seat id, two transactions at once with seat request Done and the new route, an older page completing with a seat open, a rehired person's old seat not listed).
