# Rules sheet: Section 91, RingCentral changes from IT's checklists: numbers, SMS and call recording

**Status:** drawn Dec 22, 2026; revised after its design review the same day (docs/reviews/section-91-ringcentral-changes-design.md). For approval, together with the screens: Design System section 91, group "RingCentral changes", the RcAct… screens. This is the first section that changes RingCentral. Section 85 (read-only checks) stays as it is. Option B (Disable and Enable) is still separate. Other MCs' accounts (section 89) get these changes only in a later slice, after section 89 is built.

**Why:** the user asked on Dec 22: "I need to be able to choose number based on type of user, state, city, area code. Also, add/remove to sms, enable outbound/inbound call recordings." They then said what they meant: the picker RingCentral itself shows (numbers available by state, city and area code), with **no area codes to set up in the workspace**. So there are no Number rules; the type is the number's type (Local or Toll-free), as in RingCentral's own picker.

### What RingCentral's API allows (checked Dec 22, 2026; RingCentral's public API spec and guides)
| Task | By API? | How |
|---|---|---|
| **List the account's unassigned numbers** | Yes | `GET /restapi/v2/accounts/~/phone-numbers?usageType=Inventory` (Heavy group, 10 a minute). It returns no city or state; area code is a filter. The v1 number record has a location ("City, State") for US local numbers. Whether it answers for unassigned numbers is unconfirmed. |
| **Give a user a number from those** | Yes, "Limited" | `PATCH /restapi/v2/accounts/~/phone-numbers/{id}` with `usageType: DirectNumber` and the user's id. It needs the app permission Edit Accounts and the role permission Edit Company Phone Numbers. RingCentral has had to switch it on for some accounts. |
| **Put a number back among the unassigned** | No | Only by deleting the phone line or the user. This workspace never does either (section 40 keeps numbers with the disabled user). |
| **Browse RingCentral's new numbers and buy one** (as the Admin Portal does) | No | The search and order calls (`number-pool/lookup`, `reserve`, provisioning) were removed from RingCentral's published API. They needed a restricted permission, NumberLookup, which RingCentral granted only on a written use case. Bought in the Admin Portal. The only public way to get a new number is a new line with a number RingCentral picks in an area code (`devices/bulk-add`), and it can't be chosen. |
| **States, and the cities with their area codes** | Yes | `GET /restapi/v1.0/dictionary/state` and `GET /restapi/v1.0/dictionary/location?stateId=…` (city, area code and exchange), Light group. This is the same list RingCentral's own picker uses. |
| **Turn SMS on or off** | No | SMS comes from the number being in the account's approved 10DLC (TCR) campaign. Numbers are added to or removed from it in the Admin Portal, by a Super Admin. The API can **read** whether a number can send SMS. |
| **Record a user's calls, inbound and outbound** | Yes, "Limited" | `POST /restapi/v1.0/account/~/call-recording/bulk-assign`. It needs the **Advanced or Ultra plan**, not Core. The account's own settings, read with `GET …/call-recording`, say whether callers hear an announcement or tones. |

### Authorization (the AGENTS.md line added on approval)
"Changing the main company's RingCentral account from IT's checklists is authorized (section 91, approved <date>). It works through a second private app and integration user, "UGEM Workspace Change", with a role that can only view users, move numbers and set recording. It makes two changes:
- giving a checklist's person a number from the account's unassigned numbers;
- turning automatic recording, inbound and outbound, on or off for that person.

It also reads:
- the unassigned numbers, and their location;
- each kept number's SMS state;
- who is recorded;
- the account's recording announcement settings;
- the plan.

The recorded and SMS states are kept with section 85's copy. Recordings, call logs, SMS content, account-wide settings and buying or releasing numbers are never touched. Other MCs' accounts need section 89 and their own slice."

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | The buttons on setup and removal checklists, while changes are on | Choose a number, Turn on recording in RingCentral, Turn off recording in RingCentral |
| System administrator | The same, plus Settings › RingCentral › Changes | The same, plus turning changes on (with a fresh authenticator code) and Test changes |
| Emergency administrator | Settings and the lines | Turning changes off only. No buttons, no Test changes |
| GM | The lines | Nothing |

Everyone else gets nothing, View only included; the routes answer 403.

