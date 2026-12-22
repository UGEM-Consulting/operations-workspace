# Section 86, Paid seats follow the seats: design review (Dec 21, 2026)

Rules sheet: docs/workflow/sheets/section-86-paid-seats.md. Screens: Design System section 86 (14 PaidSeats*Screen; source copy docs/paid-seats/pages97.cjs).

## Pass 1
- **Reviewers:**
  - always: UX, accessibility, wording and architect;
  - database: the sheet touches the seat routes, locks and the deploy overlap;
  - not privacy or security: nothing goes outside, and no roles or routes are added.
- **Judge:** no Blockers. 12 Should fix and 3 Later.
- **The Should fix findings, all fixed:**
  - One counting rule for used and for frees or takes a seat (it was two rules on dev).
  - The API decides again under the lock, and one function writes paid.
  - Ending a seat on an account that is already over.
  - Lock order on load_board_accounts.
  - Paid lowered twice for a seat already ended.
  - Missing answer versus no answer during the deploy.
  - The one-click request cards and the dialogs that weren't drawn.
  - The no-answer state and focus.
  - Built pages redrawn (History, Who, Move, the request card).
  - Paid numbers reaching dispatch managers and the GM on Lists.
  - Wording.
  - One slice was too big (now three slices).

## The user's word between the passes
DAT is a fixed number of seats that users are assigned to. Truckstop bills per user, through a request to Truckstop for each add or remove.
- So ending a DAT seat returns it to the pool and asks nothing. Adding uses a free seat, and only adding with none free asks "did you buy another seat?".
- Truckstop keeps no paid number: a reminder to ask Truckstop only.
- This made the cancel question and its findings moot (the "kept for someone new" wording, the double decrease, ending when over).

## Pass 2: the fixes, with UX and accessibility, wording, and database and architect
- **Every pass-1 Should fix:** fixed or moot.
- **New, all fixed:**
  - History showed a cancel-on-end entry that can no longer happen, and numbers that disagreed with the register.
  - A note to reviewers drawn as page text.
  - Two wordings for one line.
  - The over line was wrong when an account is over by 2.
  - The "Who else uses this sign-in" line stays on section 84's rule, or two leavers sharing a sign-in would never be recorded.
  - Refuse only when the buy question now applies and wasn't answered, never for a stale line.
  - The lock order now matches the code.
  - Truckstop accounts with paid already recorded: kept and ignored.
  - The History numbers exception is now the user's question 3.
- **No Blockers,** so no third pass.

## Judgement calls for the user
1. **A suspended DAT user** still counts as using a seat (default). The alternative is that suspending frees a seat.
2. **Billing by provider** (DAT fixed, Truckstop per seat) (default). The alternative is a per-account setting, which needs a migration.
3. **History keeps the numbers** before and after (default). The alternative is the field name only, as section 67 does.

## Later
- Ask only when a seat ends, and add the buy question later. This is moot now: the buy question is the only one.
- Some built lines (End seat's "They no longer use this account…") are kept in the build even where the drawing is short.
- The over-1,000 words in the register's own Edit dialog could read "Enter a number from 0 to 1,000."

## After the review: the buy question removed (the user, Dec 21)
The company can't buy DAT seats without first getting DAT's approval, so "Did you buy another seat?" was removed.
- **Adding to a full DAT account** now shows a warning line, and the save goes through. The register shows Over until a seat is ended or paid is changed with Edit.
- **Nothing is ever asked.** That removes the `paidSeat` save field, the 409 PAID_SEAT_CHANGED, the no-answer state, RadioGroup's error and the account locks. These findings are now moot:
  - stale-version;
  - lock order;
  - missing vs null answer;
  - the no-answer state and focus;
  - the one-click 409.
- **What remains:**
  - the shared counting rule;
  - one-line blocks, with the built words kept;
  - the register's Full, free and Over;
  - History before and after on Edit;
  - Truckstop's old paid numbers ignored.
- **Slices:** two (about 1 day each).
- **No new review pass:** the change only removes a question. There's no new rule, route or write.

## Dec 22: the word "paid" dropped (the user)
Pages say "seats": "7 of 7 seats used · Full". Screens are now SeatCount*Screen, and the section is "Seats used and free". Wording only.
