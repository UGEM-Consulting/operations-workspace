
## 86. Paid seats follow the seats — drawn Dec 21, 2026, revised after its design review and the user's word the same day, for approval

The user asked whether the paid seat count could follow dispatchers' seats as they are given and ended (Dec 21). They then explained how the providers bill. DAT is a fixed number of seats that users are assigned to. Truckstop bills per user, with each add or remove a request to Truckstop. So DAT keeps its paid number and the seats move within it, and Truckstop keeps none. Rules sheet: docs/workflow/sheets/section-86-paid-seats.md.

- **One rule:** a seat is one sign-in (ignoring capitals) in use on one account, with leavers' open seats and suspended seats counted, exactly as the register counts "used".
- **Slice 1, the register and History** (PaidSeatsRegisterScreen, PaidSeatsHistoryScreen):
  - DAT shows "7 of 7" with Full, free (information) or Over by 1 (Needs attention), and Paid not recorded.
  - Truckstop shows Billed per seat, with no Edit.
  - The account name opens it in Lists, and Who keeps the built list.
  - A DAT account's Lists page gains a Paid seats card, for IT and administrators only, under the table of earlier seats.
- **Slice 2, IT's daily places** (PaidSeatsRemovalEndScreen, PaidSeatsRequestAddScreen, PaidSeatsRequestFreeScreen, PaidSeatsRequestMoveScreen, PaidSeatsRequestEndScreen, PaidSeatsPhoneScreen):
  - Ending a DAT seat says it frees one, and asks nothing.
  - Adding uses a free seat. Only adding with none free asks "did you buy another seat?".
  - Truckstop rows remind IT to ask Truckstop.
  - Seat added, Seat moved and Seat ended still save in one click, and open a confirmation only for the DAT question.
- **Slice 3, the rest** (PaidSeatsAddSeatScreen, PaidSeatsMoveScreen, PaidSeatsEndSeatScreen, PaidSeatsSetupScreen): an administrator's Add, Move and End seat (built words kept), and setup's Approved business software rows.
- **States** (PaidSeatsStatesScreen): the one question; the lines (free, frees a seat, over, not recorded, Truckstop, a sign-in in use); no block; and unanswered, with focus on its first answer.
- **Refused** (PaidSeatsRefusedScreen): when what the page showed no longer applies, 409 PAID_SEAT_CHANGED. The dialog stays open with the new numbers, and nothing is saved.