**Routes:** all under `ringcentral/changes`, never under `settings/`. There is one path per action:
- `PATCH ringcentral/changes` (the switch);
- `POST ringcentral/changes/test`;
- `GET ringcentral/changes/numbers/:requestKind/:id`;
- `POST …/:requestKind/:id/assign`;
- `POST ringcentral/changes/:requestKind/:id/recording-on`;
- `POST ringcentral/changes/:requestKind/:id/recording-off`.

`PATCH ringcentral/changes` is the only path added to EMERGENCY_EXACT, matched exactly. The service refuses changesOn:true and Test changes for the emergency administrator. The BFF allowlist and route-roles.json name each path and method exactly.

Every press carries only the checklist's id and version, plus the number's id for Assign. The API works out the RingCentral user from the checklist.

**Turning changes on** needs all of these:
- the last Test changes passed with the credential in use now. The workspace keeps a fingerprint of the tested credential, and a different one counts as untested: the buttons hide until it is tested;
- the role check found nothing beyond the listed rights, and the user isn't an administrator role;
- then the authenticator code, checked last, after every other refusal.

Turning off is never refused.

### The second credential (default, confirm)
- **What it is:** a separate private app and integration user, both named **"UGEM Workspace Change"**. The role, "Workspace change", can view users, edit company phone numbers and set call recording. Nothing else, and never an administrator role.
- **Risk:** a leaked credential could move the account's numbers between users and change who is recorded. It can't create or delete users, buy numbers, read calls or change passwords.
- **Why separate:** the read credential stays view-only, and the checks keep working when changes are off.
- **Where it lives:** RINGCENTRAL_CHANGE_CLIENT_ID, RINGCENTRAL_CHANGE_CLIENT_SECRET and RINGCENTRAL_CHANGE_JWT, in the server's settings only. All three or none.
- **How it runs:** the same RingCentralClient, made from this credential. Its expiry and refusal are Overview's existing items for each credential, not new kinds.
- **Option B,** if it is approved later, adds its permission to this role. It never adds a third credential.

### Choose a number (RcActPickerScreen)
- **When it shows** (default, confirm): on a setup's RingCentral step. Restores (coming back from leave) keep their number, so they never need it, and their recording stays by hand in these slices: leave checklists have no activity log to record a press in. The person's RingCentral user must be found (by company email, as Use these finds it), with **no direct number yet** and none recorded here. Changing a number someone already has stays in the Admin Portal, because the old number can't be taken off them again.
- **Step by step, as RingCentral's own picker works** (the user, Dec 22: "it should give me the state selection, based on state, cities, based on cities, area codes, based on area code, available number to pick"):
  1. **Type:** Local or Toll-free.
  2. **State:** RingCentral's list.
  3. **City:** that state's cities only.
  4. **Area code:** that city's codes only.
  5. **The numbers** in that area code, to pick from.

  - **Everything comes live from RingCentral:** the states, cities and area codes from RingCentral's own state and location lists, and the numbers from RingCentral's list of the account's unassigned numbers. Each list offers only the states, cities and area codes where the account has an unassigned number, so no choice leads to a dead end. The API puts the two together; the web calls only the one route.
  - **The dialog opens** with Type set to Local and State on "Choose a state". City says "Choose a state first" and Area code "Choose a city first", and where the numbers go it says "Choose a state, city and area code to see numbers." Area code's first choice is Any.
  - Each list waits for the one before it, and changing one clears the ones after it.
  - **Toll-free** hides State and City and offers the toll-free area codes the account has.
  - Nothing is set up in the workspace beforehand: no area codes per user type, no rules.
  - State comes from RingCentral's state list.
  - City comes from RingCentral's location list for that state, and gives the city's area codes and exchanges.
  - Area code offers that city's codes, or any.
  - A number matches a city by its area code and exchange (its first six digits), so City works even when RingCentral gives unassigned numbers no location.
  - The lists are read once a day and kept in memory only.
- **The list:** the account's unassigned numbers, read when the dialog opens and at most once a minute. The API returns each one with:
  - its area code;
  - its state and city, from RingCentral's location list by its area code and exchange (the API owns this match).
  The dialog only filters what it was sent. A role="status" line gives the count ("2 unassigned numbers in 312, Chicago"). It shows the first 10 matches, then Show more.
