# Rules sheet: Section 75, Google Workspace for other MCs' domains

**Status:** drawn Dec 14, 2026; **approved by the user Dec 15, 2026 with every suggested default** (decisions 1–6 and every "(default, confirm)" below), together with the screens (Design System section 75, group "Google Workspace": the McGoogle… screens, revised after a UX review Dec 14). Slices 1 (connections), 2 (checks), 3 (actions) and 4 (sign-in) built Dec 15. In slice 3 an MC’s Delete stays by hand (the screens list Create, Restore, Archive or Suspend and a new password for MCs), and only the license tick is required to turn the actions on, as the refusals below say; the forwarding tick is shown and recorded. AGENTS.md's scope line is updated in slice 1.

**Why:** many dispatchers' company emails are at other MCs' own domains. Each of those MCs has its own Google Workspace account, separate from the main one (docs/google-workspace-plan.md, decision 13). Today those emails show as "checked by hand", and IT does every step in each MC's Admin console. The user decided on Dec 10 to connect the main account first and the others later, one at a time. On Dec 14 the user answered this section's four questions:
- Design for any number of MCs.
- IT has super admin in each MC's Google account.
- Each MC gets the checks, the one-click actions and Sign in with Google.
- Each MC's key is stored encrypted per connection, not in Render.

**What this approval authorizes (AGENTS.md scope):**
- Reading the directory of each connected MC's Google account.
- One-click actions there, **creating Google user accounts included** (external accounts).
- Sign in with Google for staff whose email is at a connected MC's domain.
- Storing each connection's service account key and OAuth client secret **encrypted in the database**. This is an explicit exception to "secrets only in host settings". It covers those two secrets only.
- Each MC is still connected one at a time. An administrator does it in Settings, after IT has done that MC's Google-side steps. **(default, confirm)**: this approval covers any of our MCs. The alternative is that each MC needs the user's written word before it is added.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator | Settings › Google Workspace: the main connection and every MC connection | Add, test, turn parts on and off, replace a key, remove a connection. Adding a key, replacing it and turning on actions or sign-in each need a fresh authenticator code. |
| IT specialist | Checklist lines and buttons for emails at a connected domain. Compared with Google, with a domain picker. | Read Google now (per connection), Check Google now, the one-click actions, Mark as known |
| GM | Checklist lines only, as for the main domain | Nothing |
| Staff with an email at a connected MC domain | The Sign in with Google button and the Account security card | Link and unlink their own Google account, sign in with it |
| Everyone else (dispatch managers, team leads, Safety, Claims, view-only, the emergency administrator) | Nothing new | Nothing. Routes answer 403, or 404 as for the main settings. |

### Connection states
One connection per MC Google account. It is named by one primary domain and tied to one MC from Lists › MCs (accounts-only MCs allowed). The main company connection stays as it is: it comes from Render's settings (GOOGLE_SERVICE_ACCOUNT_KEY_BASE64, GOOGLE_WORKSPACE_DOMAIN), is listed first and can't be removed here.
- **Not tested:** the key is saved and every part is off. Only Test connection works.
- **Ready:** the last test signed in and read users. Checks can be turned on.
- **Checks on** → **Actions on** (needs checks on, a passed test of the change role, and that MC's own license and forwarding confirmations) → **Sign-in on** (needs that MC's OAuth client and checks on).
- **Needs a new key:** Google refused the key (TOKEN_HTTP_400/401, or the key is disabled or deleted). Reads stop and buttons hide. The parts stay switched on and resume after Replace key and a passed test.
- **Removed:** the key and OAuth secret are deleted at once, along with the stored reads, known marks and sign-in links for that domain. The connection row stays as history (domain, MC, who added and removed it, when). Those emails go back to "checked by hand". Adding the domain again starts at Not tested.
- Turning checks off turns actions and sign-in off, as for the main connection.

