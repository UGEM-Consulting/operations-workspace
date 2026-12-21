## Section 85: RingCentral, read-only checks first (drawn Dec 21, 2026, for approval)

**Why:** the user asked on Dec 21, 2026: "can we integrate RingCentral as well?" Today RingCentral is recorded by hand: the number and extension sit on the Accounts card, and IT's checklist steps ask IT to set up, disable or re-enable the user in the Admin Portal. Nobody can see when the records and RingCentral drift apart. Examples: a leaver still enabled, a typo, or a number on the wrong user. This follows Google's path (sections 71, 75, 83): read first, then buttons, then more accounts, each approved on its own. **Nothing is built until approved.** AGENTS.md doesn't authorize any RingCentral call yet. Approving this sheet adds option A (and C) to AGENTS.md; B and D each need their own word later. Screens: Design System section 85 (RcOptionsScreen and 13 more).

### The options (RcOptionsScreen)
| | What IT gets | Reads / keeps | Risk | Effort |
|---|---|---|---|---|
| **A. Read-only checks** (recommended first) | A line under each RingCentral step, and Compared with RingCentral | Users' name, email, extension, status; their direct numbers. Latest read only | Low: read-only permission and role | 2 slices, 3–4 days |
| **B. Disable and Enable** | One click on removals, rehires and undos | As A, plus each press's result | Medium: the credential can change users | 1 slice, 2 days |
| **C. Fill in from RingCentral** | Use these on a setup: number and extension from RingCentral, IT saves | Nothing more | Low | ½ day, in A's slice 2 |
| **D. Other MCs' accounts** | A and B per MC that has its own RingCentral | Each JWT encrypted in the database | One credential per account | 1–2 slices |

### How it connects (from RingCentral's developer guide, checked Dec 21, 2026)
- **A private, server-only app with JWT auth**, made in the company's own RingCentral developer console. The app may only use credentials from its own account. RingCentral retired app "graduation" in March 2024, so production credentials are given at once.
- **The app acts as the user who made the JWT.** A permission works only if that user's role has it too. So the JWT is made by a dedicated **integration user** ("UGEM Workspace", no number) with a **custom role "Workspace read"** (Users: view), never a Super Admin. The JWT is limited to this one app and given an expiry date, because a JWT never expires unless one is set.
- **App permission for A: Read Accounts only.** B adds Edit Extensions; RingCentral may review that request. Edit Accounts (create users), RoleManagement and EditUserCredentials (passwords) are never asked for.
- **Calls:** an access token lasts about an hour and is reused; the JWT is presented again when the token runs out. The Auth limit is 5 a minute.
  - `GET /restapi/v1.0/account/~/extension?type=User` lists users. It is in the Medium group (40 a minute) and returns up to 1,000 a page.
  - `GET /restapi/v2/accounts/~/phone-numbers` lists numbers. It is in the Heavy group (10 a minute).
  - One hourly read is about 3 requests. A checklist's one-person read is 2 Light requests.
  - On a 429 the read honours Retry-After and keeps the last read.
- **Main company credential:** RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET and RINGCENTRAL_JWT in Render's secret settings only. validateEnvironment refuses a partial set. Outside production, RINGCENTRAL_API_BASE may only be a localhost fake (production: https://platform.ringcentral.com).

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the lines on setup, removal, restore and leave checklists; Compared with RingCentral; Use these | Check again, Read RingCentral now, Mark as known, Record as company line; (B) Disable, Enable |
| System administrator | the same, plus Settings › RingCentral | the same, plus the switch and Test connection |
| GM | the lines on checklists | nothing (no buttons, no Compared with RingCentral) |

Everyone else gets nothing. The routes answer 403, and the settings routes 404, as Google's do.

### States
- **Connection:** Not configured → Connected (Test connection passed) → Credential refused (the JWT was revoked or expired). A refused credential pauses the checks; the checklists show no lines, and Overview lists it under Needs you.
- **Each line** is MATCHES, DIFFERS (only when IT marked the step Completed and RingCentral says otherwise), or INFO, as Google's lines are.
  - A setup expects the recorded number on a user with the recorded extension, Enabled.
  - A removal expects Disabled, unless the number was handed over.
  - A restore expects Enabled.
  - Leave is INFO only, because the user is kept.
  - On a finished, cancelled or reversed checklist every line is INFO.
- **Compared with RingCentral** (Accounts register):
  - LEFT_ENABLED: Enabled, and nobody here holds the number.
  - NOT_IN_RC: recorded here, and no user has the number. Not shown while an open setup's RingCentral step isn't completed.
  - EXT_DIFFERS: the number's user has another extension.
  - ON_OTHER_USER: the number sits on a user whose email is someone else's.
  - NOBODY_HERE: an Enabled user with a direct number nobody here records. Not shown once IT records it as a company line (the existing company_mailboxes, which already allow numbers).
  - DISABLED_WORKING: someone working here whose user is Disabled. Not shown while their removal is due or done.
  - MATCHING.
  - NOT_CHECKED: a number recorded at another MC with no connection.
  - Numbers compare by their digits. Mark as known lasts until RingCentral or the record changes.