- **What the list is:** only numbers the account already owns and hasn't given anyone. New numbers are bought in the Admin Portal (see the table above).
- **No match:** the dialog says so, with **Clear the filters** and a link to the Admin Portal for buying numbers. The workspace never buys a number.
- **Assign (555) 010-0164 to Riley Stone** runs in three steps (as Google's actions do):
  1. **A short transaction:**
     - locks the checklist and checks its version;
     - runs every refusal;
     - takes a per-checklist lease (rcActionUntil, 2 minutes). A second press meanwhile gets "Someone is already changing RingCentral on this checklist."
  2. **The RingCentral calls, with no transaction open:**
     - read the number again; it must still be unassigned;
     - PATCH;
     - read the user back.
  3. **A second short transaction** writes the number and extension through the step's existing record, if the step's number is still what step 1 saw. Any other change to the checklist meanwhile doesn't stop the save. It moves the version and clears the lease. The lease is cleared on every outcome except UNKNOWN, which keeps it until it runs out.

  An RC_ACTION entry is always written, as its own insert if the step's write fails. It holds who, when, the step, "Assign", the number, the extension and the result (DONE, FAILED or UNKNOWN), with the same field names GOOGLE_ACTION uses. Activity shows it as "Number assigned in RingCentral". If RingCentral answered but the number couldn't be saved, the status line says what RingCentral did.

### Call recording (RcActRecordingScreen)
- **Setup:** **Turn on recording in RingCentral** asks first. It always means inbound and outbound (the company rule), with no tick boxes.
- **Removal:** **Turn off recording in RingCentral**, both directions. When RingCentral confirms, the press sets INBOUND_RECORDING and OUTBOUND_RECORDING in the removal's ringCentralOff record, in step 3's transaction, so completing the step works as it does today.
- **Callers must be told.** Before every Turn on, and in Test changes, the workspace reads (never writes) the account's recording settings: the inbound greeting, and the outbound announcement or tones. If either direction has no notice, Turn on is refused before RingCentral is asked to change anything: "Callers aren't told calls are recorded. Turn on the announcement for inbound and outbound calls in the Admin Portal first." The dialog says what the read found ("Callers hear an announcement on inbound and outbound calls · read 9:23 AM").
- **Who is recorded** (default, confirm): everyone set up as Dispatcher, Support or Team lead on Advanced or Ultra. **Before slice 3 is built, the user confirms that the staff SOP signed at onboarding says calls are recorded.** Until then no screen claims it.
- **The line:**
  - After a press: "Calls recorded in RingCentral · inbound and outbound · turned on by the workspace 9:24 AM" (or "Calls not recorded in RingCentral · … turned off by the workspace").
  - From the read: "Calls recorded in RingCentral", or "Calls not recorded in RingCentral". "Recorded" alone keeps its workspace meaning (kept here). RingCentral's list may not give the direction (to verify); without it, the line doesn't claim one.
- **On Core:** no button. The line says "Checked by hand · automatic recording needs the Advanced or Ultra plan; this account is on Core."

### SMS (RcActSmsScreen)
- **Read only:** the line says "In the SMS campaign" (the number has the SMS feature and its campaign is Confirmed) or "Not in the SMS campaign".
- **The how-to is IT's own guide for the SMS step** (section 76's checked guides, shown on the step). The workspace adds no fixed text. With guides off, the step's description says "Add the number to the SMS campaign in the Admin Portal (Super Admin)."
- **Completed, but not in the campaign:** the line is red, as section 85's DIFFERS lines are, and its words say so: "Completed here, not in the SMS campaign · RingCentral can take up to a day · checked 9:30 AM". It goes through stepVerdict().

