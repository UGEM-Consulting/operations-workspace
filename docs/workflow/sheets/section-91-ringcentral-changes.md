# Rules sheet: Section 91, RingCentral changes from IT's checklists: numbers, SMS and call recording

**Status:** drawn Dec 22, 2026, for approval, together with the screens (Design System section 91, group "RingCentral changes": the RcAct… screens). This is the first section that changes RingCentral. Section 85 (read-only checks) and section 89 (other MCs' accounts) stay as they are. Option B (Disable and Enable) is still separate. This section's buttons sit beside it and never disable or enable a user.

**Why:** the user asked on Dec 22: "I need to be able to choose number based on type of user, state, city, area code. Also, add/remove to SMS, enable outbound/inbound call recordings."

### What RingCentral's API allows (checked Dec 22, 2026; RingCentral's public API spec and guides)
| Task | By API? | How |
|---|---|---|
| **List the account's unassigned numbers** | Yes | `GET /restapi/v2/accounts/~/phone-numbers?usageType=Inventory` (Heavy group, 10 a minute). It returns no city or state. Area code is a filter (`phoneNumber=+1312*`). The v1 number record has a location ("City, State") for US local numbers, **but whether it answers for inventory numbers is unconfirmed**. |
| **Give a user a number from inventory** | Yes, but "Limited" | `PATCH /restapi/v2/accounts/~/phone-numbers/{id}` with `usageType: DirectNumber` and the user's id. Needs the **Edit Accounts** app permission and the role permission **Edit Company Phone Numbers**. Community reports say RingCentral once had to switch it on for an account. |
| **Put a user's number back into inventory** | No | Only by deleting the phone line or the user, which this workspace never does (section 40 keeps numbers with the disabled user). |
| **Buy new numbers** (by area code, state, city) | No | Not in RingCentral's public API. Bought in the Admin Portal. |
| **Turn SMS on or off for a user or number** | No | SMS comes from the number being in the account's approved 10DLC (TCR) campaign. Numbers are added to or removed from the campaign in the Admin Portal, by a Super Admin. The API can **read** whether a number can send SMS (its features, and its sms-configuration). |
| **Record a user's calls, inbound, outbound or both** | Yes, but "Limited" | `POST /restapi/v1.0/account/~/call-recording/bulk-assign` with added, updated and removed users and a direction (Inbound, Outbound, All). **Automatic recording needs the Advanced or Ultra plan**, so not Core. Reading back each user's direction isn't documented; the list shows who is recorded. |

**What this means:**
- **Choose a number:** a button picks from the account's own unassigned numbers. Buying new numbers stays in the Admin Portal, and the picker links there when nothing fits.
- **SMS:** the workspace shows whether the number can send SMS. Adding a number to the campaign, or removing it, stays by hand in the Admin Portal. The step carries a guide.
- **Recording:** buttons turn inbound and outbound recording on (setup, restore) and off (removal), on Advanced or Ultra only.

### The second credential (default, confirm)
These changes need much more than the read-only role. So they use a **separate app and integration user per account**, never the read one:
- An integration user, "UGEM Workspace Change", with a custom role "Workspace change" holding Edit Company Phone Numbers, the call recording permission, and viewing users. Nothing else, and never a Super Admin.
- A private JWT app, "UGEM Workspace change", with Read Accounts and Edit Accounts.
- **Risk:** a leaked change credential could move any of that account's numbers between users, and change who is recorded. It can't create or delete users, buy numbers, read calls or change passwords.
- Keeping it apart means the read checks keep working when the changes are switched off or the change credential is removed. It also means the read credential never needs more rights.
- **The main account:** RINGCENTRAL_CHANGE_CLIENT_ID, RINGCENTRAL_CHANGE_CLIENT_SECRET and RINGCENTRAL_CHANGE_JWT, in the server's settings only. All three or none.
- **Each MC (with section 89):** an optional second set of credentials on the connection, encrypted the same way. The alternative, which isn't recommended, is giving the one integration user the wider role.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | The buttons on setup, restore and removal checklists, while that account's changes are on | Choose a number, Turn on recording, Turn off recording, Record SMS done by hand |
| System administrator | The same, plus Settings › RingCentral › Changes and Number rules | The same, plus the switch (with a fresh authenticator code to turn on), Test changes, and editing Number rules |
| Emergency administrator | Settings, the lines | Turning changes off only. No buttons |
| GM | The lines | Nothing |

Everyone else gets nothing, View only included. The routes answer 403. Every press is a POST carrying only the checklist's id and version (and the chosen number's id for Choose a number). It never carries a RingCentral user id, which the API works out from the checklist.