### Refused, and why
- **Domain:** the main company's domain → "That's the main connection." A domain already connected → 409. Not a valid domain → 400. No MC chosen → 400. An MC that already has a connection → 409 ("one Google account per MC") **(default, confirm)**.
- **Key:** not a service account key (no `type: service_account`, no private key) → 400. The same service account as the main connection or another MC's → 400 ("each MC needs its own service account, so a leak reaches one company"). A key larger than 8 KB → 413.
- **Encryption not set up:** with no GOOGLE_KEYS_ENCRYPTION_KEY in Render, Add connection and Replace key are refused (503): "Add GOOGLE_KEYS_ENCRYPTION_KEY in the API's settings first." That variable must be 32 random bytes and differ from the session, BFF, MFA and PII keys (validateEnvironment). The main connection keeps working without it.
- **No fresh code:** adding or replacing a key, or turning on actions or sign-in, without the administrator's authenticator code → 403, and the dialog asks again.
- **Turning parts on:** checks before a passed test → 409. Actions without checks, without a passed change-role test, or without that MC's license tick → 409. Sign-in without its OAuth client, or without checks → 409. Turning anything off is never refused.
- **On a phone:** adding a connection and replacing a key need a key file, so they're offered on a computer only. Switches, Test connection and Remove work anywhere.
- **A stale version** (someone else changed the connection) → 409, and the page reloads.
- **Actions:** each rechecks that the email's domain still belongs to a connection with actions on, and that the connection isn't Needs a new key → 409 "Do it by hand in <MC>'s Admin console." Otherwise exactly the main rules (units, Create waits for licenses, kept emails, the GM sees no buttons, 30 per person per hour, counted across every connection).
- **Removing a connection** while its read runs waits for the read (the lease), then removes. Removing while a one-click action runs: the action finishes, then removal goes ahead.
- **Sign-in:** a Google account whose `hd` isn't the connection's domain, or a domain whose sign-in is off → refused, as NOT_LINKED or DOMAIN_OFF. Passwords still work.
- **Staging:** connections may be added for a test MC Google account only. Staging has its own encryption key, so a key copied from production can't be read there. Never a production key.

### Kept, and never kept
- **Kept per connection:**
  - Domain, MC, label.
  - The service account's email and key ID, both shown.
  - The key, encrypted: AES-256-GCM with GOOGLE_KEYS_ENCRYPTION_KEY, a random IV, and the connection's ID and domain as associated data, so a key can't be moved to another row.
  - The OAuth client ID, shown, and its secret, encrypted the same way.
  - Who added the key and when. An "about to expire" date: 90 days after it was added, the policy each MC's Google Cloud project is asked to set.
  - The part switches. The Dispatch group: optional, empty means no group checks for that MC **(default, confirm)**. The two Admin console ticks, with who and when. The last test's results as safe codes. Last read, lease and failure code.
- **Stored reads:** the same fields as the main connection, in the same tables, with a connection column. Each connection's hourly read replaces only its own rows. Only the latest read is kept.
- **Never:** the key or secret in plain text anywhere. That means no logs, events, error messages, API answers, the page after saving, backups outside the database, staging or the demo. Google's messages and addresses never go into logs either. Phones, recovery details and mail are never read. Passwords from Create or new-password are shown once and never stored.
- **Events:** GOOGLE_CONNECTION_ADDED, _CHANGED (field names only), _KEY_REPLACED (key ID only) and _REMOVED. These are staff security events. Actions stay GOOGLE_ACTION entries in the checklist's activity, now naming the domain.

### Messages and alerts
- No Telegram or email messages.
- **Needs you** (administrators): "Replace the Google key for <MC>". It shows 14 days before the 90 days end **(default, confirm)**, and at once when a connection becomes Needs a new key.
- **System health:** one GOOGLE_READ line per connection.

### Migration and rollback
GoogleMcConnections (next free timestamp above dev's newest) adds:
- the table google_connections;
- a nullable connectionId on google_directory_users, google_group_members, google_known, google_missed and staff_google_links (NULL means the main connection).

It is additive. The main connection's read changes to delete and replace only the rows where connectionId IS NULL. Its rollback refuses while any connection exists, removed ones included.

GoogleMcChecks (slice 2, 1793740000000) adds each connection's read state to google_connections (its Dispatch group, the read lease, the last read and failure, the group's read), and makes a stored group member unique per connection rather than per email (an outside member can be in two groups). Its rollback refuses once an MC's checks were used (a Dispatch group set, or members or marks stored for an MC): it would lose the group setting and could not restore the email-only key. A known mark stays one per kind and email (older instances upsert on that key), so a mark another account holds is never moved (409).

