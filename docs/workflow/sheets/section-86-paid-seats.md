## Section 86: Seats used and free (drawn Dec 21, 2026, revised after its design review and the user's word the same day, approved Dec 22, 2026 with every default)

**Why:** the user asked on Dec 21, 2026 whether the seat count could follow dispatchers' seats as they are given and ended.
- "Sign-ins used" already follows the seats live, but nothing shows how many seats are free.
- The approved section 67 screen had "1 free", but it was never built (the Accounts register review, the same day).

**How the providers bill** (the user, Dec 21, 2026):
- **DAT:** a fixed number of seats. Users are added and assigned to them. Ending a seat puts it back in the pool, and adding one takes a free one.
- **Buying DAT seats:** the company can't buy more without first contacting DAT for approval, so the number changes only then, by hand.
- **Truckstop:** billed per user. Every add or remove is a request to Truckstop, so there is no fixed number to keep.

**So nothing is ever asked:**
- **DAT accounts** keep their number of seats, typed from the invoice with Edit as today. The register shows seats used, with Full, free or Over. Each seat change shows one line saying what it does to the pool. Adding to a full account warns.
- **Truckstop accounts** keep no number of seats. Their seat changes show a reminder to ask Truckstop.

Screens: Design System section 86 (SeatCount*Screen). Review: docs/reviews/section-86-paid-seats-design.md.

### One rule for used, free and needed
**A seat is one sign-in in use on one account.** Concretely: lower(signInEmail) on a seat of that account that isn't Ended.
- People who left with a seat still open count, as the register counts them today.
- Suspended seats count (default, confirm: we think DAT keeps a suspended user in a seat).

**Shared code:** one function in load-boards/seats.ts gives the register's "used" and the open sign-ins behind each line; seatLine (web, features/load-boards/seat-count.ts) words it.

**Not changed:** the dialogs' "Who else uses this sign-in" line, and section 84's seats to record. They keep signInUsers (people staying, any account), because changing it would change section 84: two leavers sharing a sign-in would each see the other and never record it.

**Ending a seat frees one** only when no other open seat on that account has the same sign-in.

**Adding a seat takes one** only when the sign-in has no open seat on that account yet.

**How billing is known:** by provider. DAT is a fixed pool, and Truckstop is billed per seat (default, confirm).

### What each save shows
Every block is one line, and none asks anything or changes how the save works.

**DAT, with the number of seats recorded:**
- **Adding when a seat is free:** "Uses 1 of the 2 free seats."
- **Adding when one is free:** "Uses the last free seat." (worded when built)
- **Adding when none is free:** a warning, "No free seat. In DAT, remove another user first and record that seat as ended. If the company has more seats now, change the number with Edit in the Accounts register." (worded after the slice 2 review, which found no Edit where the line shows; an amber box on the request page too) The save still goes through, because the end may simply not be recorded yet. The register then shows Over by 1 until a seat is ended or the number is changed.
- **Ending a seat:** "Frees a seat: Lakeside DAT will have 1 free."
- **Ending on an account that is over:** "Frees a seat: Bluebird DAT will be Full." (or "…will still be Over by 1.").
- **A move** is an end on the old account and an add on the new one, each shown on its own.

**DAT without the number of seats recorded:** "Record the number of seats from the invoice in the Accounts register to see free seats here." This is plain text, not a link, so the step isn't left unsaved.

**Truckstop:** "Truckstop bills per seat: ask Truckstop to add this user." (or "…to remove this user.").

**No block:**
- The two "account not recorded" placeholders.
- Suspending and resuming, and changing a sign-in email.
- Recording, on a removal, a seat that had already ended with this leaving.
- Seats ended when a removal finishes (endSeatsOnLeaving).
- A sign-in already in use on the account gets one line saying the number of seats used stays the same: "{email} already has a seat on Lakeside DAT…" when adding, "Another open seat on Lakeside DAT uses {email}…" when ending (reworded after the slice 2 review; "No seat changes" read as nothing being saved).

**Out-of-date lines:** a line is worked out when the page loads. If another seat changes meanwhile, the line may be out of date. The save still goes through and is never refused for it, and the page shows the fresh numbers afterwards.

**Never the word "paid"** (the user, Dec 22): pages say "seats". The built words change too:
- the Edit dialog's title "Paid seats for Lakeside DAT" becomes "Number of seats for Lakeside DAT", and its field "Number of seats";
- Needs attention's "12 sign-ins used, 11 paid" becomes "12 of 11 seats used";
- the CSV's "Paid seats" becomes "Seats".

The database column stays paidSeats.

**Numbers are written one way everywhere:** "7 of 7 seats used · Full", "· 2 free" or "· Over by 1". In the register they show as "7 of 7" with a badge.

