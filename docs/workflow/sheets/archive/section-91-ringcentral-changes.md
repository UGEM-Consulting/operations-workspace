> **ARCHIVED Dec 23, 2026. Not approved, not to be built.** The user: "keep read only for MCs and main, archive other parts".
>
> **Why:** RingCentral's published API can't finish a setup, so IT would still open the Admin Portal each time.
> - Buying or choosing a user license: Admin Portal only (RingCentral's community manager, Aug 2025; no such call in the published spec 1.0.58).
> - Adding a number to the SMS campaign: Admin Portal only.
> - Searching for and buying numbers: needs a permission (NumberLookup) RingCentral grants on request, and its calls aren't in the published spec.
> - The change login would be able to spend money and delete users.
>
> **Two things below are wrong about reading:** RingCentral's list of recorded people gives no direction (only the call that sets recording has one), and a number says only that it can send SMS, not which campaign it is in.
>
> **What is current:** Part 1 (each MC's read-only checks) lives in docs/workflow/sheets/section-89-ringcentral-mcs.md, not here. The screens' source is docs/ringcentral-mcs/archive/. Before reopening this, ask RingCentral whether the license and SMS steps have an API.

# Rules sheet: Section 89, RingCentral for every MC, and changes from IT's checklists (section 85 options D and changes; section 91 merged in)

**Status:** sections 89 (other MCs' accounts) and 91 (numbers, SMS and call recording) were drawn and design-reviewed separately on Dec 22, 2026. They were merged into this one sheet the same day, at the user's request ("merge 89 and 91 and remove any conflicts"). The merge part was then reviewed. For approval, together with the screens: Design System section 89, groups "RingCentral for MCs" (RcMc… screens) and "RingCentral changes" (RcAct… screens).

Reviews:
- docs/reviews/section-89-ringcentral-mcs-design.md;
- docs/reviews/section-91-ringcentral-changes-design.md;
- docs/reviews/section-89-91-merge-design.md.

Section 85's sheet (read-only checks for the main company) stays as it is, unless this sheet says otherwise. Option B (Disable and Enable) is still separate.

**Why:**
- **Dec 21:** the user (IT Manager, a RingCentral Super Admin) said every MC has its own RingCentral account.
- **Dec 22:** they asked to "choose number based on type of user, state, city, area code. Also, add/remove to sms, enable outbound/inbound call recordings", in RingCentral's own order: state, then cities, then area codes, then the numbers. Nothing is to be set up in the workspace.
- **Dec 23:** they showed RingCentral's own Add Users and Select Number windows, and said "no need for number inventory": Choose a number offers RingCentral's **new numbers** only, as Select Number › New Numbers does (a state, then an area code with its city, then the numbers). 708 numbers show under 312 because few 312 numbers are free. They also showed a private JWT app, so decision 1 is settled: a private app per account.
- **Dec 23, later:** they asked to add the license type here (**Add to RingCentral**), to test with one license bought on staging and then deleted, to have the RingCentral step work while NumberLookup is pending, separate inbound and outbound recording switches, and any MC first. SMS is the number's place in the campaign RingCentral approved (10DLC).

### How the two parts fit (the conflicts, and how they are settled)
| Topic | Section 89 said | Section 91 said | Now |
|---|---|---|---|
| MC accounts and changes | MCs read only ("nothing that changes RingCentral") | Changes for the main company only; MCs later | **Changes reach every connected account**, main company and MCs, each through its own change credential. Reading stays as Part 1 says. |
| The change credential at an MC | — | No rc_connections columns | Each MC connection holds an **optional change credential** (client ID, secret, JWT). It is added, replaced and removed under Part 1's rules: refusals first, a fresh code, encrypted with RINGCENTRAL_KEYS_ENCRYPTION_KEY with the field in the associated data, and cleared on Remove. It has its own Test changes, fingerprint and switch. |
| Settings | A list of connections, the main company's settings below it, and each MC's own page | A Changes card on the main settings | **Each connection's settings (main below the list, each MC on its own page) have the same two parts:** Checks (Part 1) and Changes (Part 2). The Danger zone holds the Changes switch and, for an MC, Remove. |
| The emergency administrator | Sees nothing of MC connections (404). The main read switch becomes off-only | May turn the main account's changes off | Main account: may turn its checks and its changes off, nothing else. MC connections: nothing (404), changes included. |
| Which account a number goes in | Found by the read; expected by the account at another company, then the MC's Google domain, then the main domain | The main account's numbers | **Choose a number buys a new number in the account the person belongs in** (Part 1's expected rule), and the dialog names it ("Choose a new number for Riley Stone in Bluebird's RingCentral"). With no expected account, there is no picker. |
| Plan, announcement, test users | Test users per connection on staging | Plan and announcement read for the main account; RINGCENTRAL_TEST_NUMBERS | **Per account.** Each connection's Test changes reads its own plan and announcement settings. On staging each connection has its own test users and test numbers (for recording only); the main account's come from the server's settings. Test buys, for every account, come under one RINGCENTRAL_TEST_BUYS count. |
| Copy tables | Keyed per account (slice 1a) | New copy columns recorded, smsSender, smsCampaign | The new columns sit in the per-account tables. Each connection's read fills only its own rows. |
| Activity and lines | "in Bluebird's RingCentral" | "in RingCentral" | Lines and Activity name the account when it isn't the main one ("New number bought and assigned in Bluebird's RingCentral"). |
| Slices | 1a, 1b, 1c, 2a, 2b | 1–4, main only | One order, below. The changes come after the MC slices; an MC's change credential comes in the first changes slice. |

### Rules for both parts (settled in the merge review, docs/reviews/section-89-91-merge-design.md)
- **Settings is one page.** It shows the connections list, then the main company's part, then each MC's own page. The main company's part reads: "Main company", Checks, Technical details, Changes, then the Danger zone (Changes in RingCentral). An MC's page has the same parts, plus Remove. Read-side text only speaks for the read app ("The read app never changes RingCentral").
- **Changes are off** whenever the account's checks are off, its read credential is refused or untested, or the connection is removed. Turning checks off says so in its confirmation ("…and turns its changes off"). This holds for every account, the main company included, and for the emergency administrator turning the main checks off.
- **The two credentials are always named apart:** the "read credential" and the "change credential", never just "credentials".
  - An MC's read credential: Replace read credentials (title More).
  - An MC's change credential: Add, Replace change credential and Remove change credential, all on the Changes card's own More menu.
- **One app per slot.** A change client ID that equals any live read or change client ID (its own connection's included) is refused: "That Client ID is already used. The change credential needs its own app, named UGEM Workspace Change." It is unique among live connections (409 on 23505). A read test now **fails**, not warns, when the read role can edit phone numbers or set recording.
- **MC change routes, one per action:**
  - `PATCH ringcentral/connections/:id/changes` (the switch);
  - `POST …/changes/test`;
  - `PUT …/changes/credential` (add or replace, with a fresh code);
  - `DELETE …/changes/credential` (no code).

  Removing the change credential runs in one transaction: it deletes both ciphertexts, sets changes off, clears the fingerprint, and forgets the cached token.
- **Events:** RC_CHANGE_CREDENTIAL_ADDED, RC_CHANGE_CREDENTIAL_REPLACED and RC_CHANGE_CREDENTIAL_REMOVED (client ID or ids only), and RC_CHANGES_TURNED_ON and RC_CHANGES_TURNED_OFF (ids only).
- **The emergency administrator:** the service refuses each checklist change route for them: `GET ringcentral/changes/numbers/:requestKind/:id`, and `POST ringcentral/changes/:requestKind/:id/add-user`, `…/add-checked`, `…/assign`, `…/buy-checked` and `…/recording`. The test walks route-roles.json, not a pattern. It answers 404 when the account is an MC's and 403 otherwise. A test covers it.
- **Test changes** shares Test connection's limit: 10 per person per 15 minutes, per account.
- **Before each RingCentral write** in Buy and assign's step 2 and in a recording press, the API loads the connection row again (removedAt, changes on, version, fingerprint). It stops with "Changes in RingCentral are off" if anything changed since step 1. The lock order is the checklist, then the connection.
- **Staging per MC:** rc_connections gets a `testNumbers` list in slice 4's migration. It is required on staging before an MC's changes can be turned on, refused in production ("Test numbers are for staging only"), and cleared on Remove. Before a recording press at an MC, the service refuses a number not in that connection's own list; an empty list allows nothing. A buy at an MC isn't checked against the list (a new number is never in it): it comes under the single RINGCENTRAL_TEST_BUYS count for all of staging.
- **Old rows:** the 30-day clean-up also nulls any change ciphertext and fingerprint on rows where removedAt is set. That covers a Remove done by an API older than slice 4. A test seeds such a row.
- **Words that name the account:**
  - Needs you: "RingCentral refused Lakeside's change sign-in. Add to RingCentral, Choose a number and Change recording for Lakeside's people are hidden until an administrator runs Test changes on Lakeside's page in Settings › RingCentral."
  - Refusals point to that account's page.
- **One build order, no alternative:** 1a, 1b, 1c, 2a, 2b, then 4, 5b, 6, 7, and 5 once RingCentral grants NumberLookup. Slice 4's migration alters rc_connections, which 1b created. Its rc_connections fields are the switch, the test codes, the fingerprint, the change ciphertexts and testNumbers; there is no lease, since the lease is per checklist.
- **One rollback rule:** once any account's changes were ever on, the API is never rolled back below slice 2b's code. Turn every account's checks and changes off first. Slice 4's migration stays; its rollback refuses.

### Authorization (the AGENTS.md lines added on approval)
- **Reading:** reading each connected MC's RingCentral account is authorized, with the same read-only checks as the main company. That means the same calls, kept fields and never-read list, and it covers every user in that account. Each MC's read secret and JWT are stored encrypted in the database. That is a second exception to "secrets only in host settings", next to Google's.
- **Changing:** changing the main company's and each connected MC's RingCentral account from IT's checklists is authorized. It works through a second private app and integration user per account, "UGEM Workspace Change", with a role that can only view and add users (the same RingCentral right also deletes users; the workspace never does), buy and give out numbers and set recording. Each MC's change secret and JWT are stored encrypted as above. It makes three changes:
  - adding a checklist's person to their account as a RingEX user, with a RingEX license the account already has, when RingCentral has no user for their company email;
  - buying a new number in their account for a checklist's person who has none, and giving it to them (at most 5 a day per account);
  - turning automatic recording on or off for that person, inbound and outbound each on its own.

  It also reads:
  - RingCentral's new numbers for a chosen area code;
  - RingCentral's state and location lists;
  - each kept number's SMS state;
  - who is recorded;
  - the account's recording announcement settings;
  - the plan.

  Recordings, call logs, SMS content, account-wide settings and releasing numbers are never touched; Number Inventory isn't used.
- **(default, confirm)** This covers any of our MCs, each connected by an administrator.

## Part 1: each MC's own RingCentral account (was section 89)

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
| Emergency administrator | The main account as today (section 85). **Nothing of MC connections** (default, confirm): their routes answer 404, as Google's MC connections do | The main account as today. No buttons on checklists or the compare page |
| GM | The lines on checklists | Nothing |

Everyone else gets nothing, View only included. The connection routes answer 404 to them, and the compare and line routes answer 403, as in section 85.

**Routes:** they all sit under `ringcentral/connections`, never under `settings/`, so the emergency administrator's write exceptions never reach them. There is one path per action: list and add; one connection; its checks switch; test; read; credentials; remove. Nothing is added to EMERGENCY_EXACT. The service refuses every connection route for the emergency administrator with a 404 too, so the guard isn't the only check. The BFF allowlist names each path exactly.

**Separate from this section:** today the main account's switch (`PATCH ringcentral/settings`, in EMERGENCY_EXACT) lets the emergency administrator turn the checks on as well as off. Slice 1a makes it off-only for them ("The emergency account can only turn the checks off."), which is what section 85's table says.

### Whose account a number is in (default, confirm: nothing new is stored for this)
- **One connection per MC**, tied to an MC from Lists › MCs (accounts-only MCs allowed). The main connection stays as built: it comes from the server's settings, is listed first, and its settings stay on the page below the list.
- **Found:** the connections whose last read holds the number. Each account keeps its own rows. If two accounts hold the same number (a number moving between accounts), the number has a row in each and shows as "In two accounts" until one of them drops it.
- **Expected** (for Not in RingCentral, and for a checklist line), in this order:
  - the MC that the person's open account at another company names (section 35, member_company_accounts);
  - else the MC whose Google connection (live, whatever its checks or key state) has the person's company email domain (section 75);
  - else the main company's account, when the email is at the main domain (as today).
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
  - markKnown's conflict target and unmarkKnown's delete.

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
  - rc_numbers drops its primary key on numberKey, and rc_directory_users drops its primary key on id. Each gets UNIQUE ("connectionId", key) NULLS NOT DISTINCT. Before 1a the user checks Render's PostgreSQL version (Render's dashboard; no tool connects to production). If it is older than 15, every one of these uniques, rc_known's included, is a unique index on (coalesce("connectionId", the zero uuid), …), and markKnown's conflict target names that expression.
  - rc_known gets a second unique, (kind, "valueKey", "connectionId") NULLS NOT DISTINCT, beside UQ_rc_known. The new API uses it as its conflict target.
  - The old constraint is dropped in slice 2b's migration, once no running API names it. Until then a second account's mark on the same number waits for slice 2: slice 1 connects no MC reads.
  - An index on connectionId (WHERE NOT NULL) on each table.
  - The older API's ON CONFLICT DO NOTHING names no target, so it keeps working.
  - Rollback refuses once any row has a connectionId, since the old keys couldn't hold them.
- **Slice 2b, RingCentralMarksPerAccount,** drops UQ_rc_known. Its down refuses, with a clear reason, while rc_known holds any row with a connectionId, then adds UQ_rc_known back. Both rollback tests (1a and 2b) assert the refusal, not only undoTo.
- **Slice 1b, RingCentralMcConnections,** adds `rc_connections`:
  - id, mcId, label, clientId, accountId, the encrypted secret and JWT with their IVs, and jwtExpiresAt;
  - checksOn, version, readingUntil, the test, refusal and read fields of rc_settings, and onlyEmails (staging);
  - who and when added, replaced and removed.
  - rc_settings gains the main account's accountId, kept by its test.
  - UNIQUE mcId, UNIQUE clientId and UNIQUE accountId among live connections (WHERE "removedAt" IS NULL). A 23505 is answered as the matching 409, as section 75 does.
  - Its rollback refuses while any connection exists, removed ones included.

### During the deploy
- Slice 1a goes alone, API first. It changes nothing visible. After it, every main-account statement keeps to connectionId IS NULL.
- With slice 1b, an older web shows only the main account's settings, and an older API answers 404 for the connection routes. Adding a connection writes no copy rows, so it is safe during the deploy.
- **MC checks are turned on only once slice 2a is live on every instance.** No MC mark can exist before 2b, which drops UQ_rc_known.
- **Turn every MC's checks off before rolling the API back past slice 1a.** An older API's main read would delete MC rows and marks. After 2b, undo 2b's migration first (it refuses while MC marks exist, which turning the checks off empties); otherwise a pre-1a API's Mark as known has no constraint to match and fails. (Before slice 4 ships. Once any account's changes were ever on, the one rollback rule in Rules for both parts applies instead.)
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
- One public app (unless decision 1 is changed).
- Moving the main account's credentials out of the server's settings.
- Several RingCentral accounts for one MC.
- Email domains stored on a RingCentral connection.
- Revoking the last access token at RingCentral on Remove. Its hour runs out by itself; Later in the review log.
- Call queues, and anything else section 85 leaves out.


## Part 2: changes from IT's checklists: numbers, SMS and call recording (was section 91)

### What RingCentral's API allows (checked Dec 22, 2026; RingCentral's public API spec and guides)
| Task | By API? | How |
|---|---|---|
| **Number Inventory** (the account's unassigned numbers) | Not used | The user wants new numbers only (Dec 23). |
| **Give the bought number to the user** | Yes, "Limited" | As part of the order, or `PATCH /restapi/v2/accounts/~/phone-numbers/{id}` with `usageType: DirectNumber` and the user's id. It needs the app permission Edit Accounts and the role permission Edit Company Phone Numbers. |
| **Put a number back among the unassigned** | No | Only by deleting the phone line or the user. This workspace never does either (section 40 keeps numbers with the disabled user). |
| **Browse RingCentral's new numbers and buy one** (as Select Number › New Numbers does) | Only with RingCentral's permission | The search and order calls (`number-pool/lookup`, `number-pool/reserve`, then the order) need the restricted permission **NumberLookup**, which RingCentral grants on a written use case. They are no longer in RingCentral's published API reference, so the exact calls come from RingCentral when it grants the permission. **If RingCentral says no, Choose a number can't be built** and buying stays in the Admin Portal; slices 6 and 7 don't depend on it. The price is RingCentral's usual one for a number, as in the Admin Portal (to verify whether a user's included number is free). |
| **States, and the area codes with their cities** | Yes | `GET /restapi/v1.0/dictionary/state` and `GET /restapi/v1.0/dictionary/location?stateId=…` (city and area code), Light group: the same list Select Number shows as "312 - Chicago". |
| **Add a user** | Yes, "Limited" | `POST /restapi/v1.0/account/~/extension` with `type: "User"`: name, email, extension. App permission Edit Accounts, which **only RingCentral support grants**, by a ticket; role permission Add/Remove Users. It takes a free license the account already has, and fails if none is free. |
| **Choose or buy a license** (RingEX, Video Pro+, Video Pro) | No | The create call has no license field, and licenses are bought only in the Admin Portal (RingCentral's developer community, Aug 2025). So the workspace adds RingEX users only, with a license already bought; Video Pro+ and Video Pro users are added in the Admin Portal. |
| **Delete a user** | Not used | `DELETE /restapi/v2/accounts/~/extensions` exists, but the workspace never deletes users. The staging test user is deleted in the Admin Portal, which also removes the test license. |
| **Turn SMS on or off** | No | SMS comes from the number being in the campaign RingCentral approved for the account (10DLC, TCR). Numbers are added to or removed from it in the Admin Portal, by a Super Admin: Phone System › 10DLC TCR Registration › Number Assignment. There is no API for it. The API can **read** whether a number can send SMS. |
| **Record a user's calls, inbound and outbound each on its own** | Yes, "Limited" | `POST /restapi/v1.0/account/~/call-recording/bulk-assign`, with `callDirection` Inbound, Outbound or All per user. It needs the **Advanced or Ultra plan**, not Core. The account's own settings, read with `GET …/call-recording`, say whether callers hear an announcement or tones. |

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | The buttons on setup and removal checklists, while changes are on | Add to RingCentral, Choose a number, Change recording in RingCentral |
| System administrator | The same, plus Settings › RingCentral › Changes | The same, plus turning changes on (with a fresh authenticator code) and Test changes |
| Emergency administrator | The main account's Settings and the lines | Turning the main account's changes off only. No buttons, no Test changes, nothing of MC connections (404) |
| GM | The lines | Nothing |

Everyone else gets nothing, View only included; the routes answer 403.

**Routes:** all under `ringcentral/changes` (the main account) and `ringcentral/connections/:id/changes` (an MC's switch, test and credential), never under `settings/`. The checklist routes work out the account from the checklist. There is one path per action:
- `PATCH ringcentral/changes` (the switch);
- `POST ringcentral/changes/test`;
- `GET ringcentral/changes/numbers/:requestKind/:id`;
- `POST …/:requestKind/:id/assign` (Buy and assign);
- `POST ringcentral/changes/:requestKind/:id/buy-checked` (Checked in the Admin Portal, after an UNKNOWN buy);
- `POST ringcentral/changes/setup/:id/add-user` (Add to RingCentral; setups only);
- `POST ringcentral/changes/setup/:id/add-checked` (Checked in the Admin Portal, after an UNKNOWN add);
- `POST ringcentral/changes/:requestKind/:id/recording` (Save in RingCentral: inbound and outbound, each on or off).

The BFF allowlist and route-roles.json name each of these exactly, and the emergency administrator's refusal test walks them all.

`PATCH ringcentral/changes` is the only path added to EMERGENCY_EXACT, matched exactly. The service refuses changesOn:true and Test changes for the emergency administrator. The BFF allowlist and route-roles.json name each path and method exactly.

Every press carries only the checklist's id and version, plus the number's id for Buy and assign, the two directions for Save in RingCentral, and for Add to RingCentral the extension (digits only, the account's extension length) and the first and last name (at most 64 characters, no control characters). **The email never comes from the client:** the API takes the company email recorded on the checklist, and refuses Add unless it is at the email domain of the account being changed (the main domain, or the MC's Google domain). An MC with no Google connection has no known domain, so Add is refused there: "The workspace doesn't know Bluebird's email domain, so it doesn't add users to Bluebird's RingCentral. Connect Bluebird's Google Workspace, or add the user in the Admin Portal." A test covers it. The create call sends only type User, the contact's name and email, and the extension; never a role, permission or password. The API works out the RingCentral user from the checklist. **The number's id must be one the API offered:** each set the dialog is sent is kept on the server, in memory only, for 15 minutes, keyed by the checklist, its kind and the account. Buy and assign accepts only an id from that checklist's own sets, and refuses anything else before RingCentral is asked ("Pick a number from the list."). The sets hold no one's details. Lookups take a state id and a 3-digit area code, checked by the DTO and sent with URLSearchParams, and are limited to 60 an hour per person.

**Turning changes on** needs all of these:
- the last Test changes passed with the credential in use now. The workspace keeps a fingerprint of the tested credential, and a different one counts as untested: the buttons hide until it is tested;
- the role check found nothing beyond the listed rights, and the user isn't an administrator role;
- then the authenticator code, checked last, after every other refusal.

Turning off is never refused.

### The second credential (default, confirm)
- **What it is:** a separate private app and integration user, both named **"UGEM Workspace Change"**. The role, "Workspace change", can view and add users (the same right also deletes them; the workspace never does), edit company phone numbers and set call recording, and the app has NumberLookup from RingCentral to buy numbers. Nothing else, and never an administrator role.
- **Risk:** a leaked credential could buy numbers on the account's bill, give numbers out and change who is recorded. The workspace buys at most **5 numbers a day per account** (default, confirm), counted in the database before RingCentral is asked; a leaked credential used outside the workspace isn't held by that count, so a buy shows in RingCentral's own audit trail. **Adding users needs Add/Remove Users on the role, and that right also deletes users.** RingCentral has no add-only right (to verify with RingCentral support: if one exists, it is used instead). So a leaked change credential could also delete any non-administrator user in that account, which stops their phones, or add users until the free licenses run out. The workspace never deletes a user and adds at most **5 users a day per account** (default, confirm), counted like buys; outside the workspace only RingCentral's own audit trail shows misuse. That is why the credential lives only in the server's settings or encrypted per MC, is tested before use, and can be turned off at once. It can't release numbers, read calls or change passwords.
- **Why separate:** the read credential stays view-only, and the checks keep working when changes are off.
- **Where it lives:**
  - The main account: RINGCENTRAL_CHANGE_CLIENT_ID, RINGCENTRAL_CHANGE_CLIENT_SECRET and RINGCENTRAL_CHANGE_JWT, in the server's settings only, all three or none.
  - Each MC: an optional change credential on its connection, made in that MC's account by its Super Admin. It is added, replaced and removed exactly as Part 1's read credential is: refusals first, then a fresh code, encrypted with RINGCENTRAL_KEYS_ENCRYPTION_KEY, with the field ('change-secret' or 'change-jwt') in the associated data. It is refused when it signs in to another account than the connection's. Remove deletes it with the rest, and turning the connection's checks off turns its changes off.
- **How it runs:** the same RingCentralClient, made from this credential. Its expiry and refusal are Overview's existing items for each credential, not new kinds.
- **Option B,** if it is approved later, adds its permission to this role. It never adds a third credential.

### Add to RingCentral (RcActAddUserTypeScreen, RcActAddUserInfoScreen)
- **When it shows:** on a setup's RingCentral step, while changes are on, when RingCentral has **no user for the person's company email** (RcActNoUserScreen). The company email must be recorded first (the Google step).
- **Two steps, as RingCentral's own Add Users:**
  1. **User type:** RingEX user (chat, meetings and phone), with the account's location. Video Pro+ and Video Pro show, disabled, with "Add in the Admin Portal: RingCentral's API can't choose this license." Nothing else is asked.
  2. **User info:** the company email (read-only), the extension (the next free one RingCentral has, editable), and the first and last name as in the workspace, editable. Back returns to step 1.
- **Add Riley Stone to RingCentral** creates the user in the person's own account (Part 1's expected rule), in the same three steps and lease as Buy and assign. Step 1 checks the email live against RingCentral (never the hourly copy) and the day's count of adds (rc_number_buys holds adds too, with kind ADD). **An UNKNOWN add** turns Add to RingCentral off on that checklist, with "RingCentral didn't answer. Check in the Admin Portal whether Riley Stone was added, then press Checked in the Admin Portal.", until a live read finds the email or IT presses **Checked in the Admin Portal**. RingCentral sends its own welcome email; the workspace never sets a password.
- **After:** the step says "Added to RingCentral · ext. 118, RingEX, by the workspace 9:16 AM; no direct number yet" (RcActAddedUserScreen), Activity says "User added to RingCentral", and Choose a number shows next.
- **Refused:** no free RingEX license, a user already has the email, the extension is taken, the email isn't at the account's domain, 5 added today. The words are under Refused, and why. Each comes before RingCentral is asked to change anything, except the license, which only RingCentral can tell. After "no free license" the button stays on, so IT can buy one in the Admin Portal and press it again without typing everything again.
- **It never** chooses or buys a license, deletes a user, or sets a password.

### Before RingCentral allows buying (RcActNoLookupScreen)
Until RingCentral grants NumberLookup, Choose a number is hidden and the step carries IT's guide: buy the number in the Admin Portal (Users › the person › Phone numbers › Add number › New Numbers), then press Check Google and RingCentral now, and **Use these** (section 85) records it. Add to RingCentral and recording don't need NumberLookup, so they can be built and used first.

### Choose a number (RcActPickerScreen)
- **Which account:** the one the person's number belongs in, by Part 1's expected rule (their account at another company, then the MC's Google domain, then the main domain), with that account's changes on. The dialog names it ("Choose a new number for Riley Stone in Bluebird's RingCentral"). With no expected account, there is no picker.
- **When it shows** (default, confirm): on a setup's RingCentral step. Restores (coming back from leave) keep their number, so they never need it, and their recording stays by hand in these slices: leave checklists have no activity log to record a press in. The person's RingCentral user must be found (by company email, as Use these finds it), with **no direct number yet** and none recorded here. Changing a number someone already has stays in the Admin Portal, because the old number can't be taken off them again.
- **As RingCentral's Select Number › New Numbers** (the user, Dec 22: "it should give me the state selection … available number to pick"; Dec 23: "no need for number inventory"):
  1. **State:** RingCentral's state list. The dialog opens on "Choose a state"; Area code says "Choose a state first", and where the numbers go it says "Choose a state and an area code to see RingCentral's new numbers."
  2. **Area code:** that state's area codes, each with its city, as RingCentral shows them ("312 - Chicago", "630 - Aurora"). It is searchable by city or code (a combobox, as for long lists elsewhere). Changing the state clears it.
  3. **The numbers:** a set of 20 of RingCentral's new numbers for that area code, as radio buttons, with **nothing picked in any fresh set**, so Buy and assign stays disabled until IT picks a number (then it names it), with **Show 20 / 60 / 100** and **Change set** (another set from RingCentral), as Select Number has. Nothing is selected until IT picks.

  - **Everything comes live from RingCentral:** the states and area codes from its state and location lists (read once a day, kept in memory only), and each set of numbers when asked (never stored, never logged).
  - **Nearby area codes:** when few numbers are free in the chosen area code, RingCentral fills the set with nearby ones (708 numbers under 312). Each number shows its area code, and a line says: "Few 312 numbers are free, so RingCentral also offers numbers from nearby area codes, such as 708." The line shows only when the set has other area codes.
  - Nothing is set up in the workspace beforehand: no area codes per user type, no rules, no list of our own.
- **The count** is a role="status" line that never claims more than is true: "20 new numbers in 312 - Chicago", or, when the set mixes area codes, "20 new numbers: 5 in 312 - Chicago, 15 in a nearby area code (708)".
- **Today's buys:** the text above the button says "1 of 5 bought today in this account". At 5, Choose a number is off on the step with the reason.
- **No new numbers in an area code:** "No new numbers for 512 - Austin right now. RingCentral has none free in this area code. Pick another area code, or try again later."
- **What buying means:** the dialog says, above its button, "Buying adds the number to the main company's RingCentral account, and it may add to the bill, as buying it in the Admin Portal does." (For an MC, that MC's account.) The workspace can't take the number off the person or release it; only the Admin Portal can.
- **Buy and assign (555) 010-0142 to Riley Stone** runs in three steps (as Google's actions do):
  1. **A short transaction:**
     - locks the checklist and checks its version;
     - runs every refusal;
     - takes a per-checklist lease (rcActionUntil, 2 minutes). A second press meanwhile gets "Someone is already changing RingCentral on this checklist."
  2. **The RingCentral calls, with no transaction open:**
     - reserve the number (refused if RingCentral says it's taken: nothing bought);
     - order it as the user's direct number (or order, then PATCH, as RingCentral's calls require);
     - read the user back.
     **The day's count** (the workspace's day, as due dates use) is held in step 1: under a lock on the account's row (rc_settings or rc_connections), a pending buy is written that counts at once, so two checklists can't both pass at 4. Step 3 makes it DONE or UNKNOWN; it is dropped only on a definite "nothing bought" (a refused reserve). A pending buy older than the lease, from an API that died mid-call, is turned into UNKNOWN by the hourly sweep, which writes the UNKNOWN RC_ACTION entry; that checklist's Choose a number is then off and its step says "RingCentral didn't answer", as below.
  3. **A second short transaction** writes the number and extension through the step's existing record, if the step's number is still what step 1 saw. Any other change to the checklist meanwhile doesn't stop the save. It moves the version and clears the lease. The lease is cleared on every outcome except UNKNOWN, which keeps it until it runs out.

  An RC_ACTION entry is always written, as its own insert if the step's write fails. It holds who, when, the step, "Buy and assign", the number, the extension and the result (DONE, FAILED or UNKNOWN), with the same field names GOOGLE_ACTION uses. Activity shows it as "New number bought and assigned in RingCentral" (with the account's name for an MC). 
- **RingCentral didn't answer (UNKNOWN; RcActBuyUnknownScreen):** the status line says "RingCentral didn't answer 9:20 AM. Check in the Admin Portal whether (555) 010-0142 was bought for ext. 118 before trying again." The step's line says "RingCentral didn't answer · a buy of (555) 010-0142 for ext. 118". **Choose a number is off on that checklist** (not only for the lease) until the next read shows the user's direct number, or IT presses **Checked in the Admin Portal** (outline, beside Update), which writes an RC_ACTION entry saying who checked. Every press also reads the user back first and refuses if they now have a direct number. If RingCentral answered but the number couldn't be saved, the status line says what RingCentral did.

### Call recording (RcActRecordingScreen)
- **Change recording in RingCentral** opens a dialog with **two switches, Record inbound calls and Record outbound calls**, each showing what RingCentral has now and what callers hear in that direction. **Save in RingCentral** sends only the directions that changed (`callDirection` Inbound, Outbound, or All for both). The company rule is both on, and the dialog says so; IT can still save one.
- **Setup:** IT turns them on. **Removal:** IT turns them off (the button is destructive). When RingCentral confirms, a removal's save sets INBOUND_RECORDING and OUTBOUND_RECORDING, each for its own direction, in the removal's ringCentralOff record, in step 3's transaction, so completing the step works as it does today.
- **Callers must be told.** Before every save that turns a switch on, and in Test changes, the workspace reads (never writes) the account's recording settings: the inbound greeting, and the outbound announcement or tones. If a direction has no notice, **that switch is off and disabled**, with "Can't be turned on: callers aren't told on outbound calls. Turn on the outbound announcement or tones in the Admin Portal first." The other direction can still be saved. A request that turns on a direction without notice is refused before RingCentral is asked. Each switch says what the read found ("Callers hear the inbound greeting · read 9:23 AM").
- **The button stays** beside the line while a direction differs from the company rule (on a setup: one is off; on a removal: one is on), so IT can come back after the Admin Portal announcement is turned on. It shows only once RingCentral has a user (after Add to RingCentral). Activity says "Recording saved in RingCentral" with each direction.
- **Who is recorded** (default, confirm): everyone set up as Dispatcher, Support or Team lead on Advanced or Ultra. **Before slice 6 (recording) is built, the user confirms that the staff SOP signed at onboarding says calls are recorded.** Until then no screen claims it.
- **The line:**
  - After a save: "Inbound and outbound recorded in RingCentral · turned on by the workspace 9:24 AM", or one direction ("Inbound recorded in RingCentral · outbound off"), or "Not recorded in RingCentral · inbound off · outbound off".
  - From the read: the same words as after a save ("Inbound and outbound recorded in RingCentral", "Inbound recorded in RingCentral · outbound off", "Not recorded in RingCentral · inbound off · outbound off"), from RingCentral's list, which gives each user's direction (Inbound, Outbound or All; slice 6 checks it). If it gives none, the line says only "Calls recorded in RingCentral" or "Calls not recorded in RingCentral". "Recorded" alone keeps its workspace meaning (kept here). RingCentral's list may not give the direction (to verify); without it, the line doesn't claim one.
- **On Core:** no button. The line says "Checked by hand · automatic recording needs the Advanced or Ultra plan; this account is on Core."

### SMS (RcActSmsScreen)
- **Read only:** the line says "In the SMS campaign" (the number has the SMS feature and its campaign is Confirmed) or "Not in the SMS campaign".
- **The how-to is IT's own guide for the SMS step** (section 76's checked guides, shown on the step). The workspace adds no fixed text. With guides off, the step's description says "Add the number to the SMS campaign in the Admin Portal (Super Admin)."
- **Completed, but not in the campaign:** the line is red, as section 85's DIFFERS lines are, and its words say so: "Completed here, not in the SMS campaign · RingCentral can take up to a day · checked 9:30 AM". It goes through stepVerdict().

### Refused, and why (RcActRefusalsScreen; the words, never a code)
Every refusal comes before any RingCentral call. Step 3 checks only that the step's number hasn't changed; any other change to the checklist doesn't stop the save.
- **Changes off, or the credential is untested:** the buttons don't show. A direct request gets "Changes in RingCentral are off. An administrator turns them on in Settings › RingCentral."
- **The number was taken meanwhile:** "(555) 010-0142 was just taken by someone else in RingCentral. Pick another. Nothing was bought, and nothing changed for Riley Stone." This shows as an alert inside the dialog, and the set is read again.
- **5 bought today:** "The workspace has bought 5 numbers in the main company's RingCentral today. Buy more in the Admin Portal, or try again tomorrow." (The account's name for an MC.)
- **RingCentral doesn't allow buying** (no NumberLookup): Choose a number is hidden, and Test changes says so. A direct request gets "RingCentral doesn't let the workspace buy numbers for this account. Buy the number in the Admin Portal."
- **No user found:** "Riley Stone has no RingCentral user with riley.stone@example.test. Add them with Add to RingCentral first."
- **No free RingEX license:** "RingCentral has no free RingEX license in the main company's account. Buy one in the Admin Portal (Billing › Licenses), then try again. Nothing was added."
- **A user already has the email:** "RingCentral already has a user with riley.stone@example.test. Press Check Google and RingCentral now to see it on the step."
- **The extension is taken:** "Ext. 118 is already used in RingCentral. Pick another extension."
- **The email isn't at the account's domain:** "riley.stone@example.test isn't at the main company's email domain, so the workspace doesn't add it to RingCentral. Correct the company email on the Google step first."
- **5 added today:** "The workspace has added 5 users to the main company's RingCentral today. Add more in the Admin Portal, or try again tomorrow."
- **The user already has a direct number:** no picker; changing it stays in the Admin Portal.
- **An administrator's user:** "Riley Stone's RingCentral user is an administrator, so the workspace doesn't change it. Change it by hand in the Admin Portal."
- **A user shared with someone working here** (the same company email or number, see "Shared email and number"): "This RingCentral user is also Jordan Vale's. Change it by hand in the Admin Portal."
- **No notice for callers on a direction:** "Callers aren't told calls are recorded on outbound calls. Turn on the outbound announcement or tones in the Admin Portal first." (inbound alike). On the dialog that switch is off and disabled.
- **Core:** "Automatic recording needs the Advanced or Ultra plan, and this account is on Core. Set it up by hand and update the step."
- **RingCentral refuses the call:** "RingCentral didn't let the workspace make this change. Do it by hand in the Admin Portal. An administrator can see which permission is missing with Test changes in Settings › RingCentral."
- **Already pressing:** "Someone is already changing RingCentral on this checklist."
- **A stale checklist:** "Someone else changed this checklist. The page has reloaded."
- **A Completed step:** "This step is Completed. To change it, set it back to In progress with Update."
- **A finished checklist:** "This setup is finished, so it can't be changed here. Change it in the Admin Portal and ask their manager to correct the record."
- **Too many:** "You've made 30 changes in Google and RingCentral in the last hour. Try again later this hour." The count is shared with Google's (onboardingLimit).

### Focus and what is announced
- **One role="status" line** under the checklist's header gives each press's result ("Bought and assigned 9:20 AM: (555) 010-0142 to ext. 118.") or its refusal. It stays until the next action.
- **After Buy and assign:** focus moves to the RingCentral step's new line, then its Update. After Save in RingCentral: to the recording step's line.
- **After "taken":** focus moves to the alert inside the dialog. The set read again has nothing picked, and Buy and assign is disabled until IT picks a number.
- **After no new numbers:** focus stays on Area code.
- **After Change set or Show 60 / 100:** the count line announces the new set; focus stays on the button.
- **While the list loads:** the dialog's body is aria-busy and says "Reading RingCentral…".

### Kept, and never kept
- **Kept:**
  - RC_ACTION entries in the checklist's activity;
  - the switch, with when it was first turned on (changesOnAt, kept after turning off) and who did it;
  - the change test's safe codes, the plan, the announcement read, and the fingerprint of the tested credential;
  - in section 85's copy, by the same named pick: a nullable `recorded` on rc_directory_users (slice 6), and nullable `smsSender` and `smsCampaign` on rc_numbers (slice 7).
  - The copy's new columns follow section 85's rules: latest read only, kept only for users and numbers the read already keeps, and emptied with the copy (checks off, credential removed, 30 days without a good read). NULL means not read yet, and the line then says nothing.
  - **rc_number_buys** (slice 5): one row per buy or add: kind (BUY or ADD), account (connectionId, null for the main company), the workspace day, state (PENDING, DONE, UNKNOWN or CHECKED), the checklist's kind and id, the number, createdAt. It is the day's count and the UNKNOWN block. Rows are kept 90 days, then deleted by the nightly job.
  - One line is added to docs/areas/admin.md › Keeping records (RC_ACTION entries as today; rc_number_buys 90 days).
- **The sets of new numbers** are never stored or logged; only the bought one is kept, on the step.
- **Never:** calls, recordings, SMS content, emergency addresses, passwords, account-wide recording settings (read only), Number Inventory or releasing numbers. Logs never hold a credential, a name, a number or RingCentral's response.
- **Claude:** nothing new is sent.

### Messages and alerts
- No Telegram, email or bell.
- **Overview › Needs you,** for a refused change credential: "RingCentral refused the workspace's change sign-in. Add to RingCentral, Choose a number and Change recording are hidden until an administrator runs Test changes in Settings › RingCentral. The checks still run." The change JWT's expiry reminder is the read JWT's item, per credential.

### Migration and rollback
- **Slice 4, RingCentralChanges** (next free timestamp), adds to rc_settings:
  - changesOn (NOT NULL DEFAULT false), changesOnAt and changesOnBy;
  - the change test's codes, plan and fingerprint, and the announcement read.
  - It also adds a nullable rcActionUntil to it_onboarding_requests and it_removal_requests.
  - Its rollback refuses once changesOnAt was ever set, or any RC_ACTION entry exists. The rollback test asserts the refusal.
- **Slice 5, RingCentralNumberBuys** (next free timestamp) creates rc_number_buys, with an index on (connectionId, day) and a unique index on the checklist for state PENDING or UNKNOWN, so a checklist can't have two open buys. Its rollback refuses once any row exists. The rollback test asserts the refusal.
- **Slice 6** adds `recorded` and **slice 7** adds `smsSender` and `smsCampaign`, all nullable copy columns. Their rollbacks drop them (a copy, refilled by the next read).
- **rc_connections** (Part 1, slice 1b) gains the switch, test codes, fingerprint, encrypted change secret and JWT, and testNumbers, in the same slice 4 migration, numbered above 1b's. Its rollback refuses once any connection's changes were turned on or an MC change credential is stored.

### During the deploy
- The API goes first. An older API answers 404 for `ringcentral/changes`, so the web hides the buttons and the Changes card. An older web shows no buttons.
- Changes are turned on only once both are live.
- An older API's hourly read writes the copy without the new columns, so they go back to NULL and the lines say nothing until the next read by the newer API.
- **To roll the API back,** follow the one rollback rule in Rules for both parts: turn every account's checks and changes off first, and never go below slice 2b's code. The migration stays: its rollback refuses once changes were used.

### Staging
- **Per account:** the main account's test users and numbers come from the server's settings (RINGCENTRAL_ONLY_EMAILS, RINGCENTRAL_TEST_NUMBERS). Each MC connection on staging holds its own test users and test numbers, and both are required before its changes can be turned on.
Staging writes to the real RingCentral account, so it fails closed:
- validateEnvironment refuses RINGCENTRAL_CHANGE_* on staging unless RINGCENTRAL_ONLY_EMAILS is set. It refuses RINGCENTRAL_TEST_BUYS in production. (RINGCENTRAL_TEST_NUMBERS stays for the recording checks on the test users' existing numbers.)
- **The staging test is real, and the user decided how (Dec 23):** one RingEX license is bought in the Admin Portal for the test; the workspace adds one test user with it (Add to RingCentral) and, once NumberLookup is granted, buys one number for that user. Then the user deletes the test user, number and license in the Admin Portal. Staging may add or buy only while RINGCENTRAL_TEST_BUYS allows it (one count per day across every staging account, default 0, covering adds and buys, refused before RingCentral is asked; a test proves 0 refuses before any RingCentral call), and only for an email in the test list.
- Before any RingCentral call, the service refuses any change whose user's email isn't in RINGCENTRAL_ONLY_EMAILS. An empty list allows nothing.
- Every new read keeps only listed test users and their numbers, dropped in the pick before anything is stored, counted or logged. A set of new numbers holds no one's details, so it isn't cut. A read that can't be filtered isn't run on staging.
- A test like section 85's proves that a fake answer with a non-listed user leaves no trace.

### Live demo
- An MC example: Riley Stone at Bluebird gets a new number bought in Bluebird's RingCentral, and the step says "Bought and assigned in Bluebird's RingCentral".
- Riley Stone's setup offers Choose a number, with fictional new numbers (555-01xx) in Illinois and Texas, 312 and 708 mixed.
- After Buy and assign, the RingCentral step shows "Bought and assigned in RingCentral".
- Recording is on after a press.
- SMS shows Not in the SMS campaign, with the IT guide.
- Casey Hart's removal offers Change recording in RingCentral, with both switches on.
- Riley Stone's setup can also start with no RingCentral user, offering Add to RingCentral.
- Settings shows Changes on.

### Not included
- Number Inventory (the account's unassigned numbers), porting or releasing numbers.
- Choosing or buying a license, and adding Video Pro+ or Video Pro users (RingCentral's API can't); deleting users.
- Taking a number off a user, or changing a number someone already has.
- Deleting users (the role could; the workspace never does).
- Disable and Enable (option B).
- Restores (coming back from leave): their number and recording stay by hand.
- Adding to or removing from the SMS campaign (no API).
- On-demand recording and account-wide recording settings (read only).
- Call queues.
- Reading or playing recordings.

### To verify in slice 4, on staging with each account's test user
1. **Before slice 5:** the user asks RingCentral for NumberLookup for each change app, and RingCentral gives the search and order calls. Without it, slice 5 isn't built.
2. That buying gives the user the number as its direct number, and whether it costs more than the user's included number.
3. That the state and location lists answer for our account, as "area code - city".
4. Bulk-assign's real permissions, and whether the recorded list gives a direction.
5. The announcement settings' fields (inbound greeting, outbound announcement or tones).
6. That the change role can't do more than listed.
7. The plan, from service-info: Test changes reads it, so nobody has to tell the workspace. It matters only for recording (Advanced or Ultra).
8. That Add to RingCentral takes a free RingEX license, and what RingCentral answers when none is free; whether RingCentral support offers a role right that adds users without deleting them (used instead if so); and that RingCentral support grants Edit Accounts to each change app.
9. The user confirms the staff SOP says calls are recorded, and whether team leads are recorded (before slice 6).

Then the user confirms which of slices 5–7 are worth building (default, confirm).


## Decisions (default, confirm), for both parts
1. **A private app per account,** read and change alike, not one public app. Decided Dec 23.
2. **A number in two accounts:** every copy table and mark is keyed per account, and the number shows "In two accounts".
3. **The emergency administrator:** on the main account, only turning checks and changes off. Nothing of MC connections.
4. **No email domains on a connection:** the expected account comes from the account at another company, then the MC's Google domain, then the main domain.
5. **Its own encryption key,** RINGCENTRAL_KEYS_ENCRYPTION_KEY, for every MC secret and JWT, read and change alike.
6. **Any of our MCs,** one connection each, connected by an administrator; **any MC can go first** (the user, Dec 23).
7. **Adding and replacing credentials work on a phone too.**
8. **A separate change credential per account** ("UGEM Workspace Change"), never a wider role on the read one.
9. **Choose a number only for someone with no number yet,** buying a new number in their own account, as Select Number › New Numbers does, with nothing set up in the workspace. Changing a number stays in the Admin Portal.
10. **New numbers only, no Number Inventory** (the user, Dec 23). It needs RingCentral's NumberLookup permission, which the user asks RingCentral for before slice 5. At most 5 buys a day per account, and on staging only approved test buys.
11. **SMS is read and guided** by IT's own guide, never switched (no API).
12. **Inbound and outbound are separate switches** (the user, Dec 23); the company rule turns both on, on Advanced or Ultra, only while that account tells callers. The user confirms the SOP says so before recording is built, and whether team leads are included.
13. **Turning changes on needs a passed test of that credential and a fresh code;** off never does.
14. **Build in the order below** (MC parts first, then changes), and pick among slices 5–7 after slice 4's staging results.

## Slices (one order for both parts)
1a. **Per-account keys** (1 day), Part 1's slice 1a. The emergency administrator's main switches (checks and, later, changes) are off-only.
1b. **MC connections** (2 days), Part 1's slice 1b.
1c. **Replace and Overview** (1 day), Part 1's slice 1c.
2a. **Checks per MC** (2 days), Part 1's slice 2a.
2b. **Compared with RingCentral per account** (2 days), Part 1's slice 2b.
4. **Change credentials** (2 days):
   - the main account's (server settings) and each MC connection's optional one (encrypted, with its add, replace and remove rules);
   - Test changes per account;
   - the switch per account;
   - the routes;
   - the RC_ACTION record;
   - the AGENTS.md line.
   No buttons yet.
5. **Choose a number** (2 days, only once RingCentral has granted NumberLookup): per account, State, Area code and the set of new numbers from RingCentral, Buy and assign in three steps with the lease and the day's count. Built last, once RingCentral has granted it; until then the step carries the Admin Portal guide and Use these.
5b. **Add to RingCentral** (1 day): the two-step dialog, the user added with a free RingEX license, its refusals and Activity entry. Needs only Edit Accounts.
6. **Recording** (1 day): per account, two switches, each with its announcement check, and the `recorded` copy column (per direction).
7. **SMS line** (1 day): the copy columns, the line, the DIFFERS rule and the IT guide.

**Build order for the changes:** 4, 5b, 6, 7, then 5 when RingCentral grants NumberLookup. Slice 3 is left unused on purpose, so the slice numbers in both reviews still match. The order is fixed (see Rules for both parts).
