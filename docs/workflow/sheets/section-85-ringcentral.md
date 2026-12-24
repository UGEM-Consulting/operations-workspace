## Section 85: RingCentral, read-only checks first (drawn Dec 21, 2026; revised after its design review the same day; option A with C approved by the user Dec 21, 2026, starting with the main company's account)

> **Dec 24, 2026: the main company's account was removed from the workspace** (the user: only MCs have RingCentral). Where this sheet speaks of the main company's account, its settings, page, routes or row, that part no longer exists; see docs/areas/ringcentral.md.

**Why:** the user asked on Dec 21, 2026: "can we integrate RingCentral as well?"

Today RingCentral is recorded by hand: the number and extension sit on the Accounts card, and IT's checklist steps ask IT to set up, disable or re-enable the user in the Admin Portal. Nobody sees when the records and RingCentral drift apart, for example a leaver who is still enabled, a typo, or a number on the wrong user.

This follows Google's path (sections 71, 75 and 83): read first, then buttons, then more accounts, each approved on its own. **Approved Dec 21, 2026: option A with C**, for the main company's account first, with the defaults in this sheet (hourly read, Mark as known, staging with listed test users only). AGENTS.md now authorizes it. B and D each need their own word later. Screens: Design System section 85 (RcOptionsScreen and 17 more). Review: docs/reviews/section-85-ringcentral-design.md.

### The options (RcOptionsScreen)
| | What IT gets | Reads and keeps | Risk | Effort |
|---|---|---|---|---|
| **0. Nothing new** | IT compares RingCentral's user list with the Accounts register by hand each quarter | Nothing | No credential; drift is found weeks late | None |
| **A. Read-only checks** (recommended first) | A line under each RingCentral step, and the Compared with RingCentral page | Receives each user's contact details. Keeps only name, email, extension, status and direct numbers; the latest read only | Changes nothing. A leaked credential could read every user's contact details, and maybe forwarding numbers and emergency addresses, unless the role blocks them | 3 slices, about 5 days |
| **B. Disable and Enable** | One click on removals, rehires and undos | As A, plus each press's result | Medium to high: Edit Extensions also lets a leaked credential change a user's name and email, and so their password reset | 1 slice, 2 days |
| **C. Fill in from RingCentral** | Use these on a setup: the number and extension from RingCentral; IT saves | Nothing more | Low | Half a day, in A's slice 3 |
| **D. Other MCs' accounts** | A (and B) for each MC with its own RingCentral account | Each JWT encrypted in the database | One credential per account | 1–2 slices |

Before choosing A over 0, check how many setups and removals happen each month (Reports › IT).

### How it connects (RingCentral's developer guide, checked Dec 21, 2026)
- **The app:** a private, server-only app with JWT auth, made in the company's own developer console. A private app accepts credentials from its own account only. RingCentral retired app "graduation" in March 2024, so production credentials come at once.
- **Whose rights it uses:** the app acts as the user who made the JWT, and a permission works only if that user's role has it too. So the JWT is made by a dedicated **integration user**, "UGEM Workspace", with no number and a **custom role, "Workspace read"**, that can only view users. It is never a Super Admin.
- **The JWT:** limited to this one app, with an expiry date, because a JWT never expires unless one is set. Overview reminds administrators 14 days before it expires.
- **Permissions:** A asks for **Read Accounts** only. B adds Edit Extensions, which RingCentral may review. Edit Accounts (creating users), RoleManagement and EditUserCredentials (passwords) are never asked for.
- **Calls:**
  - Users: `GET /restapi/v1.0/account/~/extension?type=User` (Medium group, 40 a minute; up to 1,000 per page).
  - Numbers: `GET /restapi/v2/accounts/~/phone-numbers` (Heavy group, 10 a minute). Only `DirectNumber` rows on users and company numbers are kept; forwarded numbers are dropped.
  - A full read is about 3 requests.
- **Tokens:** an access token lasts about an hour. It is kept in memory only, never in the database, and renewal is single-flight per process. The Auth limit is 5 a minute.
- **Limits and timeouts:** every call has a 10-second timeout with TLS verified. A 429 honours Retry-After and keeps the last read.
- **Main company credential:** RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET and RINGCENTRAL_JWT, in Render's secret settings only. validateEnvironment refuses a partial set. Outside production, RINGCENTRAL_API_BASE may only point at a localhost fake; production uses https://platform.ringcentral.com.
- **Code:** a new module, `apps/api/src/modules/ringcentral` (client, read, lines, compare). Its routes sit under `ringcentral/`, never under `settings/` or `staff/`, so the emergency administrator's write exceptions never reach them.

