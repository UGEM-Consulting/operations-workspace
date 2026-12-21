## Section 86: Paid seats follow the seats (drawn Dec 21, 2026, revised after its design review and the user's word the same day, for approval)

**Why:** the user asked on Dec 21, 2026 whether the paid seat count could follow dispatchers' seats as they are given and ended.
- "Sign-ins used" already follows the seats live, but nothing shows how many paid seats are free.
- The approved section 67 screen had "1 free", but it was never built (the Accounts register review, the same day).

**How the providers bill** (the user, Dec 21, 2026):
- **DAT:** a fixed number of seats. Users are added and assigned to them. Ending a seat puts it back in the pool, and adding one takes a free one. The number changes only when the company buys or cancels seats.
- **Truckstop:** billed per user. Every add or remove is a request to Truckstop, so the bill follows the users. There is no fixed number to keep.

**So:**
- **DAT accounts** keep their paid seats, typed from the invoice as today. The register shows used of paid, with Full, free or Over. The only question is when a seat is added and none is free: did you buy one?
- **Truckstop accounts** keep no paid number. Their seat changes show a reminder to ask Truckstop, and nothing is recorded.

Screens: Design System section 86 (PaidSeats*Screen). Review: docs/reviews/section-86-paid-seats-design.md.

### One rule for used, free and needed
**A seat is one sign-in in use on one account.** Concretely: lower(signInEmail) on a seat of that account that isn't Ended.
- People who left with a seat still open count, as the register counts them today.
- Suspended seats count (default, confirm: we think DAT keeps a suspended user in a seat).

**Shared code:** one function in load-boards/seats.ts gives the register's "used" and decides what a change does. The dialogs' "Who else uses this sign-in" line uses the same rule.

**Ending a seat frees one** only when no other open seat on that account has the same sign-in.

**Adding a seat takes one** only when the sign-in has no open seat on that account yet.

**How billing is known:** by provider. DAT is a fixed pool, and Truckstop is billed per seat (default, confirm). If an account ever bills differently, a per-account setting can follow later.

### What each save shows
**DAT, with paid seats recorded:**
- **Adding when none is free** asks: "Lakeside DAT has no free seat. In DAT, did you buy another seat for Jordan Vale?" Neither answer is chosen at first.
  - Yes, bought one: paid + 1.
  - No, not bought: paid stays, and the register shows Over by 1 until a seat is freed or paid is changed with Edit.
- **Adding when a seat is free:** one line, "Uses 1 of the 2 free seats. Nothing to buy."
- **Ending a seat:** one line, "Frees a seat: Lakeside DAT will have 1 free." Nothing is asked. To cancel seats with DAT, IT changes paid with Edit.
- **Ending on an account that is over:** one line, "Brings Bluebird DAT back to 11 of 11."
- **A move** is an end on the old account and an add on the new one, each shown on its own.

**DAT without paid seats recorded:** one line, "Record paid seats from the invoice in the Accounts register to see free seats here." This is plain text, not a link, so the step isn't left unsaved.

**Truckstop:** one line, "Truckstop bills per seat: ask Truckstop to add this user." (or "…to remove this user."). Nothing is recorded.

**No block:**
- The two "account not recorded" placeholders.
- Suspending and resuming.
- Recording, on a removal, a seat that had already ended with this leaving.
- Seats ended when a removal finishes (endSeatsOnLeaving).
- A sign-in already in use on the account gets one line saying no seat changes.

**Numbers are written one way everywhere:** "7 of 7 paid seats used · Full", "· 2 free" or "· Over by 1". In the register they show as "7 of 7" with a badge.

### Where it shows
- **IT tasks › Load board seat (section 48).** The request card gains a Paid seats row. Seat added, Seat moved and Seat ended still save in one click. Seat added opens a confirmation only when the DAT question applies.
- **Removal › Business software › Record ended in DAT (section 84).** The line goes in the existing confirmation.
- **A dispatcher's Load boards card, and an account's Using it tab in Lists (section 33).** An administrator's Add a load board seat, Move to another account and End the seat dialogs each gain the block. Their built words stay.
- **Setup › Approved business software › Update (section 48).** Each new seat row shows its block once its account is chosen. A person holds one seat per account, so each row is ±1.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the blocks in IT tasks, removals and setup; Full, free and Over in the register; the Paid seats card on a DAT account in Lists | answer the DAT question |
| System administrator | the same, plus the blocks in their Add, Move and End seat | answer it |
| Dispatch manager, GM | Lists account pages as today, **without** the Paid seats card or any paid number | nothing new |
| Team lead, View only, everyone else | nothing new | nothing |

The answer travels with the save it belongs to. There is no new route, and nothing new is needed in the BFF.

### How a save decides, and the contract
- **What the page sends:** each dialog's detail sends `paidSeat`: the account, its billing (FIXED or PER_SEAT), its paid and used numbers, and what the page shows (NONE, LINE or ASK_BUY). The save sends `paidSeat: { shown, paid, answer }`, with answer YES or NO when asked and null otherwise. The web sends it only when the detail it loaded had `paidSeat`.
- **A missing field** means an older page: the seat is saved as today, and paid stays as it is.
- **A present field** is checked. Under the account lock, the API works out what should show from the shared rule. If that differs from `shown`, or paid differs from what the page saw, it refuses with 409 reason PAID_SEAT_CHANGED, and the answer carries the current numbers and what to show. An unrelated edit to the account, such as a rename, never refuses: the account's version isn't used.
- **Writing paid:** one function, `changePaidSeats(em, accountId, change, actorId, why, seatId?)` in load-boards/seats.ts, writes paid and its History row. The seat routes (for Yes, bought one) and the register's Edit both use it.
- **What each save answers:** each seat route answers with the account's new version and paid.

