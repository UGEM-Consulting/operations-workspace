# Rules sheet: Section 89, RingCentral for other MCs' accounts (section 85, option D)

**Status:** drawn Dec 22, 2026, for approval, together with the screens (Design System section 89, group "RingCentral for MCs": the RcMc… screens). It is section 85's option D. Everything in section 85's sheet (docs/workflow/sheets/section-85-ringcentral.md) stays as it is, for the main company and for each MC, unless this sheet says otherwise. Option B (Disable and Enable) is still separate and not covered here.

**Why:** the user (IT Manager, a RingCentral Super Admin) said on Dec 21 that every MC has its own RingCentral account. Today only the main company's account is read. A number at another MC shows as "Not checked: another company", and IT checks it by hand in that MC's Admin Portal. This section gives each MC's account the same read-only checks, one connection per account. It follows Google's path for MCs (sections 75 and 79).

**What this approval authorizes (AGENTS.md scope, added in slice 1):**
- Reading each connected MC's RingCentral account with the same read-only checks as the main company. That means the same calls, the same kept fields and the same never-read list.
- Storing each connection's client secret and JWT **encrypted in the database**. This is a second exception to "secrets only in host settings", for those two values only, next to Google's.
- Nothing that changes RingCentral. Option B stays a separate approval, for the main account and for MCs alike.
- **(default, confirm)** This approval covers any of our MCs. An administrator connects each one after that MC's Super Admin has done the RingCentral-side steps. The alternative is that each MC needs the user's word in writing before it is added.

### Decision 1: a private app per MC, or one public app (RcMcAppChoiceScreen)
| | Private app in each MC's account (recommended) | One public app that each account authorizes |
|---|---|---|
| **Who makes what** | Each MC's Super Admin makes the integration user, the "Workspace read" role, a private JWT app and a JWT, as for the main account (about 20 minutes per MC) | We make one app once. Each MC's Super Admin (or the integration user) signs in and approves it |
| **RingCentral's review** | None: a private app's credentials work at once (graduation was retired in March 2024) | A public app is reviewed by RingCentral before other accounts can use it: weeks, and a listing |
| **What the workspace stores** | Client ID, secret and JWT per MC, encrypted | A refresh token per MC, encrypted. It runs out when it isn't used for about a week (to verify), so a pause means signing in again |
| **Whose rights** | The integration user's view-only role. A leak reaches one account, read only | The rights of whoever approved the app. If that is a Super Admin, the token can do whatever the app's permissions allow |
| **What we build** | The same client as the main account, with credentials from the database | A sign-in redirect, a callback route, token storage and renewal: a second way to connect |
| **When it breaks** | The JWT expires (we set the date) or is revoked. Overview says so 14 days before | The refresh token lapses or the approval is withdrawn. Somebody signs in again |

**(default, confirm) A private app in each MC's account.** It is the pattern that is already built and tested on the main account. It needs no RingCentral review, keeps the view-only role as the real limit, and a leaked credential reaches one MC. Its only cost is the Super Admin's 20 minutes per MC, which the guide walks through.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| System administrator | Settings › RingCentral: the main connection and every MC connection | Add an MC's account, Test connection, the checks switch per connection, Replace credentials, Remove connection. Adding, replacing and removing each need a fresh authenticator code. |
| IT specialist | As for the main account: the lines on checklists for numbers at a connected MC, and Compared with RingCentral with an account picker | Check now, Read <MC> now, Mark as known, Not known any more, Record as company line, Use these |
| Emergency administrator | Settings › RingCentral and each connection | Test connection and turning a connection's checks off only. No Add, Replace or Remove (they store secrets). No buttons on checklists or the compare page. |
| GM | The lines on checklists | Nothing |

Everyone else gets nothing, View only included. The connection routes answer 404 to them, and the compare and line routes answer 403, as in section 85.

