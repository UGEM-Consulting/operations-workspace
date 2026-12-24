# Rules sheet: Section 89, RingCentral for other MCs' accounts, read only (section 85, option D)

> **Dec 24, 2026: the main company's account was removed from the workspace** (the user: only MCs have RingCentral). Where this sheet speaks of the main company's account, its settings, page, routes or row, that part no longer exists; see docs/areas/ringcentral.md.

**Status: approved by the user Dec 23, 2026, with every default below.** Slices 1a, 1b, 1c and 2a are built. Drawn Dec 22, 2026; revised after its design review the same day (docs/reviews/section-89-ringcentral-mcs-design.md). The screens: Design System section 89, group "RingCentral for MCs", the RcMc… screens. This is section 85's option D. Everything in section 85's sheet (docs/workflow/sheets/section-85-ringcentral.md) stays as it is, for the main company and for each MC, unless this sheet says otherwise. Option B (Disable and Enable) is still separate and isn't covered here.

**Read only, for the main company and every MC (the user, Dec 23, 2026: "keep read only for MCs and main, archive other parts").** The main company's checks are section 85's, already built, and stay as they are. This sheet adds the same checks for each MC. For a day this section also held buttons that change RingCentral (section 91: adding users, buying numbers, recording). They are archived, not approved and not to be built: docs/workflow/sheets/archive/section-91-ringcentral-changes.md, which says why.

**No main account (the user, Dec 23, 2026: "we don't have main RingCentral actually, only MCs").** Where this sheet says the main company's account, it means credentials in the server's settings, which production doesn't have. The page then shows MCs only, and the checks start with slice 2a.

**Why:** the user (IT Manager, a RingCentral Super Admin) said on Dec 21 that every MC has its own RingCentral account. Today only the main company's account is read. A number at another MC shows as "Not checked: another company", and IT checks it by hand in that MC's Admin Portal. This section gives each MC's account the same read-only checks, one connection per account. It follows Google's path for MCs (sections 75 and 79) and copies its layout.

**What this approval authorizes (AGENTS.md scope, added in slice 1b):**
- Reading each connected MC's RingCentral account with the same read-only checks as the main company. That means the same calls, the same kept fields and the same never-read list. The read covers **every user in that MC's account**, including that carrier's own staff who never work with us, as Google's MC reads do. They show to IT only as "Nobody here" rows.
- Storing each connection's client secret and JWT **encrypted in the database**. This is a second exception to "secrets only in host settings", for those two values only, next to Google's.
- Nothing that changes RingCentral. Option B stays a separate approval, for the main account and for MCs alike.
- This covers any of our MCs, and any of them can go first (the user, Dec 23). An administrator connects each one after that MC's Super Admin has done the RingCentral-side steps.

### Decision 1: a private app per MC, or one public app (RcMcAppChoiceScreen)
| | Private app in each MC's account (recommended) | One public app that each account approves |
|---|---|---|
| **Who makes what** | Each MC's Super Admin makes the integration user, the "Workspace read" role, a private JWT app and a JWT, as for the main account (about 20 minutes per MC) | We make one app once. In each MC, someone signs in and approves it |
| **RingCentral's review** | None: a private app's credentials work at once (graduation was retired in March 2024) | A public app is reviewed by RingCentral before other accounts can use it: weeks, and a listing |
| **What the workspace stores** | Client ID, secret and JWT per MC, the secret and JWT encrypted | A refresh token per MC, encrypted. It lapses when unused for about a week (to verify), so a pause means signing in again |
| **Whose rights** | The integration user's view-only role. A leak reaches one account, read only | Whoever approved the app. If that is a Super Admin, the token can do whatever the app's permissions allow |
| **What we build** | The same client as the main account, with credentials from the database | A second way to connect: a sign-in redirect, a callback route, token storage and renewal |
| **When it breaks** | The JWT reaches its expiry date or is revoked. Overview says so 14 days before | The token lapses or the approval is withdrawn. Somebody signs in again |