### Locks
The order every seat writer takes:
1. The setup request (setup only).
2. The person.
3. The seat.
4. Every DAT account involved, in id order, FOR NO KEY UPDATE. This is taken before inserting a seat and before counting sign-ins.
5. The removal, last.

The register's paid Edit also switches to FOR NO KEY UPDATE, which doesn't conflict with the foreign key's KEY SHARE from inserting a seat. Two seats added at once to a full account can't both skip the question: the second waits for the lock and then sees no free seat. This order is recorded in docs/areas/dispatch-accounts.md.

### Refused, and why
- **What the page showed no longer applies** → 409 PAID_SEAT_CHANGED, for example "Lakeside DAT changed while this was open: a seat was freed, so it now has 6 of 7 paid seats used. Check below and save again."
  - The dialog stays open, the block refreshes from the answer, and any answer clears.
  - Focus moves to the block, and an alert announces it.
  - The seat isn't saved.
- **No answer while the question shows.** The dialog checks first, shows the error under the question (RadioGroup gains `error`, linked with aria-describedby and aria-invalid) and focuses the first answer. The API backstop is 400, "Choose whether you bought a seat in DAT."
- **Paid would go above 1,000** → 400, "Paid seats must be between 0 and 1,000. Correct them in the Accounts register." PaidSeatsDto takes the same message.
- **Everything the seat routes refuse today** still applies. An answer never lets a refused change through.

### Kept, and never kept
- **Kept:** load_board_accounts."paidSeats" for DAT, as today; Truckstop accounts keep none. Each change writes a list_events UPDATED row for the account with: fields paidSeats; the numbers before and after; why (SEAT_ADDED for Yes, bought one, or EDITED); and the seat's id. **(Default, confirm)**
  - Section 67 and admin.md said list_events hold field names, never values. A seat count isn't a price or personal data.
  - If approved, admin.md gets an exception line for this one field.
- **Not stored:** a "No" answer. Over shows it.
- **Never kept:** prices, invoices or anything sent to DAT or Truckstop. The workspace still never signs in to a load board.

### Messages and alerts
None. Over stays in the register's Needs attention, as today. Free is shown as information, never a flag.

### Migration and rollback
None: paidSeats and list_events exist, and the CHECKs already allow LOAD_BOARD_ACCOUNT UPDATED. Billing comes from the provider, so no column is added. The new metadata keys are additive.

### During the deploy
- **Order:** the API first, then the web. No quiet time is needed.
- **Older web:** it sends no `paidSeat`, and the save goes through as today.
- **Older API:** it sends no `paidSeat` on the details, so the new web shows no block and sends no field. An older API would refuse the unknown field with 400 (forbidNonWhitelisted).
- **Tests:** a missing field, a field with no answer where one applies, and an answer the API no longer expects.

### Live demo
- Northwind DAT: 9 of 11 (2 free).
- Lakeside DAT: 7 of 7 (Full).
- Bluebird DAT: 12 of 11 (Over by 1).
- Cedar DAT: paid not recorded.
- Northwind Truckstop: billed per seat.
- Casey Hart's removal shows the "frees a seat" line.
- Seat requests: an add on a full DAT account, an add with a free seat, a move between DAT accounts and an end on Truckstop.
- A DAT account's Paid seats card.

### Not included
- Reading DAT or Truckstop to know the real subscription: there is no authorized integration.
- Asking whether a DAT seat was cancelled when one ends: seats go back to the pool, and cancelling seats is a rare invoice change done with Edit.
- A paid number for Truckstop.
- Prices, invoices and renewal dates.
- Alerts for free seats.
- Asking dispatch managers or team leads.
- Changing the seat rules of sections 33, 48 and 84.

### Slices
1. **The rule, the register and History** (about 1 day). This changes no dialog.
   - The shared rule in load-boards/seats.ts, used by the register's "used".
   - `changePaidSeats`, used by the register's Edit (with the lock change and before and after in History).
   - The register's "7 of 7" with Full, free and Over for DAT, Billed per seat for Truckstop (no Edit), the account name linked to Lists, and the built Who list kept.
   - The Paid seats card on a DAT account in Lists, for IT and administrators only.
   - Demo records and tests, including the parity test (the register's used and the frees or takes rule over one fixture).
2. **IT's daily places** (1–2 days).
   - The blocks and the contract on IT tasks › Load board seat (add, move, end) and on a removal's Record ended in DAT.
   - RadioGroup's error.
   - The lock order and its concurrency tests (two adds to a full account; crossing moves).
3. **The rest** (about 1 day). An administrator's Add, Move and End seat, and setup's Update.

### Questions only the user can answer
1. Does a suspended DAT user still take a seat? The default counts it as used.
2. Is every DAT account a fixed pool, and every Truckstop account per seat? The default sets billing by provider.