### Whose account a number is in
- **One connection per MC**, tied to an MC from Lists › MCs (accounts-only MCs allowed). It names the email domains its staff use, prefilled from that MC's Google connection when there is one. The main connection stays as built: it comes from the server's settings, is listed first and can't be removed here.
- **Found:** the connection whose last read holds the number. A number lives in one RingCentral account. If two connections' reads hold the same number (a number moving between accounts), the newer read keeps it. Its row says "In two accounts" until the older account's next read drops it.
- **Expected** (for Not in RingCentral, and for a checklist line): the connection whose domains include the person's company email. When they have no such email, the MC that their account at another company names (section 35). Otherwise the main company's account, as today, when the email is at the main domain. Anything else is Not checked.
- **Each number is compared only with its own account.** Someone with numbers at two MCs has a row in each. Mark as known, Record as company line and Use these work as for the main account. Use these offers only a user from the setup's own MC account.

### Connection states (RcMcStatesScreen)
- **Not tested:** credentials saved, checks off. Only Test connection works.
- **Ready:** the last test signed in and read users and numbers. Checks can be turned on.
- **Checks on:** read hourly, 7 AM to 7 PM Eastern, with that connection's own lease and its own System health line (RC_READ · <MC>).
- **Credentials refused:** RingCentral refused the JWT (RC_TOKEN_400), or the client ID or secret (RC_TOKEN_401). The checks pause and that MC's lines disappear. The switch stays on and resumes after Replace credentials and a passed test. Overview lists it under Needs you.
- **JWT expiring:** 14 days before the expiry date read from the JWT itself, a warning on Overview. It turns to danger once the date has passed.
- **Removed:** the secret and JWT are deleted at once, along with that connection's stored read and its marks. The row stays as history (MC, domains, who added and removed it, when). Its numbers go back to Not checked. Adding the MC again starts at Not tested.