### Reuse, not copies
- **Who holds a number here:** the Accounts register's rule. The lines use section 35's `accountOwners()` (slice 2). Slice 3's compare calls AccountsRegisterService's own `register()` (built that way instead of a separate `accountHolders()`, so there is one rule and no second query). Its sources are records, setups, accounts at other companies, shared and handed-over numbers, the "removed" rule and company_mailboxes.
- **Phone key:** every comparison and `rc_numbers.numberKey` use the existing `phoneKey`/`phoneSqlOf` from onboarding/already-here.ts. That is digits only, without a leading 1, so it matches RingCentral's E.164 numbers.
- **Line verdict:** slice 2 moves Google's inline MATCHES / DIFFERS / INFO rule (google.service forChecklist) into one exported `stepVerdict()`, used by both Google and RingCentral.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the lines on setup, removal, restore and leave checklists; the Compared with RingCentral page; Use these | Check Google and RingCentral now, Read RingCentral now, Mark as known, Not known any more, Record as company line |
| System administrator | the same, plus Settings › RingCentral | the same, plus the switch and Test connection |
| Emergency administrator | Settings › RingCentral; the lines | the switch and Test connection only; no buttons on checklists or the compare page |
| GM | the lines on checklists | nothing (no check button, no Use these, no compare page) |

Everyone else gets nothing, View only included. The compare and line routes answer 403; the settings routes answer 404, as Google's do.

**Fixing a row:** the record is corrected where it lives today.
- IT uses Open setup or Open removal on an open checklist, through IT's contact route.
- Otherwise Open their page: the person's manager (or an administrator) uses Edit recorded details there.
- A number nobody holds is recorded as a company line (company_mailboxes).

### States
- **Connection:**
  - **Not configured** (RcSettingsScreen): the setup steps and Test connection. The switch turns on only after a pass.
  - **Connected.**
  - **RingCentral refused the JWT** (RcSettingsRefusedScreen): the checks pause and checklists show no lines. Overview lists it under Needs you in those words; a refused client ID or secret (built in slice 1) is worded “RingCentral refused the app’s client ID or secret”.
- **Each line** is MATCHES, DIFFERS or INFO, from `stepVerdict()`. DIFFERS appears only when IT marked the step Completed and RingCentral says otherwise.
  - A setup expects the recorded number on a user with the recorded extension, Enabled. NotActivated (a new user who hasn't signed in yet) is INFO, never DIFFERS.
  - A removal expects Disabled, unless the number was handed over or someone working here holds it now. While a kept number is still on the leaver's own user it is INFO ("Still on their own user"), since IT moves it to the other person's; a number recorded as the company's own is INFO (slice 2's review, Dec 22).
  - A restore expects Enabled.
  - Leave is INFO only.
  - On a finished, cancelled or reversed checklist every line is INFO.
