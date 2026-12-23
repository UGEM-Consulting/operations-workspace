
## 86. Seats used and free — drawn Dec 21, 2026, revised after its design review and the user's word the same day, approved Dec 22, 2026 with every default

The user asked whether the seat count could follow dispatchers' seats as they are given and ended (Dec 21). They then explained how the providers bill:
- DAT is a fixed number of seats that users are assigned to. More can be bought only after the company gets DAT's approval.
- Truckstop bills per user, through a request each time.

So nothing is ever asked. DAT keeps its number of seats (changed with Edit), and every seat change shows one line about the pool. Truckstop keeps none. Rules sheet: docs/workflow/sheets/section-86-paid-seats.md.

- **One rule:** a seat is one sign-in (ignoring capitals) in use on one account, with leavers' open seats and suspended seats counted, exactly as the register counts "used".
- **Slice 1, the register and History** (SeatCountRegisterScreen, SeatCountHistoryScreen):
  - DAT shows "7 of 7" with Full, free (information) or Over by 1 (Needs attention), and Number of seats not recorded.
  - Truckstop shows Billed per seat, with no Edit; old numbers are ignored.
  - The account name opens it in Lists, and Who keeps the built list.
  - A DAT account's Lists page gains a Number of seats card, for IT and administrators only, listing each Edit with before and after.
- **Slice 2, the lines** (SeatCountRemovalEndScreen, SeatCountRequestAddScreen, SeatCountRequestFreeScreen, SeatCountRequestMoveScreen, SeatCountRequestEndScreen, SeatCountAddSeatScreen, SeatCountMoveScreen, SeatCountEndSeatScreen, SeatCountSetupScreen, SeatCountPhoneScreen):
  - Ending a DAT seat says it frees one.
  - Adding says it uses a free one, or warns when none is free (the save still goes through).
  - Truckstop rows remind IT to ask Truckstop.
  - Every save works as today.
- **States** (SeatCountStatesScreen): every line, and when there is no block.
