# Section 92 slice 4: code review (Dec 23, 2026)

Range 7bb55657..532a411d. Reviewers: engineer, architect, security, privacy, database, tests, UX, accessibility, wording; then the judge. They read the code and screenshots and ran nothing. Security found nothing.

VERDICT: Ready to merge after the Should fix items.

BLOCKERS
None.

SHOULD FIX (all fixed)
1. [deploy-overlap] Production has none of section 92, so its Security page would have failed until the new API was live (engineer, architect, database, tests). The page now opens on an older API, says the workspace is being updated and offers only Open in Staff accounts; Unlock from an old page says to reload; the sheet and docs/areas/it.md say API first for the release to main.
2. [missing-state] Reset password in Staff accounts said "Your entries are kept" after a lost answer, and had no Reload when a code had become needed (UX, wording, accessibility, engineer). It says "We don’t know if it worked" with Reset again, reads the list again when closed, and offers Reload there and in the editor.
3. [missing-state] "Replace it in Account security" did nothing over the editor, whose Discard question was hidden behind the dialog (UX, accessibility). It opens in a new tab and says so, and so does "Secure account in Security".
4. [wording] The Telegram line promised a message that a change could keep from everyone, and gave the emergency account advice that can't help it (privacy, engineer, wording, UX).
5. [wording] Unlink Google answered "Not Found" when nothing was linked any more (wording, engineer). It is 409 NOT_LINKED with Reload, and a lost answer says so.
6. [wording] "What changes" left out the name, the departments they may also view and the dispatcher record (wording).
7. [accessibility] Dialogs opened on the code field, past what they say (accessibility). They open on the title.
8. [accessibility] Enter in the code field did nothing in five dialogs (UX, accessibility).
9. [accessibility] A wrong code only selected the field, which not every browser treats as focus (accessibility). Checked in Edge, not in Safari.
10. [design-mismatch] The code box wasn't the approved one (UX). It uses the sign-in page's spaced digits.

LATER
- Fixed with the above: tests for the emergency administrator with its own code, Telegram off, and no group message (tests); a comment where the API decides when a code is needed (architect); ADMIN_CHANGED in docs/areas/telegram.md (architect); the hint on your own account (wording).
- Left: useAdministratorCode's decisions have no test of their own (tests); once slice 4 is on main, administratorsTold becomes required and Security's "being updated" line, readOnly in locks.tsx and the two .catch fallbacks in api-schemas.ts go (architect); MfaService finds NotificationsService through ModuleRef in two places (architect).

DROPPED: more words after a lost answer when adding (the editor's Password box covers it); a short code announced by Enter (the shared field's behaviour everywhere); light mode (no new colours).

## Fix check (Dec 23, 2026, commit e7b60979)
Engineer, architect, database, privacy, UX, accessibility and wording: every finding fixed, nothing broken, so no judge pass and no third pass. New Later items, fixed: the Telegram-off advice on Security (wording, UX), "Nobody gets a message" when the new administrator does (engineer, wording), one shared CODE_NEEDED check (architect). Left: in Reset two-step, Enter without the tick does nothing and doesn't say why (UX).

## Not drawn
Making an existing person an administrator, changing your own email, the open-records line, the lost answer in Staff accounts and the "being updated" line follow the approved screens' patterns; see "Added while building slice 4" in the sheet.

## Testing Section 92, slice 4 (Administrators) on staging

**Before you start:** use fictional accounts, never the shared staging ones. You need your own authenticator app, and Telegram connected in Account security.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | You | Staff accounts › Add staff member: a fictional person as System administrator, Create account | A second dialog with what is added, and your authenticator code | Computer |
| 2 | You | Type 000000, press Enter | "That code didn’t work"; what you typed is kept | Computer |
| 3 | You | Type the right code, press Enter | Their first password, once, and a Telegram message that names nobody | Computer and Telegram |
| 4 | You | Within 30 seconds, Edit them, change the email, use the same code | Refused: each code works once. The next one works | Computer |
| 5 | You | Change only their last name | Saved with no code and no message | Computer |
| 6 | You | Admin › Security › their row › Sign out everywhere | Your code is asked, and the message comes | Phone |
| 7 | You | Secure account on them, then on someone who isn’t an administrator | A code for the first only | Computer |
| 8 | You | Edit the fictional administrator to Dispatch manager and tick Safety | "What changes" lists both, and says other administrators get a message, if there are any | Computer |
| 9 | You | Turn the fictional account off | No code is asked: they are no administrator any more | Computer |

**Result (Dec 23, 2026, run by Claude with new fictional administrators, all turned off afterwards):** all 9 steps passed on staging's pages. Also checked: the API refuses each change with no code; a signed-in administrator is signed out by Sign out everywhere and keeps their password; Secure account ends the old password and its new one works; turning off someone who still is an administrator needs a code. Not checked: the text of the Telegram messages (the user's), the lock after 6 wrong codes (it would lock the shared staging administrator; the API suite covers it), Safari.

**Staging visual check (Dec 23, 2026, 10:22–10:45 PM, every role, 274 page loads):** nothing new; the 3 problems it found are the 3 already in the baseline.