**Decided Dec 23 (the user showed a private JWT app): a private app in each MC's account.** It is the pattern already built and tested on the main account. It needs no RingCentral review, keeps the view-only role as the real limit, and a leaked credential reaches one MC.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| System administrator | Settings › RingCentral: the list of connections, then the main account's settings below it on the same page (as Google's). Each MC's own page | Add an MC's account, Test connection, Read now, the checks switch per connection, Replace credentials, Remove connection. Adding and replacing need a fresh authenticator code. Remove asks for the MC's name to be typed, as Google's Remove asks for the domain |
| IT specialist | The lines on checklists for numbers at a connected MC, and Compared with RingCentral with an account picker | Check now, Read <MC> now, Mark as known, Not known any more, Record as company line, Use these |
| Emergency administrator | The main account as today (section 85). **Nothing of MC connections** (default, confirm): their routes answer 404, as Google's MC connections do. The lines on checklists and in System health still name the MC, as Google's do | The main account as today. No buttons on checklists or the compare page |
| GM | The lines on checklists | Nothing |

Everyone else gets nothing, View only included. The connection routes answer 403 to them (the guard, as Google's; the service itself answers 404), and the compare and line routes answer 403, as in section 85.

**Routes:** they all sit under `ringcentral/connections`, never under `settings/`, so the emergency administrator's write exceptions never reach them. There is one path per action: list and add; one connection; its checks switch; test; read; credentials; remove. Nothing is added to EMERGENCY_EXACT. The service refuses every connection route for the emergency administrator with a 404 too, so the guard isn't the only check. The BFF allowlist names each path exactly.

**Separate from this section:** today the main account's switch (`PATCH ringcentral/settings`, in EMERGENCY_EXACT) lets the emergency administrator turn the checks on as well as off. Slice 1a makes it off-only for them ("The emergency account can only turn the checks off."), which is what section 85's table says.

### Whose account a number is in (default, confirm: nothing new is stored for this)
- **One connection per MC**, tied to an MC from Lists › MCs (accounts-only MCs allowed). The main connection stays as built: it comes from the server's settings, is listed first, and its settings stay on the page below the list.
- **Found:** the connections whose last read holds the number. Each account keeps its own rows. If two accounts hold the same number (a number moving between accounts), the number has a row in each and shows as "In two accounts" until one of them drops it.
- **Expected** (for Not in RingCentral, and for a checklist line), in this order:
  - the MC that the person's open account at another company names (section 35, member_company_accounts);
  - else the MC whose Google connection (live, whatever its checks or key state) has the person's company email domain (section 75);
  - else the main company's account, when the email is at the main domain (as today);
  - else the one MC whose last read has a user with that email (added Dec 23, 2026, the user’s decision: there is no main company account, so an email at the main domain is found this way). Two accounts with it: nobody knows (with no number recorded, the main account’s read still wins, as before).
  - Anything else is Not checked. An accounts-only MC with no Google connection is matched only through accounts at other companies.
  - **One rule, shared:** two exported queries answer this, and nothing else re-derives it: `mcOfDomain(domain)` in the google module beside forDomain (a google_connections row not removed, its checks and key state ignored), and the open account's MC in the company-accounts code. Google's own checks keep using forDomain.
- **Each number is compared only with its own account.** Someone with numbers at two MCs has a row in each. Mark as known, Record as company line and Use these work as for the main account. Use these offers only a user from the setup's own MC account.

### Connection states (RcMcStatesScreen)
- **Not tested:** credentials saved, checks off. Test connection is the row's main button.
- **Connected, checks off:** the last test passed. The badge says Connected (as on the main account and Google), with "Checks off" under it. Turn the checks on with the switch on the MC's page and Save changes, as everywhere in Settings.
- **Connected, checks on:** read hourly, 7 AM to 7 PM Eastern, with that connection's own lease and its own System health line (RC_READ · <MC>).
- **Credentials refused:** RingCentral refused the JWT (RC_TOKEN_400), or the client ID or secret (RC_TOKEN_401), each with its own words. The checks pause, and the switch stays on. Replace credentials becomes the page's main button and sits in the alert. On checklists, that MC's numbers show "Checked by hand · RingCentral refused Lakeside's JWT on Dec 21". The shared line verdict gives the main account the same line, so slice 2a changes the main account's built alerts from "checklists show no RingCentral line" to "the main company's numbers show Checked by hand on checklists". The stored copy is emptied after 30 days without a good read, as on the main account.
- **JWT expiring:** from 14 days before the expiry date read from the JWT itself, a warning on Overview. It turns to danger once the date has passed ("Bluebird's RingCentral JWT expired Jan 2").
- **Removed:** the secret and JWT are deleted at once, along with that connection's stored read and marks. The row stays as history: the MC, who added and removed it, and when. Its numbers go back to "Checked by hand" on checklists and "Not checked" in Compared with RingCentral. Adding the MC again starts at Not tested.
- **The list's own states:**
  - No encryption key in the API's settings: an info alert, and Add is disabled (as Google).
  - No MC connected yet: the main row and one line under it, "No MC accounts yet."
  - Every MC in Lists already has a connection: Add is disabled, as on Google's page, with the line "Every MC in Lists has a RingCentral connection." under the list.

### Saving, testing and focus
- **Add:** first the MC and the guide, then Next. Then the Client ID, secret, JWT and code, and Save and test. A pass opens the new MC's page with the Test result dialog, with focus on its title. Closing it moves focus to the page's heading. A failed test still saves the connection and opens the same page, with the failed lines, each saying "See step N of the guide". When RingCentral refused signing in (RC_TOKEN_400 or 401), the connection is Credentials refused at once, with Replace credentials as the main button, as a later refusal is. Any other failure leaves it Not tested.
- **Replace and test** ends the same way: the Test result dialog with focus on its title, then the page's heading on close. A refusal keeps the dialog as below.
- **A refusal before saving** (any listed below) keeps the dialog and what was typed, except the code. The error is shown beside its field (aria-invalid) with focus on it, and a role="alert" line names it.
- **The Test result dialog** has Close only, as on the main account and Google. With checks off it says "Turn on Read-only checks on this page to start reading." With checks on it says "Checks are on."
- **Read all now** (the compare page on All) reads every connection whose checks are on and aren't refused, each under its own once-a-minute limit. Its status line names them: "Read 9:14 AM: Main company and Bluebird. Lakeside skipped: RingCentral refused its JWT."
- **Read now** (the MC page) and **Read <MC> now** (the compare page) each have one role="status" line saying the result ("Read 9:14 AM: 23 users, 23 numbers.") or the refusal, until the next action.
- **After Remove:** Settings › RingCentral opens with focus on its heading, and a status line says "Bluebird Logistics' connection was removed. Delete its app and JWT in Bluebird's developer console too."

### Refused, and why (RcMcRefusalsScreen; the words, never a code)
Every refusal below is checked before the authenticator code, and again under the connection's row lock in the transaction. Only then is the code checked, and only then is anything encrypted and stored (as Google's replaceKey does). A refused request never spends a code.
- **MC:**
  - None chosen → "Choose the MC."
  - One that already has a connection → "Bluebird already has a RingCentral connection." This is one account per MC (default, confirm).
  - The main company → "That's the main connection, set in the server's settings."
- **Credentials:**
  - Not a JWT (three parts and an expiry) → "That isn't a JWT. Copy it again from the developer console."
  - A JWT with no expiry → "This JWT never expires. Make one with an expiry date."
  - Over 4 KB → "That's too long for a JWT. Copy it again from the developer console."
  - A Client ID that another live connection or the main account uses → "That Client ID is already used by another connection. Make a new app in Ridgeline's own RingCentral account (steps 4–5)."
  - The account behind it is already connected. This one is a failed test line, not a refusal before saving, since only RingCentral knows the account: "These credentials are for Bluebird's account (or the main company's). Make the app in Ridgeline's own account (step 1)." The connection stays Not tested and its checks can't be turned on. The main account's own test keeps its account id in rc_settings, so there is one to compare with.
- **Encryption not set up:** without RINGCENTRAL_KEYS_ENCRYPTION_KEY, Add and Replace credentials are refused: "Add RINGCENTRAL_KEYS_ENCRYPTION_KEY in the API's settings first." (default, confirm: its own key, not Google's). It is 32 random bytes and must differ from every other key (validateEnvironment, PHONE_HASH_KEY's list too). The main connection works without it.
- **No fresh code, or a wrong one:** "Enter the code from your authenticator app."
- **Turning checks on** before a passed test, or while refused → "Run Test connection first." Turning off is never refused. It asks first when there are marks, as on the main account.
- **Staging:**
  - No test users listed → "List the test users' emails first: staging reads only them."
  - Test users given in production → "Test users are for staging only. Leave the field empty."
- **Limits:**
  - Test connection: 10 per person per 15 minutes.
  - Read now: once a minute per connection ("Read a moment ago: showing that read.").
  - Checks: 60 per 15 minutes, counted across every connection.
- **A stale version** (someone else changed the connection) → "Someone else changed this connection. The page has reloaded." A dialog with a pasted JWT stays open with it, and only the page behind reloads.
- **Remove** with the MC's name typed wrong keeps the button disabled. Remove never waits for a read (see Locks).

### Locks, and writes that can't outlive a connection
- **Remove** runs in one transaction. It takes the connection's row FOR UPDATE, sets removedAt and clears the secret, JWT and test users. It deletes that connection's copy rows and marks, then forgets its cached token and credentials in every instance (Google's forget(id)), as google-connections' remove does.
- **Replace credentials** overwrites the secret and JWT at once, in the same way: the old ciphertexts are deleted in that transaction. The connection goes back to Not tested, the checks pause until a test passes, and the cached token is forgotten. Leaving the secret empty keeps the stored one. A changed Client ID goes through the Client ID refusal again.
- **Every write of an MC's rows** (the hourly read, a one-person read, Check now, Read now) first takes that connection's row in the same transaction. Nothing is written if the connection is removed, its checks are off, or its version isn't the one the read started with (so a read begun before Replace writes nothing). The lock order is the connection row, then the copy rows, the same as emptyCopy (rc_settings, then the copy) on the main account. MC writes don't take the main read's advisory lock (READ_LOCK); each connection's read has its own lease, so Remove (the row FOR UPDATE, no advisory lock) never waits on another account. A read that finishes after Remove writes nothing.
- **Every read and test** loads the row again (removedAt, version) before using a cached token.
- **The 30-day clean-up** also deletes any copy row or mark whose connectionId IS NOT NULL and isn't a live connection. Rows and marks with no connectionId are the main account's and are never touched by it; a test proves they survive.

### Kept, and never kept
- **Kept per connection:**
  - the MC and a label;
  - the client ID, which is shown;
  - the RingCentral account id the test found;
  - the client secret and the JWT, encrypted with AES-256-GCM and a random IV. Their associated data is the field ('secret' or 'jwt'), the connection's id and the MC, so a ciphertext can't be moved to another row or another field (GoogleSources.aad's pattern);
  - the JWT's expiry date;
  - who added or replaced the credentials, and when;
  - the switch, the last test's results as safe codes, the read lease, and the last read and its failure code;
  - on staging, the test users' emails, cleared on Remove.
- **The stored read:** the same tables and fields as the main account (rc_directory_users, rc_numbers and rc_known), each row with its connectionId (NULL is the main account). Each connection's read deletes and replaces only its own rows.
- **Main-account statements:** slice 1a limits **every statement on rc_directory_users, rc_numbers and rc_known, joins and guards included,** to connectionId IS NULL. A 1a test seeds rows and marks with a connectionId and checks that each main path ignores them. They include:
  - emptyCopy (rows and marks);
  - the 30-day deletes;
  - the read's delete by readAt;
  - savePerson's deletes;
  - stored();
  - the compare rows;
  - endMarks;
  - the marks count;
  - leftEnabled;
  - saveNumbers' newer-row guard, savePerson's early return, and fill()'s numbers for Use these (matched by user id);
  - stored()'s join of numbers to users (the connection on both sides);
  - markKnown's conflict target and unmarkKnown's delete;
  - readCoverage in account-closures.ts (section 88: whether a read covers a closed account's number).

  Each connection's mark clean-up ends only that connection's marks.
- **Never:** the secret, the JWT or an access token in plain text anywhere. That means no logs, events, error messages, API answers, the page after saving, staging or the demo. Section 85's never-read list applies to every account: calls, recordings, voicemail, SMS, contacts, presence, devices, emergency addresses, forwarding and billing.
- **Events** (staff security events): RC_CONNECTION_ADDED and RC_CONNECTION_REMOVED carry the connection and MC ids only. RC_CONNECTION_CHANGED carries field names only. RC_CREDENTIALS_REPLACED carries the client ID only.
- **How long:** the read and marks follow section 85's rules per connection. The connection row is kept as history after removal; its secrets are not. One line goes in docs/areas/admin.md › Keeping records.
- **The guide says:** paste the credentials yourself, or share them through a password manager, never by email or Telegram.
- **Claude:** nothing new is sent.

### Shared code, not a copy
The functions that run the main account take a connection, with null meaning the main account read from rc_settings and the server's settings, as GoogleSources does with main() and source(row). That covers the client, stateOf, the lease, the read, refusal handling, jwtExpiry(), the line verdict and the compare rule. Overview's two items ("refused" and "JWT expires") are the same items made per connection, not new kinds. The encryption uses SecretBox (auth/mfa-crypto.ts). rc_connections holds per connection what rc_settings holds for the main account. There is no second service.

### Messages and alerts
- No Telegram, email or bell.
- Overview › Needs you (administrators):
  - "RingCentral refused Lakeside's JWT" (danger), or "RingCentral refused Lakeside's client ID or secret";
  - "Bluebird's RingCentral JWT expires Jan 2" (warning, 14 days before; danger once passed).
  - Each button is named for its MC ("Replace credentials for Lakeside Carriers").
  - Not for the emergency administrator, as Google's MC key items aren't.
- IT's Needs you count "Left, still enabled in RingCentral" adds up every connection's rows. It opens Compared with RingCentral on All, filtered to them.

### Migration and rollback
- **Slice 1a, RingCentralPerAccount** (next free timestamp above dev's newest), keys the copy tables per account. The copies are refilled by the next read.
  - rc_numbers drops its primary key on numberKey, and rc_directory_users drops its primary key on id. Each gets UNIQUE ("connectionId", key) NULLS NOT DISTINCT. Render's PostgreSQL is 16.16 (the user, Dec 23), so NULLS NOT DISTINCT is used. If it had been older than 15, every one of these uniques, rc_known's included, would have been a unique index on (coalesce("connectionId", the zero uuid), …), and markKnown's conflict target names that expression.
  - rc_known gets a second unique, (kind, "valueKey", "connectionId") NULLS NOT DISTINCT, beside UQ_rc_known. The new API uses it as its conflict target.
  - The old constraint is dropped in slice 2b's migration, once no running API names it. Until then a second account's mark on the same number waits for slice 2: slice 1 connects no MC reads.
  - An index on connectionId (WHERE NOT NULL) on each table.
  - The older API's ON CONFLICT DO NOTHING names no target, so it keeps working.
  - Rollback refuses once any row has a connectionId, since the old keys couldn't hold them.
- **Slice 2b, RingCentralMarksPerAccount,** drops UQ_rc_known. Its down refuses, with a clear reason, while rc_known holds any row with a connectionId, then adds UQ_rc_known back. Both rollback tests (1a and 2b) assert the refusal, not only undoTo.
- **Slice 1b, RingCentralMcConnections,** adds `rc_connections`:
  - (As built, Dec 23: no label, since each MC has one connection and its MC's name is the label. Adding can't refuse "the main company's own MC", which the workspace doesn't record as such; the test's account check refuses its credentials instead.)
  - id, mcId, clientId, accountId, the encrypted secret and JWT with their IVs, and jwtExpiresAt;
  - checksOn, version, readingUntil, the test, refusal and read fields of rc_settings, and onlyEmails (staging);
  - who and when added, replaced and removed.
  - rc_settings gains the main account's accountId, kept by its test.
  - UNIQUE mcId, UNIQUE clientId and UNIQUE accountId among live connections (WHERE "removedAt" IS NULL). A 23505 is answered as the matching 409, as section 75 does.
  - Its rollback refuses while any connection exists, removed ones included.

### During the deploy
- **The main account's removal (Dec 24):** no migration, no quiet time, any order. An API with it and a web without: the older web's Settings › RingCentral is a 404 (it asks for ringcentral/settings), so MCs' connections can't be managed until the new web is live; reads go on. Check that the web deployed too. An older page's Read now or Mark as known for "main" answers "Reload the page, then try again."
- **To production, slices 1a to 2b may go together only while the main company's RingCentral checks are off there** (check it before the release): 2b drops UQ_rc_known, which an API from before 1a names in Mark as known.
- Slice 1a goes alone, API first. It changes nothing visible. After it, every main-account statement keeps to connectionId IS NULL.
- With slice 1b, an older web shows only the main account's settings (true until the Dec 24 removal, above), and an older API answers 404 for the connection routes. Adding a connection writes no copy rows, so it is safe during the deploy.
- **MC checks are turned on only once slice 2a is live on every instance.** No MC mark can exist before 2b, which drops UQ_rc_known.
- **Turn every MC's checks off before rolling the API back past slice 2a.** An API from before 2a can't turn them off or empty them, so their users would stay stored past 30 days, and one from before 1a would delete MC rows and marks in its main read. After 2b, undo 2b's migration first (it refuses while MC marks exist, which turning the checks off empties); otherwise a pre-1a API's Mark as known has no constraint to match and fails.
- An older web shows an MC's rows in Compared with RingCentral without the account picker, and their lines without the MC's name. No quiet time is needed.

### Staging
- Each MC connection on staging uses that MC's own test user only, through its own app and JWT made in that MC's account (never production's). The user has a made-up name, such as "Workspace Test Ridgeline".
- **Every call to an MC account uses that connection's own test users list:** Test, the hourly read, a one-person read, Check now, Read now and Use these. On staging the client refuses to call an account whose list is empty, whatever the row holds (fail closed). The one-person read never asks for anyone not on the list. A test proves that a staging connection with a cleared list reads nothing.
- An unfiltered read of a real MC account never happens on staging (FILTER_IGNORED, as built).
- Staging's RINGCENTRAL_KEYS_ENCRYPTION_KEY is its own, so production's credentials can't be read there.
- Tests and the demo use the localhost fake.

### Live demo
- Settings › RingCentral lists the main account (connected, its settings below), "Bluebird Logistics" (checks on, JWT expires Jan 2), "Lakeside Carriers" (JWT refused) and "Ridgeline Freight" (Not tested).
- Compared with RingCentral has the account picker. All has an Account column. There is one Bluebird row of each kind and one "In two accounts" row.
- A Bluebird setup shows "Confirmed in Bluebird's RingCentral".
- Adding an account in the demo says that the demo keeps nothing.

### Not included
- Disable and Enable (option B) for any account.
- One public app.
- Anything that changes RingCentral: adding users, choosing or buying numbers, recording, SMS (archived, see the top).
- Lines saying whether calls are recorded or a number is in the SMS campaign. RingCentral's published API lists who is recorded without saying inbound or outbound, and says only that a number can send SMS, not its campaign. IT keeps recording both by hand, as section 85 says.
- Moving the main account's credentials out of the server's settings.
- Several RingCentral accounts for one MC.
- Email domains stored on a RingCentral connection.
- Revoking the last access token at RingCentral on Remove. Its hour runs out by itself; Later in the review log.
- Call queues, and anything else section 85 leaves out.

### Decisions (approved Dec 23, 2026)
1. **A private app per MC**, not one public app (see the table). **Decided Dec 23.**
2. **A number in two accounts:** every copy table and mark is keyed per account, and a number held by two accounts shows "In two accounts" in each. (The alternative: one account per number, with the newer read taking it, which would flip between accounts every hour while both hold it.)
3. **The emergency administrator sees nothing of MC connections**, as with Google. (The alternative: Test and checks off for them.)
4. **No email domains on the connection:** the expected account comes from the account at another company, then the MC's Google domain, then the main domain. (The alternative: a domain list per connection, prefilled from Google, which is a third copy to keep in step.)
5. **Its own encryption key**, RINGCENTRAL_KEYS_ENCRYPTION_KEY. (The alternative: GOOGLE_KEYS_ENCRYPTION_KEY with a RingCentral prefix in its associated data, which means one key fewer to keep in Render.)
6. **The approval covers any of our MCs**, and an administrator connects each. Any MC can go first. **Decided Dec 23.**
7. **One connection per MC.**
8. **Adding and replacing work on a phone too:** the credentials are pasted text, not a file.

### Slices
1a. **Per-account keys** (1 day): the RingCentralPerAccount migration; every main-account statement limited to connectionId IS NULL; the main switch off-only for the emergency administrator. Nothing visible changes. It ships alone.
1b. **Connections** (2 days): rc_connections, the encryption key, Settings' list with the main settings below it, Add with the guide (RcMcGuideScreen), Test (with the account id), Remove, the events and the AGENTS.md line. Nothing is read beyond Test.
1c. **Replace and Overview** (1 day): Replace credentials, Overview's two items per connection, the list's states.
2a. **Checks per MC** (2 days): per-connection reads, leases and the row locks; System health per connection; the lines on checklists, which name the MC (and the main account's refused words); the Expected rule with mcOfDomain; Use these from the setup's MC account. MC checks can be turned on once it is live. **Not merged without (reviews of 1b and 1c):** when a passed test finds a different account than the one the stored copy came from, the MC's copy and marks are emptied; an ordinary JWT renewal keeps them. Replace clears the account's id today, so the earlier id must be kept for the comparison. The same when the main account's test sends an MC back to Not tested (releaseMain), and a read under way then writes nothing.
   As built: the person's open account at another company counts when its number or its email is the one asked about, and rc_connections.copyAccountId keeps the account the stored copy came from.
2b. **Compared with RingCentral per account** (2 days): the account picker, All with its Account column, the "In two accounts" row, the combined Needs you count, MC marks, and dropping UQ_rc_known.

## As built, slice 2b (Dec 23, 2026)
- A leaver's number that two accounts hold and one still has enabled stays "Left, still enabled", in each account where it is, instead of In two accounts: the danger is never behind a blue badge.
- "All" lists each account's last read on its own line, not joined by dots: names, dates and reasons are long.
- An MC whose checks are off is named under the accounts ("Checks off: …"), and isn't in the picker.
- A company line whose holders have all left, and that no account has, says "we don't know which company's RingCentral has it" once an MC is connected.
- The demo's refused account is Cedar Line and its failing one Pinecrest Hauling (Lakeside is its MC with no connection).
