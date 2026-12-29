# Section 99, Accounts register, what Google and RingCentral say: design review (Dec 29, 2026)

Rules sheet: docs/workflow/sheets/section-99-register-says.md. Screens: Design System section 99 (9 RegisterSays*Screen; source docs/register-says/pages110.cjs). Nothing is built.

## Pass 1
- **Reviewers:** UX, accessibility, wording, architect and security. No privacy reviewer: nothing new goes to Claude, email or Telegram, and the roles already see these reads. No database reviewer: no migration.
- **No Blockers, 17 Should fix and 4 Later** after the judge joined the repeats and dropped four. All 17 are fixed. The ones that changed the rules:
  1. "Not in RingCentral" looked the same as "can't check". It now needs a good read of the right MC's account.
  2. An address that is another name of the leaver's own renamed account could have been called off. It stays under Still on.
  3. The home page left out accounts an open removal lists, though it doesn't show every open removal. They are counted.
  4. Record as closed was the main button on an account that is still on, and hid it. The main button is now the compare page.
  5. The compare pages and the register had no shared answer. One function per service gives it, as a slice of its own.

## Pass 2: each reviewer checked the fixes
- **No Blockers, so no third pass.** 8 new Should fix, caused by the fixes, all corrected afterwards. The author checked these, not another reviewer:
  1. An account the leaver shared with people here still counts as on; its row says to change the password, not turn it off.
  2. Someone who moved from dispatch to the office keeps their email; it is never listed as "turn it off".
  3. Compared with Google keeps the last good read when a key is refused, so it agrees with the register.
  4. The emergency administrator gets an alert when only a leaver's number is open.
  5. The link from a row marked as known opens the tab that holds it.
  6. Record as closed has words for a number on someone else's user, a staff sign-in and a number with no user.
  7. The blue alert no longer says "off" about an account that is someone else's now.
  8. The badge wraps on a narrow window (checked at 683px).
- Screens looked at in 1920, 1366, 768, 683 and 390px, and in dark at 1366px.

## Left for the user
The five defaults at the end of the rules sheet. Numbers 4 and 5 came from the judge:
- **4, the home page:** count accounts an open removal lists too (one person can show twice), or leave them out while that removal is on the page. Recommended: count them.
- **5, the line from Google or RingCentral:** on leavers' rows only, or on everyone's. Recommended: leavers only, as the compare pages cover the rest.