- **The Compared with RingCentral page** is reached from the Accounts register's header, as a second outline link beside Compared with Google, shown only while connected. The red line on a removal links to it, and IT's Needs you counts its "Left, still enabled" rows. Its states:
  - LEFT_ENABLED: Enabled, and nobody here holds the number now.
  - NOT_IN_RC: recorded here, and no user has it. Not shown while an open setup's RingCentral step isn't completed.
  - EXT_DIFFERS: the number's user has another extension.
  - ON_OTHER_USER: the number's user has someone else's email.
  - DISABLED_WORKING: someone working here whose user is Disabled. Not shown while their removal is due or done.
  - NOT_RECORDED (added in slice 3's review): an Enabled user with the company email of someone working here, whose number nobody recorded. Never offered as a company line. Not while their setup's RingCentral step is open.
  - NOBODY_HERE: an Enabled user with a direct number nobody holds. Not shown once it is recorded as a company line.
  - MATCHING.
  - NOT_CHECKED: a number at an MC with no connection.
- **Marks:** Mark as known lasts until RingCentral or the record changes (a fingerprint), and Not known any more ends it.
- **When the page has no good read** it shows an alert instead of the read line (RcCompareStatesScreen): not connected, nothing read yet, JWT refused (the last read marked old), or couldn't read since a given time.
- **Reading:** a full read runs every hour from 7 AM to 7 PM Eastern, and again 15 minutes after a failed one. On a checklist, one person is read again only when their stored read is over 5 minutes old, waiting at most 6 seconds, as Google does.
- **Not checked:** SMS and call recording. The API can read a user's features but can't switch SMS off, so IT keeps recording both by hand.

### Focus and what is announced
- **Status line:** the checklist and the compare page each have one `role="status"` line. It says the result of Check Google and RingCentral now or Read RingCentral now ("Checked 9:12 AM: RingCentral says ext. 231 is still enabled"), or the refusal's words. It stays until the next action and never clears on a timer.
- **After Use these and Save:** focus moves to the RingCentral step's Update.
- **After a row leaves the list** (Mark as known, Record as company line): focus moves to the next row's button, or to the table's caption if it was the last row.
- **After Disable (B):** focus moves to the step's new line.

### Refused, and why (RcRefusalsScreen; the words only, never a code)
- **A and C:**
  - More than 60 checks in 15 minutes → "Too many checks. Try again in a few minutes."
  - Read RingCentral now within a minute of a read → "Read a moment ago: showing that read."
  - RingCentral's rate limit → "RingCentral asked us to wait…"
  - More than 10 Test connections in 15 minutes → "Too many tests…"
  - JWT refused → "RingCentral refused the JWT…". Only safe codes are stored (RC_401, RC_TOKEN_400, TIMEOUT).
  - Turning the checks on while not connected → "Connect RingCentral first: run Test connection."
  - Use these when the number is recorded for someone else → the dialog stays open with the reason; the values and notes are kept (RcSetupFillRefusedScreen).
- **B:**
  - Before the last day.
  - A handed-over or shared number.
  - The number isn't on the user recorded.
  - A RingCentral administrator ("change it by hand").
  - Already disabled: the step records that RingCentral already matched.
  - Changed meanwhile: "Someone else changed this checklist. The page has reloaded."
  - A permission is missing.
  - More than 30 presses per person per hour.
  - The request carries only the checklist's id and version, never a RingCentral id.

### Kept, and never kept
- **Kept (A):**
  - `rc_directory_users`: id, extension, name, email (indexed, not unique), status, type and readAt.
  - `rc_numbers`: numberKey (unique), usage type, user id and readAt.
  - Both are taken by a named allowlist pick from what RingCentral sends. Contact blocks, mobile and business phones, addresses and regional settings are dropped before saving. A test proves a fake response's mobilePhone and businessAddress leave no trace in the tables or the log.
- **How a read is written** (as Google's read):
  - A `readingUntil` lease on rc_settings, so one instance reads at a time.
  - Writes run under the read's own advisory lock number.
  - Rows are replaced with DELETE, never TRUNCATE.
  - Each row's readAt is when the listing started, so a full read never replaces a newer one-person row. The one-person read writes its person's rows.
  - The job is RC_READ on System health, showing counts and codes only.
- **Settings:** the switch, the last test and safe failure codes. Each change is an `RC_SETTINGS_CHANGED` staff security event, with field names and the switch only.
- **How long:**
  - The copy is emptied when the checks are turned off or the credential is removed, and after 30 days without a good read.
  - Marks go with it.
  - One line goes in docs/areas/admin.md › Keeping records.
- **Kept (B):** an RC_ACTION entry in the checklist's activity: who, when, Disable or Enable, the extension and RingCentral's answer code. B's own sheet adds its switch column, which asks for the administrator's code to turn on, and its rollback.
- **Never read, kept or logged:**
  - Call logs, recordings, voicemail, SMS and fax content.
  - Contacts, presence and devices.
  - Emergency (E911) addresses.
  - Forwarding rules.
  - Billing.
  - Logs never hold the JWT, a token, a name, an email, a number, a request address or RingCentral's response. The client maps every failure to a safe code first.
- **Claude:** nothing new is sent. Co-driver's "RingCentral Assigned/None" stays as AGENTS.md lists it.

### Messages and alerts
- No Telegram, email or bell.
- A difference shows on the checklist, on the compare page, and as a count on IT's Needs you ("Left, still enabled in RingCentral"), which is computed, not a new alert kind.
- A refused or expiring JWT shows on Settings' Overview under Needs you.

### Migration and rollback
- Additive:
  - `rc_settings`: one row, CHECK (id = 1), version, checksOn, readingUntil, last test and failure codes, no FK to users.
  - `rc_directory_users` and `rc_numbers`, each with a nullable `connectionId` so D needs no key change.
  - `rc_known`: kind, valueKey (the number key or RingCentral id), fingerprint, note, markedBy (a uuid with no FK) and markedAt, with UNIQUE (kind, valueKey).
- company_mailboxes needs no change; it already takes numbers.
- The rollback refuses when checksOn is set, the version is over 1, or any rc_known row exists. The read tables are only a copy and are dropped.

### Wording decided here
- **Company line or mailbox:** a number recorded in company_mailboxes is a **company line**, and an email is a **company mailbox**. The Accounts register's badge, button, dialog and toast take the word by kind; Google's compare page keeps "company mailbox".
- **The header button** is **Check Google and RingCentral now** while both are connected, otherwise Check Google now or Check RingCentral now. Google's three toasts that name the button follow it.

### During the deploy
API first (routes, tables and job). An older API answers 404, so the newer web hides the lines, the Settings page and the register link. An older web simply shows nothing new. While both API versions run, a save after Use these that reaches the older one is refused (400) with nothing recorded; trying again works. No quiet time is needed.

### Staging
RingCentral no longer has a free sandbox (shut down Dec 31, 2024). The user (Dec 21): staging has no connection yet, but can be tested with a test user.

- **Test users only (default, confirm).**
  - Staging connects to one real RingCentral account through its own app and JWT, never production's.
  - It reads **only the users it is told to**: RINGCENTRAL_ONLY_EMAILS, a list of test users' emails. Staging refuses to start without that list.
  - The extension list is asked with the email filter, and numbers are read per user with the per-extension call. No other staff member's name, email or number reaches staging.
  - Compared with RingCentral on staging shows only those users, so "Nobody here" stays empty.
  - The test user has a fictional name (for example "Workspace Test"), and staging records hold it with example.test details where the workspace allows. A RingCentral user may need a licence; IT reuses a spare one if there is one.
- **Never on staging:** an unfiltered read of a real account. It would copy real staff details into staging.
- **Before B:** Disable and Enable are first pressed on that test user, on staging.
- **Tests and the demo** keep using a localhost fake.

### Live demo
- Alex Kim's setup shows Use these.
- Casey Hart's removal shows "Still enabled in RingCentral".
- The compare page has one row of each state.
- Settings › RingCentral is connected.
- Settings' states and the compare page's alerts.

### Not included
- Creating users: it needs a licence and a bought number, chosen by hand.
- Deleting users: numbers stay with the disabled user (section 40).
- Assigning or moving numbers.
- Extensions, roles, passwords and welcome emails.
- Call queues: not asked for; a later check could cover them, as the Dispatch group check does.
- SMS and recording switches.
- Forwarding on leave.
- Webhooks.
- Audit trail reading.
- Anything for staff outside IT.

### Slices
1. **Connection** (1–2 days): environment settings and validation; the client (in-memory token, single-flight renewal, limits, safe codes); Settings › RingCentral with its three states, Test connection and RC_SETTINGS_CHANGED; rc_settings. No menu item.
2. **Checklist lines** (2 days): the read with its lease and lock, rc_directory_users and rc_numbers, `stepVerdict()`, the lines on setup, removal, restore and leave, the combined header button and the status line.
3. **Compared with RingCentral** (2 days): the page and its alerts, the register link, the Needs you count, Mark as known with rc_known, Record as company line with the wording by kind, and C's Use these.
4. **B: Disable and Enable**: its own approval and sheet.
5. **D: each MC's account**: only if MCs have their own, with its own approval.

**To verify in slice 1, before the checks go on:**
- that a custom role that can only view users is enough for both list calls;
- whether direct numbers come back to a role that can't see company numbers;
- whether that role blocks the forwarding-rule and emergency-address endpoints (if it doesn't, tell the user before turning the checks on);
- the role editor's exact permission names, used in the setup steps and the Test warning;
- for B later: which fields Edit Extensions lets the role change, and whether the Audit Trail names the integration user.

### Questions only the user can answer
Answered by the user on Dec 21:
- **Accounts:** every MC has its own RingCentral account. So the main company's account comes first (A), and every MC needs option D: a private app works with its own account only, so each MC makes its own app in its own developer console (or one public app is published, which RingCentral reviews more closely; to decide with D).
- **Super Admin:** the user is a Super Admin. They add the integration user, the custom role and the app in each account.
- **Staging:** no connection yet. It is tested with a test user (see Staging).

Still open:
1. Which RingCentral plan (Core, Advanced or Ultra)? It is needed to confirm API access and the custom roles. And which account comes first: the main company's?
2. Option B only: should Disable also take the user out of call queues? Explained to the user Dec 21; it can wait until B.