### Choose a number (RcActPickerScreen)
- **Where:** the RingCentral step of a setup or restore. It shows once the person's RingCentral user is found (by company email, as Use these finds it) and has no direct number recorded here, or IT wants another one.
- **Filters:**
  - **User type**, which fills in the rest from Number rules.
  - **State**, **City**, **Area code**.
  - **Number rules** (Settings, per account): each user type (Dispatcher, Support, Team lead) gets preferred area codes, in order. For example, Dispatcher: 312, 773; Support: any.
- **The list:** the account's inventory, read when the dialog opens and at most once a minute, each with:
  - its area code;
  - its state, from a fixed area-code table (the NANP plan, kept in the web);
  - its city, only if RingCentral gives a location (to verify in slice 1). Without it, City filters nothing and says "City isn't known for these numbers".
  - Toll-free numbers are left out unless asked for.
- **Assign:** IT picks one and presses **Assign (555) 010-0164 to Riley Stone**. The workspace then:
  1. reads that number again, and refuses if it is no longer in inventory;
  2. calls PATCH;
  3. reads the user back;
  4. records the number and extension on the step in the same transaction as the press (the step stays In progress until IT completes it). The checklist's activity gets an RC_ACTION entry: who, when, Assign, the number, the extension and RingCentral's answer code.
- **No number fits:** the dialog says so, offers to widen the filters, and links to the Admin Portal to buy numbers. The workspace never buys one.
- **Changing a number:** only on an open setup or restore, before the step is Completed. The old number goes to whoever RingCentral says. The workspace can't put it back into inventory, so the dialog says the old number stays on the user until IT moves it in the Admin Portal.

### Call recording (RcActRecordingScreen)
- **Setup and restore:** **Turn on recording** opens a dialog with Inbound and Outbound, both ticked (the company rule), then calls bulk-assign.
- **Removal:** **Turn off recording**, both directions, as RINGCENTRAL_OFF lists it.
- **The step's line:**
  - After a press: "Recording on in RingCentral: inbound and outbound (set by the workspace Dec 22)".
  - Otherwise, from the recorded-users list: Recorded, or Not recorded. The direction can't be read back, so the line says "direction not shown by RingCentral".
- **Hidden on Core:** recording buttons don't show while Test changes finds the account on Core. The step stays by hand: "Automatic recording needs the Advanced or Ultra plan".

### SMS (RcActSmsScreen)
- **Read only:** the step's line says whether the number can send SMS. That means it has the SmsSender feature and its campaign is Confirmed ("In the SMS campaign"). Otherwise it says "Not in the SMS campaign". This comes from the same hourly read.
- **Adding to or removing from SMS stays in the Admin Portal**, by a Super Admin. The step has a "How to do it" fold-out with the exact Admin Portal clicks for adding a number to the campaign (setup) or removing it (removal).
- **Record:** IT records it with Update, as today. The next read confirms it. A Completed step whose number RingCentral says isn't in the campaign is a DIFFERS line, as section 85's lines are.

### Refused, and why (RcActRefusalsScreen; the words, never a code)
- **Changes off,** or no change credential → the buttons don't show. A direct request gets "Changes in RingCentral are off. An administrator turns them on in Settings › RingCentral."
- **The number was taken meanwhile** → "(555) 010-0164 was just given to someone else in RingCentral. Pick another." The list reloads.
- **The person's user isn't found** → "Riley Stone has no RingCentral user with riley.stone@bluebird.example.test. Add the user in the Admin Portal first."
- **A RingCentral administrator's user** → "Change it by hand in the Admin Portal."
- **The number is held by someone here** → refused, naming them, as Use these is.
- **Recording on Core** → "Automatic recording needs the Advanced or Ultra plan."
- **RingCentral refuses for permission** (the call is "Limited" and not switched on for the account) → "RingCentral didn't allow this change for our app. Do it by hand in the Admin Portal; Test changes says which permission is missing." Nothing is recorded.
- **A stale checklist** → "Someone else changed this checklist. The page has reloaded."
- **Too many presses:** more than 30 per person per hour, counted with Google's. Inventory reads: once a minute per account.
- **Every refusal comes before any RingCentral call,** and the checklist version is checked again after it.