### Refused, and why (RcMcRefusalsScreen; the words, never a code)
- **MC:** none chosen → "Choose the MC." One that already has a connection → "Bluebird already has a RingCentral connection." (one account per MC, default, confirm). The main company → "That's the main connection, set in the server's settings."
- **Domains:** a domain another connection lists → "bluebird.example.test is already Bluebird's." Not a domain → "Enter a domain, like bluebird.example.test."
- **Credentials:** a JWT that isn't one (it must have three parts and an expiry) → "That isn't a JWT. Copy it again from the developer console." A JWT with no expiry → "This JWT never expires. Make one with an expiry date." The main connection's client ID, or another MC's → "Each MC needs its own app, so a leak reaches one account." More than 4 KB → refused.
- **Encryption not set up:** without RINGCENTRAL_KEYS_ENCRYPTION_KEY, Add and Replace credentials are refused: "Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API's settings first." (default, confirm: its own key, not Google's). It is 32 random bytes and must differ from every other key (validateEnvironment). The main connection works without it.
- **No fresh code:** Add, Replace credentials or Remove without the administrator's authenticator code → the dialog asks again.
- **Turning checks on** before a passed test, or while the credentials are refused → "Run Test connection first." Turning off is never refused. It asks first when there are marks, as on the main account.
- **Staging:** a connection with no test users listed → "List the test users' emails first: staging reads only them." Test users listed in production → refused.
- **Limits:** Test connection 10 per person per 15 minutes; Read now once a minute per connection; checks 60 per 15 minutes, counted across every connection.
- **A stale version** (someone else changed the connection) → "Someone else changed this connection. The page has reloaded."
- **Removing** while its read runs waits for the read (the lease), then removes.

### Kept, and never kept
- **Kept per connection:** the MC, its domains and a label. The client ID, which is shown. The client secret and the JWT, encrypted with AES-256-GCM: a random IV, and the connection's ID and the MC as associated data, so a credential can't be moved to another row. The JWT's expiry date. Who added or replaced the credentials, and when. The switch, the last test's results as safe codes, the read lease, the last read and its failure code. On staging, the test users' emails.
- **The stored read:** the same tables and fields as the main account (rc_directory_users, rc_numbers, rc_known), each row with its connectionId. Each connection's read deletes and replaces only its own rows. The main account's read, its 30-day emptying and its switch-off emptying touch only rows where connectionId IS NULL (changed in slice 1).
- **Never:** the secret, the JWT or an access token in plain text anywhere. That means no logs, events, error messages, API answers, the page after saving, staging or the demo. Section 85's never-read list applies to every account: calls, recordings, voicemail, SMS, contacts, presence, devices, emergency addresses, forwarding and billing.
- **Events:** RC_CONNECTION_ADDED, RC_CONNECTION_CHANGED (field names only), RC_CREDENTIALS_REPLACED (the client ID only) and RC_CONNECTION_REMOVED, as staff security events.
- **How long:** the read and marks follow section 85's rules per connection. The connection row is kept as history after removal; its secrets are not. One line goes in docs/areas/admin.md › Keeping records.
- **Claude:** nothing new is sent.

### Messages and alerts
- No Telegram, email or bell.
- Overview › Needs you (administrators): "RingCentral refused Bluebird's JWT" (danger) and "Bluebird's RingCentral JWT expires Mar 22" (warning, 14 days before).
- IT's Needs you count "Left, still enabled in RingCentral" adds up every connection's rows.

### Migration and rollback
- **RingCentralMcConnections** (next free timestamp above dev's newest) adds `rc_connections`: id, mcId, label, domains, clientId, the encrypted secret and JWT with their IVs, jwtExpiresAt, checksOn, version, readingUntil, the test, refusal and read fields of rc_settings, onlyEmails (staging), who and when added, replaced and removed. UNIQUE on mcId among connections not removed.
- **No new key on the copy tables:** rc_directory_users, rc_numbers and rc_known already have a nullable connectionId (NULL is the main account).
- **To verify in slice 1:** whether a RingCentral user's id is unique across accounts. If it isn't, the migration also makes rc_directory_users' key (connectionId, id). That is safe, because the table is a copy refilled by the next read.
- **Rollback:** it refuses while any connection exists, removed ones included.

### During the deploy
- The API goes first. An older API answers 404 for the connection routes, and Settings shows only the main account, as today.
- An older API's main read deletes every row in the copy tables, MC rows included. **Add the first MC connection only once the deploy has finished.** Later deploys are safe.
- An older web shows an MC's rows in Compared with RingCentral without the account picker, and their lines without the MC's name. No quiet time is needed.

### Staging
- Each MC connection on staging uses **that MC's own test user only**. Staging connects through its own app and JWT, made in that MC's account (never production's), and the connection's test users list is required. That user has a fictional name (for example "Workspace Test Bluebird"), as section 85 does for the main account.
- An unfiltered read of a real MC account never happens on staging (fail closed, FILTER_IGNORED, as built).
- Staging's RINGCENTRAL_KEYS_ENCRYPTION_KEY is its own, so production's credentials can't be read there.
- Tests and the demo use the localhost fake.

### Live demo
- Settings › RingCentral lists:
  - the main account (connected);
  - "Bluebird Logistics" (bluebird.example.test, checks on);
  - "Lakeside Carriers" (lakeside.example.test, JWT refused);
  - "Ridgeline Freight" (Not tested).
- Compared with RingCentral has the account picker, with one Bluebird row of each kind and one "In two accounts" row.
- A Bluebird setup shows "Confirmed in Bluebird's RingCentral".
- Adding an account in the demo says that the demo keeps nothing.

### Not included
- Disable and Enable (option B) for any account.
- One public app (unless decision 1 is changed).
- Moving the main account's credentials out of the server's settings.
- Several RingCentral accounts for one MC.
- Call queues, and anything else section 85 leaves out.

### Decisions (default, confirm)
1. **A private app per MC**, not one public app (see the table).
2. **Its own encryption key**, RINGCENTRAL_KEYS_ENCRYPTION_KEY, not GOOGLE_KEYS_ENCRYPTION_KEY: a leak of one key opens one system's secrets.
3. **The approval covers any of our MCs**; an administrator connects each.
4. **One connection per MC.**
5. **Which account a number is in:** found by the read, expected by email domain, then by the account at another company (above).
6. **Adding and replacing work on a phone too:** the credentials are pasted text, not a file. (Google's Add is computer-only because it needs the key file.)

### Slices
1. **Connections** (2 days): the table, the encryption key, Settings' list, Add with the guide (RcMcGuideScreen), Test, Replace credentials, Remove, the events, Overview's two warnings, and the main read limited to connectionId IS NULL. Nothing is read beyond Test. No menu item changes.
2. **Checks per MC** (2 days): per-connection reads, leases and locks; the lines on checklists name the MC; Use these from the setup's MC account; Compared with RingCentral's account picker and the "In two accounts" row; System health per connection; the combined Needs you count.
