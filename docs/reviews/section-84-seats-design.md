# Section 84 design review (load board seats in the Business software step), Dec 18, 2026

Panel: review-ux, review-accessibility, review-wording, review-architect, plus review-security (a new route), review-database (locks, deploy overlap) and review-privacy (sign-in emails on the page). Judge: review-judge. Screens at 1920, 1366 and 390px from the Design System preview.

**Verdict:** no Blockers; 16 Should fix, all fixed in the screens and the rules sheet the same day; 7 Later (3 done in the sheet, 2 on the Later list, 2 left for the build to note).

## Should fix, and what changed
1. **Lock order** (database, architect): the first sheet put removal → person → seat, against every other seat writer (person → seat → removal through refreshRemovalSeats). Now the existing order is kept; the new route reads the removal unlocked, then locks person, seat, removal; removalTask takes the person lock first, which also removes today's Change seat vs finish cycle.
2. **Gate skipped by a known sign-in** (database): refreshRemovalSeats reopened Business software only for a new sign-in. Now any unrecorded listed seat reopens it, and the finish checks the same.
3. **Earlier leaving's seats** (architect, security): removalSeats listed every LEFT seat ever. Now one date-bounded rule, shared with bring-back.
4. **Object check** (security): the locked seat must belong to the removal's person and be on the live list.
5. **Two homes for a shared password** (architect, ux, wording): decided by default in Business software; Shared passwords reworded to other passwords; Co-driver's mapping moves; the alert clears once shared seats are recorded.
6. **The web deciding** (architect): the API sends `record`, `done` and `seatsLeft`; one endSeatAsLeft helper next to endSeatsOnLeaving.
7. **No step, no seats** (ux): where a checklist has no Business software step, a Load board seats card stays (drawn in SeatsEmptyStatesScreen).
8. **Radios instead of the Status Select** (accessibility, ux): the Select leaves Completed out with the reason as its hint.
9. **Cramped at 390** (accessibility, ux): rows stack below 640px with the button full width; the phone screens use the same rows, MC and older-sign-in line included.
10. **Refusals** (ux, accessibility): laid out as rows; SeatsRemovalRefusedScreen shows the dialog kept open with the reason as an alert and Reload.
11. **Focus after a save** (accessibility): to the next seat's button (or Update), with a status line.
12. **"From Dec 19"** (accessibility, wording): text "Record from Dec 19, their last day", no disabled button.
13. **Button words** (wording): "Record ended in DAT / Truckstop", "Record password changed"; done lines keep "Ended in DAT · …"; "as Left" replaced with "Their page shows it as Ended when they left."
14. **History and refusal text** (wording): "ended when they left", a password line, the older-page refusal says to reload, the shared-now refusal says to add the user back.
15. **Setup caption** (wording, ux): "Add a seat with Update. Change a seat on their page." with a link.
16. **Design notes on the page** (wording): removed.

## Later
- Emergency administrator and View only named (done in the sheet).
- Notes can hold a typed password that reaches Co-driver masked as notes are: the sheet now says so; refusing such notes is on the Later list.
- Co-driver gets nothing new (done in the sheet).
- The list heading moved outside the list (done in the screens).
- The no-seats branches for an older API are deleted in the slice (done in the sheet).
- Leave empty state wording (done).
- Per-seat ticks inside Update, if IT finds the dialogs slow (Later list).

## Judgement calls for the user
A (where a shared password change is recorded), B (buttons vs ticks), C (no Undo), D (Completed waits): see "Decisions for the user" in the rules sheet; each has a default.

## Pass 2 (fixes check), Dec 18
UX, accessibility, wording and database (with the architect's and security's lock and rule findings) checked the fixes: every pass-1 Should fix is fixed. New: the refused dialog kept the confirmation text (fixed: the refusal replaces the body); removals open or finished before the deploy have no seat records (fixed in the sheet's "During the deploy"); two Later wording mismatches (fixed). The database reviewer checked every writer that locks a removal first: taking the person lock in removalTask makes no new cycle. No Blocker, so no third pass.

## The user's word, Dec 18
No password change for a shared sign-in. Record password changed, its dialog (SeatsRemovalPasswordScreen) and the shared-sign-in alert are gone; a shared seat says "Nothing to do: leave it in Truckstop for Jordan Vale", has no button, doesn't hold back Completed and ends when the removal finishes. Decision A is settled; B, C and D wait.
Approved by the user Dec 18, 2026 with defaults B, C and D.
