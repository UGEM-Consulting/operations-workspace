
## 67. IT and admin for a one-person department — drawn Dec 9, 2026, waiting for approval

One person does all IT work and is the only administrator. The alert gaps were fixed straight away (branch claude/admin-it-ce52f9, not merged): IT's alerts reach every IT specialist, else every administrator; company account requests alert IT; removals past their day are counted to IT each business morning and to every GM once one is a full day overdue; the IT sidebar count matches Open. These screens are the larger improvements, for approval before building.

**1. Admin and IT home** (AdminItHomeScreen, AdminItHomePhoneScreen)
1. One list, Needs you, most urgent first: overdue removals (and setups past their target), IT work due today, blocked tasks, Telegram or email that failed or is stuck, security problems (lockouts, staff without two-step verification). Each row opens what it names.
2. Four tiles: Overdue, Due today, Blocked, Alerts not delivered. The usual Onboarding, Dispatch and IT cards stay beside the list.
3. On a phone: two tiles across, then Needs you.

**2. Due dates on every IT task** (ItTasksDueScreen, ItTasksDuePhoneScreen)
1. Every IT task gets a due date: removal, its last day (or the day access removal was asked for); setup, the day before the new hire's first day when recorded at approval, else 3 business days after approval; company account requests 3 business days; team lead sign-ins 1; load board seats 2; leave, the first day away or the day back. The targets are proposals for the user to confirm and live in Settings › IT targets.
2. Overdue from the day after (US Eastern): a red badge, first in the list, an Overdue tab and tile. A Why this date column says where each date comes from.
3. Needs a new optional "first day" at approval; everything else is derived.

**3. System health** (SystemHealthScreen, SystemHealthRetryScreen, SystemHealthPhoneScreen; administrators only)
1. Messages not delivered across every outbox (staff alerts, applicant updates, Telegram groups, Safety reminders, announcements): what, which outbox, to whom (a role or a group, never an address), why (the safe failure code) and when. Never message text, which isn't kept.
2. Try again only where sending twice can't harm (a failed email or staff alert never delivered goes back once, recipients checked again when sent). An announcement that may have landed, or a group the bot left, is never re-sent; the button says what to do instead.
3. Telegram reading status (last successful read), each background job's last run, file storage, database version and latest migration, email and bot set up, Claude's use.
4. Needs new recording: job last-run times and the last successful Telegram read are only logged today (one small table, counts only); retry is a new administrator-only route per outbox.

**4. Security** (SecurityScreen, SecurityUnlockScreen, SecurityPhoneScreen, StaffAccountsSearchScreen; administrators)
1. People: each person's two-step method, trusted devices with Forget, last sign-in (a new column written at sign-in).
2. Events: the staff security history already recorded in staff_security_events and never shown (what happened, account, who did it; never codes or passwords).
3. Lockouts with Unlock (after confirming with the person; recorded as who unlocked). Nothing shows or resets codes.
4. Staff accounts gains search, a role filter and Last sign-in.

**5. Accounts register** (AccountsRegisterScreen, AccountsRegisterPaidScreen, AccountsRegisterPhoneScreen)
1. Every company email, RingCentral number and load board seat with its holder, read live from what is recorded (setups, managers' records, accounts at other companies, shared accounts, seats).
2. Flags: still open for someone who left, no owner, more seats used than paid.
3. Paid seats: one number per load board account typed in by IT from the invoice; never prices.

**6. Cover when IT is away** (CoverWhenAwayScreen)
1. Shows what was built Dec 9: IT's alerts reach every IT specialist, else every administrator; removals past their day remind IT each business morning; every GM gets a daily count once a removal is a full day overdue.
2. Optional, needs the user's decision: a backup for IT, one staff member who may work IT checklists (and gets IT's alerts) while switched on. Staff accounts and passwords stay with administrators.

**7. Settings** (SettingsGroupedScreen, SettingsGroupedPhoneScreen)
1. Grouped: Security (two-step policy), Messages (Telegram, Claude), IT (targets, new), Records (Keeping records), each saying what it changes.
2. Recommendation for the user: require two-step verification for all staff in production (real personal data; email codes and trusted devices keep it light).