### Refused, and why (RcActRefusalsScreen; the words, never a code)
Every refusal comes before any RingCentral call. Step 3 checks only that the step's number hasn't changed; any other change to the checklist doesn't stop the save.
- **Changes off, or the credential is untested:** the buttons don't show. A direct request gets "Changes in RingCentral are off. An administrator turns them on in Settings › RingCentral."
- **The number was taken meanwhile:** "(555) 010-0164 was just given to someone else in RingCentral. Pick another." This shows as an alert inside the dialog, and the list reloads.
- **No user found:** "Riley Stone has no RingCentral user with riley.stone@example.test. Add the user in the Admin Portal first."
- **The user already has a direct number:** no picker; changing it stays in the Admin Portal.
- **An administrator's user:** "Riley Stone's RingCentral user is an administrator, so the workspace doesn't change it. Change it by hand in the Admin Portal."
- **A number someone here holds:** "(555) 010-0164 is recorded for Jordan Vale. Check it in Compared with RingCentral."
- **A user shared with someone working here** (the same company email or number, see "Shared email and number"): "This RingCentral user is also Jordan Vale's. Change it by hand in the Admin Portal."
- **No notice for callers:** "Callers aren't told calls are recorded. Turn on the announcement for inbound and outbound calls in the Admin Portal first."
- **Core:** "Automatic recording needs the Advanced or Ultra plan, and this account is on Core. Set it up by hand and update the step."
- **RingCentral refuses the call:** "RingCentral didn't let the workspace make this change. Do it by hand in the Admin Portal. An administrator can see which permission is missing with Test changes in Settings › RingCentral."
- **Already pressing:** "Someone is already changing RingCentral on this checklist."
- **A stale checklist:** "Someone else changed this checklist. The page has reloaded."
- **A Completed step:** "This step is Completed. To change it, set it back to In progress with Update."
- **A finished checklist:** "This setup is finished, so it can't be changed here. Change it in the Admin Portal and ask their manager to correct the record."
- **Too many:** "You've made 30 changes in Google and RingCentral in the last hour. Try again later this hour." The count is shared with Google's (onboardingLimit).

### Focus and what is announced
- **One role="status" line** under the checklist's header gives each press's result ("Assigned 9:20 AM: (555) 010-0164 to ext. 118.") or its refusal. It stays until the next action.
- **After Assign:** focus moves to the RingCentral step's new line, then its Update. After Turn on or Turn off recording: to the recording step's line.
- **After "taken":** focus moves to the alert inside the dialog. The reloaded list has nothing selected, and Assign is disabled until IT picks a number.
- **After Clear the filters:** focus moves to Type.
- **While the list loads:** the dialog's body is aria-busy and says "Reading RingCentral…".

### Kept, and never kept
- **Kept:**
  - RC_ACTION entries in the checklist's activity;
  - the switch, with when it was first turned on (changesOnAt, kept after turning off) and who did it;
  - the change test's safe codes, the plan, the announcement read, and the fingerprint of the tested credential;
  - in section 85's copy, by the same named pick: a nullable `recorded` on rc_directory_users (slice 3), and nullable `smsSender` and `smsCampaign` on rc_numbers (slice 4).
  - The copy's new columns follow section 85's rules: latest read only, kept only for users and numbers the read already keeps, and emptied with the copy (checks off, credential removed, 30 days without a good read). NULL means not read yet, and the line then says nothing.
  - One line is added to docs/areas/admin.md › Keeping records.
- **The unassigned-number list** is never stored.
- **Never:** calls, recordings, SMS content, emergency addresses, passwords, account-wide recording settings (read only) or buying numbers. Logs never hold a credential, a name, a number or RingCentral's response.
- **Claude:** nothing new is sent.

### Messages and alerts
- No Telegram, email or bell.
- **Overview › Needs you,** for a refused change credential: "RingCentral refused the workspace's change sign-in. Choose a number and the recording buttons are hidden until an administrator runs Test changes in Settings › RingCentral. The checks still run." The change JWT's expiry reminder is the read JWT's item, per credential.

### Migration and rollback
- **Slice 1, RingCentralChanges** (next free timestamp), adds to rc_settings only:
  - changesOn (NOT NULL DEFAULT false), changesOnAt and changesOnBy;
  - the change test's codes, plan and fingerprint, and the announcement read.
  - It also adds a nullable rcActionUntil to it_onboarding_requests and it_removal_requests.
  - Its rollback refuses once changesOnAt was ever set, or any RC_ACTION entry exists. The rollback test asserts the refusal.
- **Slice 3** adds `recorded` and **slice 4** adds `smsSender` and `smsCampaign`, all nullable copy columns. Their rollbacks drop them (a copy, refilled by the next read).
- **No rc_connections columns:** MC accounts come with section 89 and a later slice.