GoogleMcActions (slice 3, 1793750000000) adds each connection's two Admin console ticks with who and when, and changeRolePassedAt (its test's last change-role pass). Additive; its rollback refuses once an MC's actions were turned on, ticked or their change role tested. Don't replace an MC key during this deploy: an older instance's Replace key doesn't clear changeRolePassedAt.

### During the deploy
- Deploy the API first. An older API answers 404 for the new routes, and Settings shows only the main card, as today.
- An older API's main read replaces every row in google_directory_users. That would delete MC rows, but there are none until an administrator adds a connection after the deploy. **Add the first connection only once the deploy has finished.** Later deploys are safe, since both versions read per connection.
- An older web ignores the domain picker and the new fields. Once an MC's checks are on, an older web (only during a deploy) shows that MC's checklist lines and its rows in Compared with Google without the account picker.
- **Slice 4, an accepted limit (review, Dec 15):** the login page never lists connected domains, but the address Start returns for a typed email carries the chosen company's client and hd, so someone probing emails one at a time could learn whether a domain's sign-in is on. Picking the company's Google by domain can't hide that; the per-address limit on starts (100 per 15 minutes) bounds it. With only one MC's sign-in on and the main company's off, the button goes straight to that MC's Google.
- **Slice 4:** deploy the API, then the web, and turn on an MC's Sign in with Google only once both have finished. With two companies' sign-in on, a login page still running older code asks Google without an email and gets "Enter your work email first" (the password form still works). A sign-in begun at an MC's Google and finished on an older API instance fails safely (Google refuses the code for the main client); the person tries again.

### Live demo
Settings needs:
- the main connection;
- "Lakeside Carriers" (lakeside.example.test), with every part on;
- "Ridgeline Freight" (ridgeline.example.test), with checks only;
- "Harbor Line" (harbor.example.test), at Needs a new key.

Also needed:
- a setup checklist for an email @lakeside.example.test showing Confirmed in Google and Create;
- Compared with Google with the domain picker and per-domain counts;
- the email-first sign-in step.

Adding a key in the demo says that the demo keeps nothing.

### Not included
- Moving the main connection's key out of Render: it stays where it is.
- Secondary or alias domains of one MC account: one domain per connection.
- Delete (section 71 part B, slices 2 and 3), auto-reply, forwarding, and group changes by button: these follow the main connection's own approvals and slices, never ahead of them. Part B's forwarding follow-up after a removal (built on dev Dec 14) doesn't need Google, so it already works for MC emails and nothing changes there.
- An MC we don't have super admin for: it stays by hand.
- One key shared by several MCs.
- Domain-wide delegation.
- Applicants, drivers and truck owners signing in with Google.
- Matching a person across domains, for example someone with emails at two MCs. Each email is checked against its own domain.

### Decisions (default, confirm)
1. **Sign in with Google uses one OAuth client per MC, created "Internal" in that MC's Google Cloud project, with its secret stored encrypted.** The main client is Internal, so it can't sign in another organization's users. When more than one connection has sign-in on, the login page's button asks for the work email first. It then picks the client by domain, never says which domains are connected, and sends unknown domains to the main client, where Google refuses them.
2. **Units are the same names in every MC account** (/Dispatch, /Support, /Leavers). Each connection's test checks its own.
3. **The approval covers any of our MCs.** Each is connected by an administrator after its Google-side steps.
4. **The Dispatch group is optional per MC.**
5. **The key reminder comes 14 days early.**
6. **One connection per MC.**

### Slices
1. **Connections** (2 days): the table, the encryption key, Settings' list, Add connection (the Google-side steps, key paste with code), Test, Replace key, Remove. Every part stays off, and nothing reads Google yet except Test.
2. **Checks** (2–3 days): per-connection reads, leases and locks; checklist lines for MC emails; Compared with Google's domain picker; Staff accounts; System health; the key reminder.
3. **Actions** (2 days): offers and calls through the email's connection; per-MC confirmations; History names the domain.
4. **Sign-in** (2 days): the OAuth client per MC, the email-first step, `hd` per connection, linking for MC emails.
