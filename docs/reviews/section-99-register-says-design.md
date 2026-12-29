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

## All groups (Dec 29, 2026): the wider design
The user asked for all nine improvements, and what "Record as closed" means. Reviewed by UX, accessibility, wording, architect, security and privacy. No Blockers. 36 Should fix (many the same point), all accepted and fixed:

| Points | Finding | Fix |
|---|---|---|
| ux-9, wording-5 | The person's window showed "Still on" without the row's advice | Each account carries its row's advice, with Show in Needs attention |
| ux-10, architect-13 | Confirm it's off closed a whole record while half of it was on | Not offered until the other half is off; the row says so |
| ux-11, wording-1 | Who can undo it, and where, wasn't said | The window and the row name Open again on the person's page |
| wording-2, wording-3, wording-4 | One act had three names; the undo window was untrue under Still on | "Confirmed off by"; "Closed on Noa's page"; two texts for undoing |
| architect-11 | An account that is off still held its email and blocked archiving its MC | New: Close the record |
| architect-12 | A leaver's email not in Google stayed a difference on the compare page | A difference only while someone here uses it |
| security-8 | A number that is off could hide a RingCentral user that is on | The leaver's own user is looked for too |
| security-9 | An "off" read could be older than their leaving | "Off" needs a read after they left and after the last setup or restore |
| security-10 | Green could rest on an old read | Amber: "Nothing flagged, but not everything was read" |
| security-11, architect-15, wording-6 | "Turned off by IT" while a read said it was on | It goes to Still on |
| security-12, privacy-4 | The code in the compare link could be worked back to a number | No code: the link opens the company and the list |
| architect-14 | "Replaced" could flag a number someone else uses now | Defined by who has it as their main one, and no open setup or move |
| architect-16 | RingCentral's copy ends after 30 days | Said in the rules and default 1; the window for turning checks off gives the count |
| architect-17 | The route's place, and slices too large | The new module takes the route over; 8 slices |
| ux-12, wording-8 | A person's company, and empty words | Defined; the alert ends "In all companies." |
| ux-13, accessibility-4 | Missing window states | Drawn; it opens with what the page has, so there is no wait |
| ux-14, accessibility-1 | Five tabs were cut off on a tablet | The Show list below 1100px |
| accessibility-2, accessibility-3 | Small names on a phone; focus and spoken counts | 40px; focus on Company; the status line |
| wording-7 | "Something missing" was close to "Missing details" | "No email or number" |
| wording-9 | The advice didn't allow for accounts still in use | "unless its row says people here still use it" |
| privacy-1 | Search could list every former employee | Only people with something on the register; searched in the browser |
| privacy-2 | "Never a personal email" wasn't true of load board sign-ins | Said plainly, and in default 7 |
| privacy-3 | The list of what the API answers was incomplete; "On leave" was new to IT | Listed by name; On leave taken out |

Later points taken too: the badge's words, the CSV's limits, the warning on Record as company mailbox, one label for Who. Left for the user: whether the People tab is worth it beside the person's window and Dispatchers (the architect's Later point). It is a slice of its own, so it can be left out.

### Pass 2 on the fixes (all groups)
Security, the architect and the judge. No Blockers. Nine new Should fix, seven different points, all fixed; these last fixes were checked by the design session only (a third pass is for Blockers):
- security-14, architect-18: Close the record was offered while the other half couldn't be checked. Now only when everything on the record reads as off, and the API refuses otherwise.
- security-13, architect-20: some red rows had nothing to open on the compare pages, and home missed them. Both added.
- security-15: turning checks off could turn an account that was on into "Off". It goes to Check by hand.
- architect-19: a leaver's email passed to someone here could blame that person's phone user. Those emails are left out.
- judge: the sample people contradicted each other between screens; Show in Needs attention could lead to a row a filter hides; "no new action" was untrue. Fixed.

### Added after the reviews (Dec 29): accounts that aren't in the workspace
The user asked for a message when an account's holder isn't in the workspace. A card below the lists, the same words in the search, and former office staff still active in Google by name. Read against the compare rules in google.service.ts and ringcentral-compare.ts and checked at 1366 and 390px by the design session only; the reviewers haven't seen it.