### During the deploy
- The API goes first. An older API answers 404 for `ringcentral/changes`, so the web hides the buttons and the Changes card. An older web shows no buttons.
- Changes are turned on only once both are live.
- An older API's hourly read writes the copy without the new columns, so they go back to NULL and the lines say nothing until the next read by the newer API.
- **To roll the API back,** turn changes off first. The migration stays: its rollback refuses once changes were used.

### Staging
Staging writes to the real RingCentral account, so it fails closed:
- validateEnvironment refuses RINGCENTRAL_CHANGE_* on staging unless both RINGCENTRAL_ONLY_EMAILS and RINGCENTRAL_TEST_NUMBERS are set. It refuses RINGCENTRAL_TEST_NUMBERS in production.
- Before any RingCentral call, the service refuses an Assign whose number isn't in RINGCENTRAL_TEST_NUMBERS, and any change whose user's email isn't in RINGCENTRAL_ONLY_EMAILS. An empty list allows nothing.
- Every new read keeps only listed test users and their numbers, dropped in the pick before anything is stored, counted or logged. The unassigned list is cut to RINGCENTRAL_TEST_NUMBERS. A read that can't be filtered isn't run on staging.
- A test like section 85's proves that a fake answer with a non-listed user leaves no trace.

### Live demo
- Riley Stone's setup offers Choose a number, with unassigned numbers in Illinois and Texas.
- After Assign, the RingCentral step shows "Assigned in RingCentral".
- Recording is on after a press.
- SMS shows Not in the SMS campaign, with the IT guide.
- Casey Hart's removal offers Turn off recording.
- Settings shows Changes on.

### Not included
- Buying, porting or releasing numbers.
- Taking a number off a user, or changing a number someone already has.
- Creating or deleting users.
- Disable and Enable (option B).
- Restores (coming back from leave): their number and recording stay by hand.
- Adding to or removing from the SMS campaign (no API).
- On-demand recording and account-wide recording settings (read only).
- Other MCs' accounts (later, after section 89).
- Call queues.
- Reading or playing recordings.

### To verify in slice 1, on staging with the test user
1. That PATCH assigns an unassigned number on our account, or that RingCentral support has to switch it on.
2. That the state and location lists answer for our account, and that numbers match their city by area code and exchange.
3. Bulk-assign's real permissions, and whether the recorded list gives a direction.
4. The announcement settings' fields (inbound greeting, outbound announcement or tones).
5. That the change role can't do more than listed.
6. The plan, from service-info.
7. The user confirms the staff SOP says calls are recorded (before slice 3).

Then the user confirms which of slices 2–4 are worth building (default, confirm).

### Decisions (default, confirm)
1. **A separate change credential** ("UGEM Workspace Change"), not a wider role on the read one.
2. **Choose a number only when the person has no number yet;** changing numbers stays in the Admin Portal.
3. **Unassigned numbers only;** buying stays in the Admin Portal. (The alternative: ask RingCentral Developer Support for the NumberLookup permission, so the picker could show RingCentral's new numbers and buy one as the Admin Portal does. It costs a number's monthly fee each time, and needs its own approval.)
4. **No Number rules:** nothing to set up in the workspace. The picker filters by Type (Local or Toll-free), State, City and Area code, as RingCentral's does (the user, Dec 22).
5. **SMS is read, and guided by IT's own guide,** not switched (no API).
6. **Everyone is recorded, inbound and outbound, on Advanced or Ultra, only while callers are told.** The SOP saying so is to be confirmed by the user before slice 3.
7. **Turning changes on needs a passing test and a fresh code;** off never does.
8. **The main company's account only** for now.
9. **Slice 1 first,** then the user picks among slices 2–4 with staging's results.

### Slices
1. **Change credential** (1–2 days):
   - the settings and their staging rules;
   - Test changes (the permissions, the plan, the announcement read, the location read, the role check, the fingerprint);
   - the switch and its routes;
   - the RC_ACTION record;
   - the AGENTS.md line.
   No buttons yet.
2. **Choose a number** (2 days): RingCentral's unassigned numbers labelled with RingCentral's state and location lists, the step-by-step picker, Assign in three steps with the lease, and its refusals.
3. **Recording** (1 day): Turn on and Turn off with the announcement check, the ringCentralOff ticks, and the `recorded` copy column with its line.
4. **SMS line** (1 day): the copy columns, the line, the DIFFERS rule and the IT guide on the step.
