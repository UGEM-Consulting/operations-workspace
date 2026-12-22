
## 67. IT and admin for a one-person department — drawn Dec 9, 2026, revised after review Dec 9, decisions made Dec 9 (the suggested defaults), waiting for approval to build

One person does all IT work and is the only administrator. The alert gaps were fixed straight away (branch claude/admin-it-ce52f9, not merged): IT's alerts reach every IT specialist, else every administrator; company account requests alert IT; removals past their day are counted to IT each business morning and to every GM once one is a full day overdue; the IT sidebar count matches Open. These screens are the larger improvements, for approval before building.

**1. Admin and IT home** (AdminItHomeScreen, AdminItHomePhoneScreen)
1. One list, Needs you, most urgent first: overdue removals (and setups past their target), IT work due today, blocked tasks, Telegram or email that failed or is stuck, security problems (lockouts, and people required to use two-step verification who haven't set it up, shown as not having signed in since it became required, since they can't sign in without it; not those it's optional for). Each row opens what it names.
2. Four tiles: Overdue, Due today, Blocked, Alerts not delivered. The usual Onboarding, Dispatch and IT cards stay beside the list.
3. On a phone: two tiles across, then Needs you.

**2. Due dates on every IT task** (ItTasksDueScreen, ItTasksDuePhoneScreen)
1. Every IT task gets a due date: removal, its last day (or the day access removal was asked for); setup, the day before the new hire's first day when recorded at approval, else 3 business days after approval; company account requests 3 business days; team lead sign-ins 1; load board seats 2; leave, the first day away or the day back. The targets are proposals for the user to confirm and live in Settings › IT targets.
2. The due rule is the one Reports › IT already uses to decide on time, so both agree. Business days skip US federal holidays (decided Dec 9; the overdue count and IT targets both use the same list).
3. Overdue from the day after (US Eastern): a red badge, first in the list, an Overdue tab and tile. A Why this date column says where each date comes from.
4. Needs a new optional "first day" at approval; everything else is derived.

**3. System health** (SystemHealthScreen, SystemHealthRetryScreen, SystemHealthPhoneScreen; administrators only)
1. Messages not delivered across every outbox (staff alerts, applicant updates, Telegram groups, Safety reminders, announcements): what, which outbox, to whom (a role or a group, never an address), why (the safe failure code) and when. Never message text, which isn't kept.
2. Try again never sends from the page. A row can be put back in its outbox once; it then gets its normal 5 tries, and the recipient is checked again when it goes. An applicant update is offered only while the application is still in the state the message describes, and within 7 days. Offered for staff alerts, applicant decision updates and setup complete; never for announcements (one may have landed), Safety reminders (a new reminder makes a new renewal link that replaces the driver's) or a group the bot was removed from.
3. Telegram reading status (last successful read), each background job's last run, file storage, database version and latest migration, email and bot set up, Claude's use.
4. The database version, migration and storage show only on this administrator page; the public health endpoint stays free of versions and implementation details.
5. Needs new recording: job last-run times and the last successful Telegram read are only logged today (one small table, counts only); retry is a new administrator-only route per outbox.

**4. Security** (SecurityScreen, SecurityUnlockScreen, SecurityPhoneScreen, StaffAccountsSearchScreen; administrators)
1. People: each person's two-step method, trusted devices with Forget, last sign-in (a new column written at sign-in).
2. Events: the staff security history already recorded in staff_security_events and never shown (what happened, account, who did it; never codes or passwords).
3. Lockouts with Unlock (new: today a lockout ends only by waiting or a full two-step reset). It needs a confirmation, rechecks that the actor is an active administrator, records a security event naming who unlocked whom, and is never offered for your own account. Nothing shows or resets codes. Unlocking clears this lock only: the count of locks stays, so the next lock still lasts an hour (unlocking never weakens the lockout). As the only administrator, if you are locked out nobody can unlock you: wait until the lock ends (at most an hour). Recovery codes are for a lost authenticator; the lock refuses them too (corrected Dec 22, 2026).
4. Staff accounts gains search, a role filter and Last sign-in.

**5. Accounts register** (AccountsRegisterScreen, AccountsRegisterPaidScreen, AccountsRegisterPhoneScreen)
1. Every company email, RingCentral number and load board seat with its holder, read live from what is recorded (setups, managers' records, accounts at other companies, shared accounts, seats).
2. Flags: still open for someone who left, no owner, and more sign-ins used than paid. Used is counted by sign-in, as providers bill (people sharing one sign-in count once). Record holder offers Company mailbox, no person (dispatch.desk@ and the like), which stops the flag.
3. IT and administrators only, since it lists load board sign-ins and a sign-in can be a personal email. Dispatch managers and the GM keep what they see today on each dispatcher's page, sign-ins hidden.
4. Paid seats: one number per load board account typed in by IT from the invoice; never prices.
5. Export leaves out load board sign-ins, as the Dispatchers export does.

**6. Cover when IT is away** (CoverWhenAwayScreen; under Settings › IT)
1. Shows what was built Dec 9: IT's alerts reach every IT specialist, else every administrator; removals past their day remind IT each business morning; every GM gets a daily count once a removal is a full day overdue.
2. Decided by the user Dec 9: an emergency administrator account, never used day to day, its password sealed and its own authenticator kept with it; the page shows when it last signed in and each sign-in alerts you. Today you are the only administrator: if you are away or lose your authenticator and recovery codes, nobody can manage staff accounts, unlock anyone or change settings. The user creates it themselves in Staff accounts (an ordinary administrator, with an authenticator and recovery codes kept sealed with the password); what is built is the Emergency administrator card (last sign-in), an alert to the other administrator on each of its sign-ins (a new Telegram message kind, added to AGENTS.md's list of allowed messages when built), and a mark on the account so everyday work skips it: it is never offered as a responsible manager, a hand-over target or an invitation's manager, and gets no bell notices or IT alerts.
3. Not now (decided Dec 9): a backup for IT, one staff member who may work IT checklists (and gets IT's alerts) while switched on, and sees the checked IT guides (section 68). Staff accounts and passwords stay with administrators.
4. The alert fixes this relies on are on branch claude/admin-it-ce52f9, not merged yet.

**7. Settings** (SettingsGroupedScreen, SettingsGroupedPhoneScreen)
1. Grouped: Security (two-step policy), Messages (Telegram, Claude), IT (targets, new), Records (Keeping records), each saying what it changes.
2. Decided Dec 9: require two-step verification for all staff in production (the existing policy switch, ALL_STAFF) (real personal data; email codes and trusted devices keep it light).

**Decided Dec 9 (the user chose the suggested defaults):** due-date targets as proposed (setup the day before a recorded first day, else 3 business days after approval; account requests 3; team lead sign-ins 1; load board seats 2); business days skip US federal holidays; an emergency administrator, yes; a backup for IT, not now (the GM escalation and the emergency administrator cover absences); two-step verification required for all staff in production.