- **SMS and call recording aren't checked.** The API can read a user's features but can't switch SMS off. IT keeps ticking both by hand.

### Refused, and why
The full list is on RcRefusalsScreen.
- **A (read-only checks):**
  - Check again more than 60 times in 15 minutes → 429.
  - Read now within a minute of the last read → the last read is shown.
  - RingCentral's rate limit → wait, keep the last read.
  - Credential refused → a safe code only (RC_401, RC_TOKEN_400, TIMEOUT), never RingCentral's message.
  - Turning the checks on while not connected → 409.
  - Use these when the number is taken here → 409, from the usual contact route.
- **B (Disable and Enable):**
  - Before the last day → 409.
  - A handed-over or shared number → 409.
  - The number isn't on the user recorded → 409.
  - A RingCentral admin user → 409, "change it by hand".
  - Already in that state → the step completes, saying RingCentral already matched.
  - A stale, finished or cancelled checklist → 409, and the page reloads.
  - Permission missing → 409, and Test connection says which one.
  - 30 presses per person per hour → 429.

### Kept, and never kept
- **Kept (A):**
  - rc_directory_users: one row per user, with id, extension, name, email, status and read time.
  - rc_numbers: number, usage type and user id.
  - Both hold the latest read only and are replaced in one transaction each hour, 7 AM to 7 PM Eastern, as job RC_READ on System health.
  - Settings: the switch, the last test and safe failure codes.
  - Marks as known, with who and why.
- **Kept (B):** an RC_ACTION entry in the checklist's activity: who, when, Disable or Enable, the extension, and RingCentral's answer code.
- **Never read, kept or logged:**
  - call logs, recordings, voicemail, SMS and fax content;
  - contacts, presence and devices;
  - emergency (E911) addresses, which are often a home address;
  - forwarding rules, which hold personal phone numbers;
  - the account's billing.
  - Each request names its endpoint and the fields kept. Logs hold safe codes only, never the JWT, a token or a number.
- **Claude:** nothing new is sent. Co-driver's existing "RingCentral Assigned/None" stays as it is (AGENTS.md lists what it may send).

### Messages and alerts
None new: no Telegram, email or bell. A difference shows on the checklist and in Compared with RingCentral only. A refused credential shows on Settings' Overview under Needs you.

### Migration and rollback
- Additive: rc_settings (one row), rc_directory_users, rc_numbers and rc_known.
- company_mailboxes needs nothing, because it already takes numbers.
- The rollback refuses once the checks were turned on or a row was marked as known.
- B adds no table; it writes to the existing activity tables.

### During the deploy
- API first: new routes, tables and job. An older API answers 404; the newer web then hides the lines, the Settings page and the Compared with RingCentral tab.
- An older web simply shows nothing new.
- No quiet time is needed.

### Staging
RingCentral no longer has a free sandbox (shut down Dec 31, 2024). The choices:
- **(a)** No connection on staging. It is tested against a localhost fake in tests and the demo only.
- **(b)** A paid Developer plan account: about $10–12 a month, 2 extensions, separate from the company's.
- **(c)** A second read-only JWT on the real account. Staging has only test records, so nearly every user would show as Nobody here.

**(a) for A (default, confirm); (b) before B**, so Disable and Enable are first pressed on a test account.

### Live demo
- Alex Kim's setup shows Use these.
- Casey Hart's removal shows "Still enabled in RingCentral".
- Compared with RingCentral has one row of each state.
- Settings › RingCentral shows the main company Connected.

### Not included
- Creating users: it needs a licence and a bought number, chosen by hand.
- Deleting users: numbers stay with the disabled user (section 40).
- Assigning or moving numbers; changing extensions; roles; passwords; welcome emails.
- Call queues: not asked for. They could be a later check, like the Dispatch group.
- SMS and recording switches; forwarding on leave.
- Webhooks: the hourly read is enough.
- Audit trail reading; anything for staff other than IT.

### Slices
1. **Connection** (1–2 days): environment settings and validation, the client (token reuse, rate limits, safe codes), Settings › RingCentral with Test connection, rc_settings.
2. **Checks** (2 days): the hourly read, checklist lines with Check again, Compared with RingCentral, Mark as known, Record as company line, and C's Use these.
3. **B: Disable and Enable** (2 days, its own approval).
4. **D: each MC's account** (only if MCs have their own; its own approval).

**To verify while building:**
- that a custom role with only "Users: view" is enough for Read Accounts on both list calls;
- whether direct numbers come back to a role that can't see company numbers;
- whether RingCentral's Audit Trail names the integration user for B's changes.

### Questions only the user can answer
1. Which RingCentral plan (Core, Advanced or Ultra), and is it one account for every MC, or do some MCs have their own? Is that one account with several sites?
2. Who is a Super Admin there? Can they add the integration user and a custom role, and create the app in the developer console?
3. Staging: (a) no connection (default), or pay for a Developer plan account?
4. When B comes: should Disable also remove the user from call queues? (Today's step doesn't ask for it.)