### Where it shows
- **IT tasks › Load board seat (section 48).** The request card gains a Seats row. Seat added, Seat moved and Seat ended still save in one click.
- **Removal › Business software › Record ended in DAT (section 84).** The line goes in the existing confirmation.
- **A dispatcher's Load boards card, and an account's Using it tab in Lists (section 33).** An administrator's Add a load board seat, Move to another account and End the seat dialogs each gain the line. Their built words stay.
- **Setup › Approved business software › Update (section 48).** Each new seat row shows its line once its account is chosen.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the lines in IT tasks, removals and setup; Full, free and Over in the register; the Number of seats card on a DAT account in Lists | nothing new (Edit as today) |
| System administrator | the same, plus the lines in their Add, Move and End seat | nothing new |
| Dispatch manager, GM | Lists account pages as today, **without** the Number of seats card or the number | nothing new |
| Team lead, View only, everyone else | nothing new | nothing |

There is no new route, no new field on any save, and nothing new in the BFF.

### What the API adds
- **On details (changed when built, Dec 22, 2026):** the API sends the account's seats, `pool`: its billing (FIXED or PER_SEAT), its seats and used numbers, and the sign-ins on its open seats. One web function, seatLine, words the line everywhere. The sheet first had the API send a finished line, but an administrator chooses the account and may type any sign-in, so the line follows what is on screen. Only IT and administrators get it. A request and a removal carry only the sign-ins they change. An older web ignores it. With an older API there is none, and the new web shows no line.
- **Changing the number:** it still changes only with Edit in the register. Edit now goes through one function, `changeSeatCount`, which writes the History row with the number before and after.
- **Truckstop accounts with a number already recorded:** the numbers stay in the column, untouched. There is no data change, so nothing to roll back. The API ignores them:
  - paidSeats is null on Truckstop boards;
  - they are left out of Seats used, counts.overPaid, Needs attention and the CSV's seats column;
  - Edit on a Truckstop account is refused with 400, "Truckstop bills per seat: there is no number of seats to record."
  - A test covers a Truckstop account with a number recorded.
- **Locks:** none are added. Seat writers keep their order, and the number is written only by Edit, which keeps its row lock.

### Refused, and why
- **Edit on a Truckstop account** → 400, "Truckstop bills per seat: there is no number of seats to record."
- **Edit outside 0 to 1,000** → 400, "The number of seats must be between 0 and 1,000." PaidSeatsDto takes the message, instead of class-validator's raw text.
- **Seat saves** are refused only as they are today. A line never refuses anything.

### Kept, and never kept
- **Kept:** load_board_accounts."paidSeats" for DAT, as today. Each Edit writes a list_events UPDATED row for the account with fields paidSeats and the numbers before and after **(default, confirm)**.
  - Section 67 and admin.md said list_events hold field names, never values. A seat count isn't a price or personal data.
  - If approved, admin.md gets an exception line for this one field.
- **Never kept:** prices, invoices or anything sent to DAT or Truckstop. The workspace still never signs in to a load board.

### Messages and alerts
None. Over stays in the register's Needs attention, as today. Free is shown as information, never a flag.

### Migration and rollback
None. paidSeats and list_events exist, the CHECKs already allow LOAD_BOARD_ACCOUNT UPDATED, and billing comes from the provider. The new metadata keys are additive.

### During the deploy
- **Order:** the API first, then the web. No quiet time is needed.
- **Older web:** it ignores `pool`.
- **Older API:** it sends no `pool`, so the new web shows no lines.
- No save body changes, so nothing is refused during the overlap.

### Live demo
- As built: Northwind DAT 3 of 2 (Over by 1), Bluebird DAT 1 of 3 (2 free), Cedar DAT 1 of 1 (Full), Bluebird DAT nights not recorded, and two Truckstop accounts billed per seat.
- Priya Shah's removal shows the "frees a seat" line.
- Seat requests: an add on a full DAT account (the warning), with a free seat, on an account not recorded, with a sign-in already in use and on Truckstop; a move between DAT accounts; an end on Truckstop.
- A DAT account's Number of seats card.

### Not included
- Asking whether a DAT seat was cancelled or bought: buying needs the company's approval from DAT first, and it is recorded with Edit.
- Refusing an add to a full DAT account: the end that freed a seat may not be recorded yet.
- Reading DAT or Truckstop: there is no authorized integration.
- A number of seats for Truckstop.
- Prices, invoices and renewal dates.
- Alerts for free seats.
- Changing the seat rules of sections 33, 48 and 84.

### Slices
1. **The rule, the register and History** (about 1 day).
   - The shared rule in load-boards/seats.ts, used by the register's "used".
   - `changeSeatCount` for Edit, with before and after in History.
   - The register's "7 of 7" with Full, free and Over for DAT, Billed per seat for Truckstop (no Edit; old numbers ignored), the account name linked to Lists, and the built Who list kept.
   - The Number of seats card on a DAT account in Lists, for IT and administrators only.
   - Demo records and tests, including the parity test (the register's used and each line's rule over one fixture).
2. **The lines** (about 1 day). `seatLine` on each detail, and the line on IT tasks › Load board seat, a removal's Record ended in DAT, an administrator's Add, Move and End seat, and setup's Update.

### Questions only the user can answer
1. Does a suspended DAT user still take a seat? The default counts it as used.
2. Is every DAT account a fixed pool, and every Truckstop account per seat? The default sets billing by provider.
3. Should History keep the number of seats before and after ("Seats 7 → 8")? Section 67 kept only the field name. The default keeps them: a seat count isn't a price or personal data.
