# Section 85 design review (RingCentral, read-only checks first), Dec 21, 2026

**Panel:**
- The four reviewers every design gets: review-ux, review-accessibility, review-wording and review-architect.
- Three more for this section: review-privacy and review-security (an outside service and a stored credential) and review-database (new tables and a reading job).
- Judge: review-judge, twice: the first pass, then a check of the fixes.
- Screens rendered at 1920, 1366 and 390px from the Design System preview.

**Verdict:** no Blockers. All 16 Should fix items are fixed in the screens and the rules sheet. The fixes check found two only partly fixed (the 390px Compare page and the register header); both were then fixed.

## Should fix, and what changed
1. **Staging copying real staff** (privacy): option (c), a second JWT on the real account, is now marked not allowed. A paid Developer plan account holds fictional people only.
2. **The Risk column** (privacy, security): A now says a leaked credential could read contact details, and possibly forwarding numbers and emergency addresses, unless the role blocks them. That is checked in slice 1. B now says Edit Extensions can also change a user's name and email, and with them the password reset.
3. **Received versus kept** (privacy): RingCentral's extension list has no field selection. The sheet now requires a named allowlist pick and a no-trace test. The copy is emptied when the checks go off, when the credential is removed, and after 30 days without a good read. Marks go with it, and Keeping records gets a line.
4. **Reuse** (architect, database): the sheet now names one `accountHolders()` taken from the Accounts register, the existing `phoneKey` (RingCentral sends 11-digit E.164 numbers; records hold 10 digits), and one `stepVerdict()` shared with Google.
5. **Lease and lock** (database): the read gets a readingUntil lease, its own advisory lock, DELETE (never TRUNCATE) and readAt set from when the listing starts, as Google's read does.
6. **Security event** (security): RC_SETTINGS_CHANGED. B's switch asks for the administrator's code, recorded for B's own sheet.
7. **Row actions** (ux): Edit recorded details isn't allowed for IT, so each row now offers one button it can use and a ⋯ menu with Mark as known. Add to someone's record is gone.
8. **States** (ux, wording): drawn as RcSettingsScreen (not configured), RcSettingsRefusedScreen (with its Overview words) and RcCompareStatesScreen.
9. **Phone Compare** (accessibility): one phone design, RcComparePhoneScreen, with a Show select, search, and cards that keep the badge on its own line. The table is marked as the computer layout. The phone tiles stack in one column.
10. **Use these** (ux, accessibility): the Status stays as it was. The refusal is drawn (RcSetupFillRefusedScreen). The button's accessible name starts with its visible words.
11. **Focus and announcements** (accessibility): one `role="status"` line, and where focus goes after each action.
12. **Header button** (ux, wording): Check Google and RingCentral now, which replaces "Check again".
13. **Company line** (wording): a number is a company line and an email a company mailbox, in the register and on both compare pages.
14. **Untrue copy** (wording): the tile hint, the read-only claim, status codes in refusals, a guide that doesn't exist, "calls still reach Casey", and the Disable dialog's wording.
15. **Register entry** (ux): RcRegisterHeaderScreen shows both outline links. The page is called a page throughout.
16. **Slices** (architect): slice 2 is split into checklist lines (2) and the compare page with Use these (3).

## Taken up from Later
- Option 0, a quarterly check by hand (architect).
- No Danger zone for B until it is approved (ux, architect).
- One account shown directly, with no list until option D (ux).
- The emergency administrator and View only rows in the roles table (security).
- The one-person read reused for 5 minutes, a limit on Test connection, and the token in memory only (security, database).
- rc_known's columns and the rollback's refusal written out (database).

## Left for the user (judgement calls)
- **The hourly read, or a read on demand** (architect): reading only when a page opens would drop a job, but IT's Needs you count would then be stale. Recommendation: keep the hourly read, as Google does.
- **Mark as known in A, or later** (architect): leaving it out removes a table and the rollback refusal, but a released number could never leave Needs a look. Recommendation: keep it, as Google has it.

## Later
These stay on the review log's Later list:
- the expiring-JWT reminder is not drawn;
- Not known any more is not drawn;
- the phone's short button names;
- phone tile labels crowding the StatCard arrow (also on Google's phone screen).