### Kept, and never kept
- **Kept:**
  - the RC_ACTION entries in the checklist's activity;
  - Number rules per account (user type, area codes in order);
  - the switch, with who turned it on and when;
  - the change credential's last test as safe codes.
- **Inventory** is never stored. It is read for the dialog and dropped.
- **Never:** calls, recordings, recording files, SMS content, emergency addresses, passwords. Recording settings for the whole account (on-demand, announcements, retention) are never changed. Logs never hold a credential, a name, a number or RingCentral's response.
- **Claude:** nothing new is sent.

### Messages and alerts
No Telegram, email or bell. A press shows in the checklist's status line ("Assigned 9:20 AM: (555) 010-0164 to ext. 118") and its activity. A refused change credential shows on Overview under Needs you, as the read credential's refusal does.

### Migration and rollback
- **RingCentralChanges** (next free timestamp) adds:
  - on rc_settings and rc_connections: changesOn, changesOnBy and changesOnAt, the change test's codes, and the plan read at test (Core, Advanced or Ultra);
  - a table rc_number_rules (connectionId nullable, user type, area codes in order, version, UNIQUE (connectionId, user type) NULLS NOT DISTINCT);
  - rc_connections: the encrypted change secret and JWT, for MCs (section 89).
- It is additive. The rollback refuses once changes were turned on or a rule exists.

### During the deploy
API first. An older API answers 404 for the change routes, so the web hides the buttons and the Changes card. An older web shows no buttons. Changes are turned on only once both are live. No quiet time.

### Staging
- Staging uses its own change app and JWT, on the same real account as its read credential. Changes are allowed only:
  - on the listed test users (RINGCENTRAL_ONLY_EMAILS, or a connection's own list);
  - with numbers in RINGCENTRAL_TEST_NUMBERS: a short list of inventory numbers set aside for testing. Without it, Choose a number lists nothing.
- Recording is turned on and off for the test user only.
- Before production, each call (assign, bulk-assign, the inventory read and the location) is tried once on staging. Any "Limited" call RingCentral refuses is reported to the user before the slice ships.

### Live demo
- Riley Stone's setup offers Choose a number, with numbers in two area codes.
- Recording is on after a press.
- SMS shows Not in the SMS campaign, with the guide.
- Casey Hart's removal offers Turn off recording.
- Settings shows Changes on and the Number rules.

### Not included
- Buying, porting or releasing numbers.
- Putting a number back into inventory.
- Creating or deleting users.
- Disable and Enable (option B).
- Adding to or removing from the SMS campaign (no API).
- On-demand recording and account-wide recording settings.
- Call queues.
- Reading or playing recordings.
- Anything for staff outside IT.

### To verify in slice 1, on staging with the test user
1. That PATCH assigns an inventory number to the test user on our account, or RingCentral support has to enable it.
2. Whether the v1 number record gives a location for inventory numbers (City and State).
3. The exact permissions bulk-assign needs, and that the role above is enough.
4. That the change role can't do more than listed. Test changes warns, as the read test does.
5. The plan, read from service-info.

### Decisions (default, confirm)
1. **A separate change app and integration user per account,** not a wider role on the read one.
2. **Choose a number uses inventory only;** buying stays in the Admin Portal.
3. **City comes from RingCentral's location only;** state from the area code.
4. **Number rules by user type,** per account, set by administrators.
5. **SMS is read and guided, not switched** (no API).
6. **Recording is set to inbound and outbound on setup and restore, and turned off on removal.**
7. **Turning changes on needs a fresh authenticator code;** off never does.
8. **The main company's account first;** MCs follow section 89 once it is built.

### Slices
1. **Change credential** (1–2 days): the settings, Test changes (permissions, plan, the Limited calls tried read-only), the switch, and the RC_ACTION entry. No buttons yet.
2. **Choose a number** (2 days): the inventory read, the area-code table, Number rules, the dialog, Assign and its refusals.
3. **Recording** (1 day): Turn on and Turn off recording, and the line.
4. **SMS line and guide** (1 day): the SMS line from the read, the DIFFERS rule and the Admin Portal fold-out.
