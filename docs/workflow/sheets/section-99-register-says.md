# Section 99: Accounts register, what Google and RingCentral say

**Status:** approved by the user Dec 29, 2026, with all nine defaults. Slices 1, 2 and 3 are on dev (Dec 29); the window before checks go off is on dev too (Dec 30). Slice 4 is on dev (Dec 30). Slices 5, 6 and 7 are on dev (Dec 30). Slice 8 is built, not merged. The first group (what the reads say, the lists, the home page) was reviewed first; the user then asked for all the groups, and what "Record as closed" means.

**Why:** the user looked for an email the register called "Still open for someone who left" and Google no longer had it. The workspace already knew: its hourly read of Google said so, but only on Compared with Google. The review of the register on Dec 29 gave nine improvements in three groups: make it tell you (what the reads say, the home page, urgent rows first), make it easier to look things up (extensions, a filter by company, one person's accounts), and catch what it misses (nothing recorded, load board sign-ins with a leaver's email, replaced accounts and ones turned off early).

Screens: Design System section 99 (RegisterSays*Screen, source docs/register-says/pages110.cjs). Review: docs/reviews/section-99-register-says-design.md.

### What changes
| Today | New |
|---|---|
| A flagged row goes by the workspace's records only | A leaver's row also says what Google or RingCentral said at the last read |
| IT presses Record as closed for every account that is already off | The state says what is true: "Suspended in Google", "Disabled in RingCentral". Nobody presses anything |
| "Record as closed" and "Closed" don't say what was closed, or where | "Confirm it's off" and "Off", only for an account the workspace can't check |
| One list, ordered by email and number | Three short lists, the most urgent first |
| A closed account that is still on isn't flagged | It is flagged in the first list |
| The home page warns about leavers' RingCentral numbers only | It warns about their Google accounts too, and accounts to check by hand |
| Extensions aren't shown or found; no filter by company | Both |
| No way for IT to see everything one person has, or who has nothing recorded | A People tab, and a person's accounts in one window |
| A replaced number says In use; a seat signed in with a leaver's email isn't noticed | Both are records to correct |

### What the register's buttons do
The register is where IT sees what is wrong. It never turns anything on or off: that is done in Google, in RingCentral, or on a removal. Its own buttons only save an answer in the workspace, and say so:

| Button | What it saves | When it shows |
|---|---|---|
| **Confirm it's off** (today: Record as closed) | IT looked in Google or RingCentral, and the account is off | only when the workspace can't check the account |
| **It isn't off** (today: Not closed) | takes that answer back | on an account confirmed that way |
| **Close the record** (new) | the workspace's record of an account at another company is closed, so its email can be given to someone else and that MC can be archived | only when Google and RingCentral say everything on that record is off, and the record is still open |
| **Record as company mailbox**, or line | the address or number belongs to no person | as today |
| **Edit number of seats** | how many seats a DAT account has | as today |

"Archive" and "Disable" aren't used as button names: they would promise to do it in Google or RingCentral.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, administrator | the register with what the reads say; the home rows | what they can today, and Close the record |
| Emergency administrator | the register with what Google says, never RingCentral | nothing that saves, as today |
| Everyone else, the GM and View only included | nothing (403, as today) | nothing |

**The emergency administrator and RingCentral:** the API leaves out RingCentral states, read times, MC names, marks, and every list or count that depends on them. Leavers' numbers the register calls open are in one list of their own, "Numbers still open for people who left", with today's words, right after Still on, who left longest ago first. They aren't counted as accounts to check by hand, and the alerts name Google only. When nothing is Still on, their alert is amber: "2 numbers still open for people who left" (1: "1 number still open for someone who left"), with "This goes by the workspace's records only." Company and the People tab use only the workspace's records and email domains for them.

### Needs attention: three lists
An empty list isn't shown. Load board seats are rows in these lists. A row is in the first list that fits:

| List | What is in it | Order |
|---|---|---|
| **Still on for people who left** | A leaver's account that is on: Active in Google; or RingCentral says Enabled, Not activated or a status the workspace doesn't know. Also when IT confirmed it off or a finished removal lists it; when a finished removal lists the account of someone still here and a read after it says it is on; and a number on a leaver's RingCentral user that the workspace has no record of | signed in after their last day, then who left longest ago; marked as known last |
| **Check by hand** | A leaver's account the workspace can't check and nobody has answered for, or a leaver's load board seat | who left longest ago first |
| **Records to correct** | No owner; held by 2 people; a DAT account over its seats; a load board sign-in with the email of someone who left; a replaced account that is still on | in this order |

A leaver's account that the read says is off isn't in any list. Its state says so on Company emails or RingCentral numbers. An open removal that lists it stays in IT tasks as today.

The cases that need a rule of their own:

| Case | Where |
|---|---|
| People here still use a leaver's account, and it is on | Still on, counted like the rest: the leaver may still know the password. Only the advice differs: "Riley Stone still uses it, so don't turn it off. Change its password and sign out its other devices, then ask Riley's manager to record it." It leaves the list once it is recorded for Riley or as a company mailbox. Not checked: Check by hand, with the same advice. Off: Records to correct, "Riley Stone is recorded as using it, but it is off. Ask Riley's manager to correct the record." |
| Someone here signs in to a load board with a leaver's email that is on | Still on, with "Alex Kim signs in to Bluebird DAT with it. Move that sign-in first." |
| The address is now another name for the Google account of someone working here, or is an active staff sign-in | not flagged: "Now another address of Riley Stone's Google account", "Now Riley Stone's staff sign-in" |
| The address is another name for the leaver's own renamed account | Still on: "Active in Google as casey.new@example.test" |
| The number is on someone else's RingCentral user | not flagged: "Now on Riley Stone's RingCentral user", unless the next line fits |
| The number is off, moved or gone, but the leaver's own RingCentral user is on | Still on: "Casey's RingCentral user is still enabled (ext. 212). This number isn't on it." The workspace looks for a user with a company email recorded for them, but not an email someone here holds now, or an active staff sign-in. Each user is counted once, however many numbers it had |
| RingCentral has the number with no user | not flagged: "In RingCentral with no user" |
| The number is in two RingCentral accounts | Still on if it is on in either |
| Anything else flagged that fits nothing above | Check by hand |

### Accounts that aren't in the workspace
Google or RingCentral has them, but no person's record, active staff sign-in, company mailbox or line in the workspace does: an old test email, or an office worker with no sign-in here. Today only the compare pages show them.
- **A card below the lists,** "Not in the workspace (6)": "Google or RingCentral has these accounts, but nobody in the workspace does. Some are fine, such as a shared mailbox. Check any you don't know." Buttons: See 4 in Google, See 2 in RingCentral. They open the list on that compare page, where Record as company mailbox, or line, already is. No card when there are none, or on the other tabs.
- **Former office staff come first in the card,** in amber and by name: "Robin Cole's sign-in here is turned off, but robin.cole@example.test is still active in Google." The compare page already finds them, among Nobody here. They are part of the count of 6. More than 3: "4 former office staff are still active in Google."
- **They aren't in Needs attention,** its count, the alert or the home page: many are normal, and red for them would hide the leavers. When nothing is flagged, the card still shows.
- **A search says it too.** When no row matches but one of these does: "sam.old@example.test isn't in the workspace", "It is active in Google, but nobody in the workspace has it." (or suspended, or archived). A former office worker's says the amber line instead, and their name finds it too. Button: See in Google. A number: "It is enabled in RingCentral, …". It works like the rest of the search, in the browser, with the whole email or number or a part of it.
- **The counts are the compare pages' own,** by the same rule, so the number on a button is always the number in the list it opens, and follow the Company filter. Only what was read counts: with a connection missing or its checks off, the card can't know. The emergency administrator gets Google's only.
- **One word:** the badge on both compare pages becomes "Not in the workspace" instead of "Nobody here", and the tiles "In Google, not in the workspace" and "In RingCentral, not in the workspace". A number closed when someone moved keeps its own words.

### What a row says
Only on leavers' rows and replaced accounts, on Needs attention, Company emails and RingCentral numbers. For people working here the compare pages say it already.
- **The badge is the state, in the service's own word.** Red "Still on". Grey "Suspended in Google", "Archived in Google", "Not in Google", "Disabled in RingCentral", "In RingCentral with no user" or "Not in RingCentral" when it is off. Grey "Someone else's now". Grey "Off" when no read says it: "On IT's finished removal.", "Confirmed off by Taylor Brooks, Dec 22, 2026.", or for an account at another company "Closed on Noa Birch's page, Dec 22, 2026." Today's badges everywhere else. "Closed" is no longer used on the register.
- **Under Still on, Google:** "Active in Google", with the last sign-in when the read has one. After their last day: "Signed in Dec 27, after their last day".
- **Under Still on, RingCentral:** "Enabled in RingCentral" or "Not activated in RingCentral".
- **Not checked, with its cause:**
  - "Not checked: no connected Google account covers this email" (or RingCentral, this number);
  - "Not checked: Bluebird's Google checks are off";
  - "Not checked: Google hasn't been read since Dec 27", or "hasn't been read yet";
  - "Not checked: the workspace isn't connected to DAT" (or Truckstop).
- **One line above the lists** says when Google and RingCentral were last read. With several accounts it gives the oldest read, and names each exception on a line of its own: "Couldn't read Bluebird's RingCentral since 9:05 AM today, showing that read.", "Bluebird's Google checks are off.", "Cedar's Google hasn't been read yet."

### Rules
- **One rule, not a copy.** "What the last read says of this account" becomes one function for Google and one for RingCentral. The compare pages, the register and the home page all use it, so they always agree.
- **"Not in RingCentral" needs proof.** Only when the workspace knows whose MC the number is in (as the removal checklist works it out), and that MC's account had a complete read, not one of test users only. Otherwise it isn't checked. The same for "Not in Google" and the email's domain.
- **The last good read stands until a newer one.** After 24 hours without a good read the state keeps its date: "Active in Google on Dec 27, the last read", "Suspended in Google on Dec 27, the last read". A person's own check doesn't expire either, and the line above the lists names the read that fails. 
- **"On" counts from any read. "Off" needs a newer one.** A state that clears a leaver's account (suspended, archived, disabled, not in Google, not in RingCentral, someone else's) must come from a read taken after they last left, and after the last finished setup or restore that lists it. Otherwise it isn't checked, and goes to Check by hand.
- **RingCentral's copy ends after 30 days** without a good read, and when its checks are turned off, as today. An "off" that rested on it ends too: the accounts nobody confirmed come back to Check by hand. The window for turning checks off or removing a connection says how many, and names first the accounts still on.
- **An account last seen on never turns "Off" by losing its read.** After its copy ends or its checks are turned off, an older answer (a finished removal, or a confirmation from before that read) no longer counts for it: it goes to Check by hand. For this, RingCentral's 30-day clearing keeps the users behind a Still on row until a good read replaces them.
- A Google key that is refused, replaced but not yet tested, or unreadable counts as a failed read. Checks turned off, or a connection removed, means not checked.
- **"Someone else's now" needs proof too.** Either the email, or the RingCentral user's email, is an active staff sign-in (someone who moved from dispatch to the office keeps theirs), or the account's main address is held now by someone working here. Without that it is still the leaver's.
- **IT's newer answer wins until the next read.** An account IT confirmed off, on a removal finished, or closed at another company, after the last read, leaves the lists, the home page and the compare pages' differences. If the next read still says it is on, it comes back.
- **Marked as known** on a compare page: the row stays in its list, last, with "Marked as known" and its note. The alert and the home page don't count it. An account confirmed off and marked as known isn't flagged. Any change to the record ends a mark, as today.
- **Nothing is written by itself.** The state is worked out from the last read each time the page opens. An account that comes on again is flagged at the next read.
- **On the person's own page** an account at another company keeps its Active or Closed, and that page's words: it is one record for the whole account there. A removal closes it, or an administrator. Confirm it's off closes that same record, as today.

### The alert on top
The first that fits:
1. red: "3 accounts are still on for people who left" (1: "1 account is still on for someone who left");
2. amber: "2 accounts of people who left to check by hand" (1: "1 account of someone who left to check by hand");
3. amber: "5 records to correct" (1: "1 record to correct");
4. blue: "1 account is still on, marked as known";
5. amber: "Nothing flagged, but not everything was read", with "Bluebird's Google hasn't been read since Dec 27.", when an "off" rests on a read older than 24 hours;
6. green: "Nothing flagged", with "Nothing needs attention at the last read of Google and RingCentral." It names only what was read. With nothing read: "Nothing needs attention in the workspace's records. Google and RingCentral haven't been read."

Its text counts the rest: "Also: 2 to check by hand, 5 records to correct and 1 marked as known." Today's "Not checked by the register" list stays below the lists, and inside the green alert. The alert always counts every company, whatever the filter. With a company chosen it ends "In all companies."

### Finding things
- **Search** also finds an extension: "231" finds the number with extension 231, and its person. An extension shows after its number, "(202) 555-0181, ext. 231", from the workspace's records. A difference with RingCentral stays on Compared with RingCentral.
- **Company** filters every tab: All companies, the main company, each MC that has an account here, and Company not known. It works with the search. The company stays in the page's address, so Back keeps it; the search doesn't, because it can hold an email or a number.
- **Which company an account belongs to** comes from the rule the removal checklist uses: the person's account at that company, then the email's domain, then the RingCentral account that has the number. A load board account has its own company. When none says, it is under Company not known. A person is under their own company, and under each company where they have an account; No email or number goes by their own company only.
- A search or filter hides the lists with no match. When no list has one, a single card says "Nothing matches "harper" here.", with Clear search; "Nothing needs attention at Bluebird." (on the other tabs "No company emails at Bluebird."; for Company not known "Nothing needs attention where the company isn't known."), with Show all companies; or "Nothing matches "harper" at Bluebird.", with both buttons. Tab counts follow both.
- **For screen readers:** the status line says the count after a search, a company or No email or number. Changing Company keeps the focus on it; Show all companies puts the focus on Company.
- **Five tabs don't fit a tablet or a zoomed laptop.** Below 1100px wide the page shows the Show list the phone has today instead of tabs, so no tab is ever cut off.

### People: one person's accounts
A new tab, after Load boards.

| Column | What it says |
|---|---|
| Person | name, position, company; "Setup open" or "Left Dec 19" |
| Email, Number | the main one, with its extension; "Not recorded" in amber when it is missing; grey "None" for a support or updater with no number; "Not yet" during setup; "2 more" when there are others |
| Load boards | "DAT, Truckstop", or none |
| Button | Accounts |

- **Who is listed:** everyone working here, and people who left while something of theirs is in a list. A search also finds people who left and still have an email, number or open load board seat on the register, and nobody else. They come from the rows the page already has and are searched in the browser, so nothing typed is sent. Someone deleted under Keeping records is gone from here too.
- **Who:** Everyone, or No email or number with its count. At 0: "Nobody is missing an email or number." ("Missing details" on Dispatchers is something else: no MC or start date.)
- **No email or number:** a dispatcher with no company email or no RingCentral number recorded anywhere (their own, at another company, or shared), and a support or updater with no company email. Not while their setup is open. It says "Ask Avery Cole's manager to record the number.", or the email, or both. It isn't in Needs attention or on the home page: nobody can get in through it.
- **Accounts opens a window** titled with the person's name: email, number and extension, accounts at other companies, load board seats and what they share, each with its state and the same advice as on its register row. A flagged one also has Show in Needs attention, which closes the window and puts the focus on that row. If the search or the company would hide the row, they are cleared first, and the status line says so. Someone with nothing recorded: "Nothing recorded yet." It opens with what the page already has, so there is nothing to wait for. Open setup or Open removal when there is one; administrators also get Open their page. It saves nothing.
- **The name of whoever holds an account opens the same window.** On a phone the name is at least 40px high to press. Today IT specialists see plain names, because the person's page isn't for them. The window shows only what the register already shows them: never the personal email or phone on their record, documents or history. A load board seat shows the email it signs in with, which can be a personal one, as the Load boards tab does today.

### Records the register now catches
- **A load board sign-in with the email of someone who left.** Someone here signs in to DAT or Truckstop with an email that only people who left hold. "Signs in with casey.hart@example.test, the email of Casey Hart, who left Dec 19. Change the sign-in on Bluebird DAT, then record it." Button: Open account. Not when the email is a company mailbox, is kept open for them, or is recorded as shared with them.
- **A replaced account that is still on.** It isn't the main email or number of anyone here, its holder has another one now, and the read says it is still on: "Not Riley's main number now: (202) 555-0192 is. Turn it off if nobody needs it." Button: Compared with Google or RingCentral. Menu: Record as company mailbox, or line. It leaves when the read says it is off, or once it is recorded as the company's. Not when it is an open account at another company, recorded as shared or handed over, or its holder has a setup or move open.
- **Replaced and off, or not checked:** badge "Replaced" instead of In use, on its own tab. Not flagged.
- **Turned off early:** a finished removal lists the account of someone still working here. Badge "Turned off by IT", with "Their last day is Dec 31." instead of In use. Not flagged. When a read taken after the removal says it is on, it is under Still on at once, and on the home page: "IT's finished removal lists it, but it is still on. Their last day is Dec 31."

### The button on each row
| Row | Button | Menu |
|---|---|---|
| An open removal lists it | Open removal | none |
| Still on, no open removal lists it | Compared with Google, or Compared with RingCentral | Record as company mailbox, or line, unless a finished removal lists it; It isn't off, when IT had confirmed it off |
| Still on, and the workspace has no record of the number | Compared with RingCentral | none |
| Check by hand, and people here still use it | Record as company mailbox, or line | none |
| Check by hand, but the other half of the same account is still on | none; "Its number is still on in RingCentral. Turn that off first, then confirm the email." | none |
| Check by hand, the rest | Confirm it's off; Open account for a seat | Record as company mailbox, or line, as today |
| Off, confirmed here | It isn't off | none |
| Off, closed on their page (an account at another company) | none; "Only an administrator can open it again, on Noa's page." | none |
| Off by a read, everything on it, and its record at another company is still open | Close the record | none |
| Off by a read, or someone else's now | none | none |

Nothing in a Still on row hides it by saying it is off. Record as company mailbox does take it off the list, so for an account that is on its window says: "It stays on. Change its password first, so the person who left can't sign in." IT turns the account off in Google or RingCentral, and it leaves after the next read. The compare page opens on the company and the list that hold it, with the focus on that list's heading. The link carries no email, number or code for one. It has Read now to see it at once. Everything else keeps today's button. On a tablet or a zoomed laptop the words of the button and the badge wrap, so the table never scrolls sideways.

### Confirm it's off
- **Title:** "Confirm drew.park@lakeside.example.test is off?"
- **It says what to check and what it does:** "Look in Lakeside's Google first: suspended, archived or deleted all count as off." For a number: "Look in Lakeside's RingCentral first: it counts as off if the user is disabled or deleted, or the number was released." When the leaver's own user was still on without this number: "Drew's own user must be disabled or deleted. It isn't enough that this number was released." Then "This saves your answer in the workspace. It changes nothing in Google." An optional note, as today; an account held only at another company has none, because its record on the person's page keeps none. A last warning: "The workspace can't check this account. Nothing flags it again while that is so."
- **An account at another company** with an email and a number: one answer for both, as today, naming both. It isn't offered while a read says either of them is on. The window says what it does there: "On Drew's page, the account at Lakeside Logistics then shows as Closed. Only an administrator can undo that, with Open again on that page."
- **Today's warning stays** about the load board that still signs in with it.
- **After it:** "drew.park@lakeside.example.test is confirmed off. It is under Company emails."
- **It isn't off** asks first, "Take back the answer for (202) 555-0144?": "The register flags it again as still open for Robin Shaw. The note is deleted.", or for a row already in Still on "It stays under Still on. Only the answer and its note are deleted."

### Turning checks off, or removing a connection
Drawn and reviewed Dec 29, 2026 (RegisterSaysChecksOffScreen and its phone screen); approved by the user the same day, then built.
- **Where:** Settings › Google and Settings › RingCentral, when Read-only checks go off (asked at Save changes), and in Remove connection. Administrators only; the emergency administrator doesn't reach MCs' connections.
- **One rule, the register's own:** the number is the rows the register itself moves to Check by hand once this connection's read is gone, worked out by the same function (lineOf run again without that read), so the window and the register can't differ. That includes one that is someone else's now by the read, if nobody answered for it. A number two RingCentral accounts hold may be counted although the other still reads it.
- **Still on comes first**, in red: every row under Still on that this connection reads, with the email or number, who had it and when they left. "Turn them off in Google first, unless a line below says someone here still uses it. After this, the workspace can't see that they are on." A row says so when people here still use it ("Riley Stone still uses it, so don't turn it off.") or sign in to a load board with it ("Move that sign-in first."). The first 5, then "and 4 more". Ones marked as known come last, with "Marked as known".
- **One link**, to Still on on the Accounts register, in a new tab, so the window and an unsaved switch stay.
- **Remove keeps no "on":** an account IT confirmed off, or a finished removal lists, that is still on shows as Off after Remove. The window says that on its row, and doesn't count it as going to Check by hand. Turning checks off keeps it, as built in slice 2.
- **An old read is dated:** with no good read for over 24 hours, "1 account was still on for someone who left, at the last read, Dec 10" and "The workspace can't read this Google account now. Check it there first."
- **What else goes off** is said in the same window, only what is on now: one-click actions with the main company's Google checks; one-click actions and Sign in with Google with an MC's; the differences marked as known where they are deleted.
- **It never stops anyone:** Turn off and Remove connection work as today, and Remove still asks for the name or domain.
- **Nothing to say:** with no such account and nothing else going off, checks go off without a question, as today.
- **When it is counted:** when the switch is turned off and when Remove opens, never with the Settings page. Save changes waits for it, and reads again after Cancel. Remove shows "Checking accounts of people who left…" in its place, announced, and its button waits for the answer or the failure.
- **If it can't be loaded:** "Couldn't load the accounts of people who left. Before you go on, look at Still on for people who left on the Accounts register.", and the button works.
- **Focus:** the windows open at the top with focus on the title, and what is still on is linked to the window, so it is heard first. On a phone it is a full-height sheet whose body scrolls.
- **The save bar's own question** takes this content and its description; "It can't be taken back" isn't said of checks. With another question on the same page, both are shown in one window.
- **Kept, and never kept:** nothing is stored. The answer holds counts and, only for accounts still on, what the register's row already shows. No migration.
- **Size:** about 1 day, after the rest of slice 3.

### Close the record
An account at another company is one record on the person's page. While it is open, its email can't be given to anyone else, and that MC can't be archived. When the read already says it is off, the row says "Suspended in Google" and isn't flagged, and Close the record is there for when IT needs it. Its window: "Google says it is suspended. This closes the workspace's record of the account at Lakeside Logistics. Its email can then be given to someone else.", and the same line about Open again. Offered only when the reads say everything on the record is off. If one half can't be checked, that half stays under Check by hand, and Confirm it's off there closes the record. Today's refusals stay: an open removal lists it, someone here holds or uses it, or it is kept open.

### Home page: Needs you
| Row | Counts | Opens |
|---|---|---|
| "2 Google accounts still active for people who left" (red) | emails in Still on, not marked as known | the register, at that list |
| "1 number still enabled in RingCentral for someone who left" (red) | as today, and a leaver's user that is on without a number of its own, once per user | Compared with RingCentral, as today |
| "2 accounts of people who left to check by hand" (amber) | everything in Check by hand, not marked as known | the register, at that list |

- **As built:** one route, GET accounts-register/needs-you, answers the three counts from one read of the register, so the numbers agree with the pages they open. Still on also lists what is marked as known, so its text says how many: "5 emails and 4 numbers, 1 of them marked as known." An older API has no such route: the RingCentral row then shows as before, alone.
- An account an open removal lists is counted too. The home page shows a removal only when it is overdue, due today or blocked, so leaving these out could hide an account that is still on.
- Under the Google row: "They may still be able to sign in and read mail. The register says what to do with each." In the register, when Still on holds an account people here still use, the list's text says "Turn each one off in Google or RingCentral, unless its row says people here still use it."
- The register opens with the focus on that list's heading. If the list is empty by then, it opens as usual.
- Records to correct and No email or number never show on the home page: nobody who left can get in through them.
- The card's text: "Overdue first, then accounts still on for people who left, due today, blocked, accounts to check by hand, messages that didn't go and security." With a failing job: "Background jobs first, then overdue, …".
- These rows never go to Claude's morning plan, as the RingCentral row doesn't today. When they are the only rows, the plan isn't offered.

### Refused, and why
Two new refusals. Confirm it's off keeps every one Record as closed has, with "confirmed as off" for "recorded as closed", and is refused when a newer read can check the account: "Google checks this account now. Close this window to see what it says." Both buttons are refused when the last read says any part of the account is on: "RingCentral says its number is still on. Turn that off first." Close the record is also refused when a part can't be checked: "The workspace can't check its number. Use Confirm it's off on the number's row." An older web, whose button is on every open account, gets that answer too.

### Kept, and never kept
Nothing new is stored. The new routes answer only these, picked field by field: the list, the line, the button, the company, the extension, the counts; for an account that isn't in the workspace its email or number and its state, never the name Google or RingCentral has; for a person their name, position, company, open setup or removal, last day and accounts; the day of the last Google sign-in; the email a load board seat signs in with; and a mark's note with who wrote it. They answer never two-step status, org unit, exact sign-in time, or RingCentral names and emails. The CSV gains Extension, Company and "Google or RingCentral says" (the state only). Still no load board sign-in emails, notes or row explanations, and no People part. History keeps its entries; their words become "Confirmed off" and "Taken back".

### Messages and alerts
None. No Telegram, email or bell.

### Migration and rollback
None. The answers already saved with Record as closed show as "Off", confirmed by whoever saved them.

### Where it lives, and during the deploy
A small API module of its own, which uses the register, Google and RingCentral (they can't use each other: both reads already depend on the register). It reads the register once per answer and decides the list, the line, the button and the home counts. The web decides nothing. It takes over the route that saves Record as closed today (same address), because the new refusal needs the reads.

API first, no quiet time. The server page loads the register and this answer together, so rows never move between lists after the page opens.
- **An older API** answers 404, and the page shows today's one list, with no Company and no People tab.
- **A failed answer** does the same, with "Couldn't load what Google and RingCentral say. The rows below go by the workspace's records only."
- **An older web** never asks for it.

### Live demo
One row of each kind, for the fictional MCs already there, the People tab with two people missing an email or number, and the two home rows.

### Not included
- Reading Google or RingCentral when the page opens: it uses the hourly read. Read now stays on the compare pages.
- Turning an account off from the register: removals do that, with their own checks.
- Confirming several accounts at once.
- Mark as known from the register.
- DAT and Truckstop: there is no connection to either.
- Office staff: the workspace doesn't record their numbers.
- Correcting a person's email or number from the People tab: their manager does that.
- The words on a person's own page, where an account at another company is still Active or Closed.

### Slices
Each goes through review, dev, staging and main on its own.
1. **One rule** (1 to 2 days): the two shared functions, with a table test of every register state against every read state. The register doesn't change yet. The table test includes a staff sign-in kept from dispatch and a number whose user's email was handed on. The compare pages change in five ways: an address that is now someone else's isn't listed as "left, still active"; nor is an account IT answered for after the last read; a leaver's account that isn't in Google is a difference only while someone here uses it, as RingCentral's already is; Compared with RingCentral also lists a leaver's own user that is on while their number is off, moved or gone, so every red row has something to open; and Compared with Google keeps showing the last good read, with its time and why, of an account whose checks are on but whose key is refused, untested or unreadable (Compared with RingCentral already does). Reading Google and the Google buttons still need a working key.
   As built (Dec 29, 2026), where the sheet left a choice:
   - Google: a leaver’s address that is now an alias of an account nobody here has counts as their own account, renamed. Section 88 dropped that row.
   - RingCentral: a number held only through a closed account at another company, on a user with an unrelated email, stays that user’s (section 88), as this slice changes five things only.
   - A leaver’s own user is one row by RingCentral’s user id, with the recorded number beside it. It isn’t listed when a company line is on it, or when no number was ever recorded for the person and the user has none.
   - From the review: a leaver's address that is only another one of their Google account shows the account's main address, "Active as casey.new@example.test". A read from before they left still shows a turned-off account as Matching there; slice 2's register says Not checked.
   - First step of slice 2: the RingCentral lookups still inside the compare page (which MC a number is expected in, whether every user was read, the leaver's own user) move out, so the register asks the same ones. Then a leaver's user that is on while their number is recorded for someone here (S99-1-7).
   - Left to slice 2: users behind a "Still on" row kept past the 30-day clearing, and a checklist’s newer "not in Google".
2. **The register's states** (2 to 3 days): the states, the three lists, the alerts and the emergency administrator's view. Record as closed stays where a read can't check, and on an account at another company that is off while its record is open (slice 3 turns that into Close the record).
   As built (Dec 29, 2026), where the sheet left a choice:
   - A leaver's RingCentral user that is on with no leaver's row for its number (never recorded, recorded for someone here now, or their number moved off it) has a row of its own in Still on, so every red row on Compared with RingCentral is here too.
   - The window for turning checks off or removing a connection doesn't yet say how many accounts come back: it isn't drawn. It moves to slice 3, with the other windows.
   - Turning RingCentral's checks off keeps a leaver's user that was still on (its number, email and status, no name or extension) until a good read, or until IT answers for it. Removing the connection keeps nothing.
   - Google's stored copy has no end date while its key stays refused: its state keeps the date of that read.
   - From the review (docs/reviews/s99-slice-2.md): a row closed by a removal, or on their page, that a copy that has ended last saw on can be recorded as closed again from Check by hand; that answer is the row's until Not closed. The kept user goes within 5 minutes of the answer (privacy first), so taking it back leaves the older answer, and the window says so. A leaver's user with no row of its own number goes to Check by hand too when its copy ends, and stays until the next read. Still on is ordered by the last day the rows show. An own-user row says "This number isn't on it", because the number may be off, on someone else's user or gone.
   - Slice 3 decides when the page's old Needs attention (an older API, or a failed answer) becomes a plain fallback.
   - A leaver's address that is now another address of a company mailbox's account still counts as on, as slice 1 has it: nothing proves whose it is. Marking it as known on Compared with Google keeps it out of the count.
3. **Confirm it's off** (1 to 2 days): the window for turning checks off (how many come back, those still on by name), the new names and windows, Close the record, the refusal and the CSV.
   As built (Dec 29, 2026), where the sheet left a choice:
   - The window for turning checks off or removing a connection was drawn and approved after this build, and built on its own (below).
   - Close the record saves no answer and no note: the read is the answer, and a later read flags the account again if it comes on.
   - When one half of an account at another company is off by a read, Confirm it's off asks only about the other half, and says the first is off already.
   - The CSV gains "Google or RingCentral says" now; Extension and Company come with slice 5, which adds them to the page.
   - The page's old Needs attention stays as the plain fallback for a failed answer or an older API (S99-2-23). It doesn't offer Confirm it's off: its window couldn't say what a read checks, and the save asks the reads too.
   - From the review (docs/reviews/s99-slice-3.md), words that differ from the approved screens: what to check says "counts as off if", so it never reads as a fact, and the two refusals say where to go. The Confirm screen shows a note for an account held only at another company; the window has none.
   - Three sentences the sheet didn't have: a company mailbox or line in the Confirm window "is recorded as a company line, so leave it on in RingCentral"; Close the record on an account with an email and a number says what the read says of the other one, then "The record holds both, so both are closed."; and a row held back by the leaver's own user says "Their own RingCentral user is still on. Disable it there first, then confirm the email."
   - As in section 87, an account answered for meanwhile is answered again, and the last answer counts, unless a read says any part of it is on.
   - Close the record is also offered when a finished removal lists the account and an administrator opened its record again.
   **Turning checks off, as built** (Dec 29, 2026):
   - RegisterSaysService.turningOff runs the register's own pass twice, with and without that connection's read; a test turns the checks off, and removes the connection, for real and compares.
   - The question's title stays the action ("Turn off Google checks?"); the count is the red part's title, as drawn.
   - The save bar's button says "Checking…" while it waits, then asks or saves by itself. When another card on the page asks something too, the window's title is "Check this before saving".
   - Remove waits for the answer, but a failed read never blocks it: it says to look at the Accounts register first.
   - Not said: accounts last seen on, when the connection's checks are already off and it is then removed. They are under Check by hand already.
4. **The home page** (about 1 day): the two new rows.
5. **Extensions, Company and Not in the workspace** (2 to 3 days).
   **As built** (Dec 30, 2026):
   - The API answers whose each row is and its extension (`says.places`), the companies there are (`says.companies`) and what isn't in the workspace (`says.outside`). The page only filters and words them.
   - Whose a number is comes from the rule Compared with RingCentral uses (expectedFor), and its extension from the same query (it/recorded-extensions.ts). The register also reads a closed account's extension and company, since a leaver's number is still listed.
   - The main company is "UGEM Consulting" in the list, as drawn. An MC typed instead of chosen is one company with the MC of that name. An account two companies have is under both.
   - "Not in the workspace" counts what isn't marked as known, which is what the compare page's Needs a look holds. A marked one is still found by the search, and its button opens Marked as known.
   - See in Google and See in RingCentral open only those rows, with "Showing not in the workspace: show all". For that number to equal its tile on Compared with RingCentral, "Number not recorded" moved to the tile Differs or disabled.
   - A number closed here when someone moved, found by a search: "(202) 555-0149 is closed in the workspace", "It was closed here when Kai Lane moved, but it is still enabled in RingCentral."
   - The search's hint is "Email, number, extension or person": the drawn one is cut off on a phone. The whole label stays for screen readers.
   - A search lists the first 5 accounts that aren't in the workspace. The list under "Not checked by the register" follows the company, except inside the green alert.
   - The CSV holds every company, as it already holds every row whatever is searched.
   - From the review (docs/reviews/s99-slice-5.md): on both compare pages an account closed here when its holder moved has the badge "Closed here, still enabled" (Google: "Closed here, still active"); it stays in the tile and the count. A former office worker, and someone who moved, is also found by name. A search result marked as known says so.
   - The search looks for accounts that aren't in the workspace when the open list has no match, whatever another tab holds.
   - A number nobody has that is on in two MCs' RingCentral accounts is one row, In two accounts, on Compared with RingCentral. It is not in the card or the search.
6. **One person's accounts** (1 to 2 days): the window, opened from a name.
   **As built** (Dec 30, 2026):
   - The API says who everyone the register names is (`says.people`, register-says/register-people.ts): name, position, company, status, last day, open setup and open removal. The window's rows are the ones the page already has.
   - Names under Held by open it, and so do the names on Load boards. The "Used by" line stays plain text. For an administrator a name used to lead to the person's page; Open their page in the window does that now.
   - The order: their own accounts, then those at other companies, then what they share, then load board seats. A RingCentral user of theirs with no record is among their own.
   - A shared account says who holds it: "Company email · Shared with them · held by Jordan Vale". An email kept open for them says so.
   - With both an open removal and an open setup, the window has Open removal.
   - A support or updater is at the company of the team or dispatcher they help. Someone who left shows their last day instead of a company.
   - The window is wider than drawn (720px), so an email isn't cut in two.
   - What the read says, the advice and Show in Needs attention are under the badge on the right, like the register's State column, not under the account as drawn.
   - From the review (docs/reviews/s99-slice-6.md): an account two people have says "also held by Avery Chen". On the window of someone who left, one that is someone else's now says "held by Jordan Vale now", with "IT removed access" when a removal closed it. "Handed over" is now "Handed over to them", also in Held by.
   - The company is where they work now, by open periods only, as IT's removals read it. Someone here with only an ended period has none.
   - "Nothing recorded yet." is built, but a name on the register always has something: it is first seen with slice 7's People tab, which also adds everyone the register doesn't name.
7. **People** (1 to 2 days): the tab, and No email or number.
   **As built** (Dec 30, 2026):
   - The API's `says.people` is now everyone working here and whoever else the register names, each with their company's key, the register's row of their main email and number, and `missing` (EMAIL, NUMBER). It decides who has something missing; the page filters and words it. Without `missing` (an older API) there is no People tab.
   - The main one is the one IT's removals call main: IT's newest setup, else the manager's record. When that isn't on the register: one of their own, then one at another company, then one they share.
   - "In Needs attention" is under the name of anyone with something there, not only of people who left.
   - When both are missing, "Ask Avery Cole's manager to record the email and number." is said once, under the email.
   - Someone who left and has no email or number says "None": there is nothing left to record.
   - Company also lists a company where someone works and no account is, because that is where a person with nothing recorded is looked for.
   - The People tab's name is plain: Accounts, on the same row, opens the window.
   - An email IT only kept open for someone isn't theirs: the row says Not recorded, and the window lists it.
   - While a search is on, a row names the other email or number it found: "also (202) 555-0163, ext. 218 · 3 more".
   - Someone working here at no company says "No MC yet", as on Dispatchers; in the window too.
   - On a phone the rows are the shared table's label and value rows, as on the register's other tabs, not the screen's shorter cards.
   - "None" for a load board means no open seat. The provider shows once, however many seats.
   - Where someone works now is one rule for the whole list (`mcNowSql`, dispatch/create-member.ts), tested against the one IT's removals use.
8. **Records it now catches** (1 to 2 days): sign-ins with the email of someone who left, replaced accounts, turned off early. The compare pages list an account that is on although a finished removal lists it, before the last day too.
   **As built** (Dec 30, 2026):
   - The register itself says which accounts of people working here aren't theirs to use now (`aside` on the account: TURNED_OFF or REPLACED, whose, their main one and last day). Its state stays IN_USE. Between the two deploys an older page lists these rows without their reason; there is no migration, and any order works. The seats with a leaver's email are `says.signIns`.
   - The three share Records to correct with what was there. Order: no owner, held by two, over its seats, sign-ins with a leaver's email, replaced ones.
   - Turned off early and on again is the last of its group in Still on. With one there, the title, the alert, the home page and the window before checks go off say "people who left or are leaving", or "who are leaving" when it is only them (`leaving` in the counts).
   - Turned off early, seen on by a read that has since ended: it goes to Check by hand as "Turned off by IT, check it", with no button: the row says to check it there, and that it leaves after the next read, or once they have left and IT confirms it. The alert and the home page say "to check by hand" without saying who.
   - A replaced number on the same RingCentral user as the main one, or a replaced email that is now another address of the holder's own Google account, isn't asked about: turning it off would stop their work.
   - On the compare pages a replaced one that is on is under Matching, first, with "Replaced, still on": it is allowed to be on, so it isn't counted as a difference. The register's button opens that tab. One that two RingCentral accounts hold is there too, not under In two accounts. One turned off early that is on is a difference, "Removal done, still active" or "still enabled".
   - A replaced one that a load board sign-in uses also says "Riley Stone signs in to Bluebird DAT with it. Move that sign-in first."
   - The People tab no longer asks the manager to record an email or number IT is making for an open move: it says "Not yet" (`coming`; S99-7-5), until the whole move is finished: only then is it theirs.
   - One recorded as a company line or mailbox while someone here still has it shows that as its badge, not In use.
9. **Keep it on, for a replaced account** (1 to 2 days). **Approved** Dec 30, 2026, with this name: it was drawn as Mark as known, which stays the name of the compare pages’ own marks.
   - **Why:** a replaced email or number that is still on stays in Records to correct until it is turned off. Someone may still need it, such as an old number drivers call. The only other way to clear it today is to record it as a company mailbox or line, which isn't true.
   - **Who:** IT specialists and administrators, the same as Mark as known on the compare pages. The emergency administrator sees no button.
   - **Where:** in the menu of a "Replaced, still on" row on the register, first. Not a new page, and not on the compare pages, which only show the mark.
   - **What it asks:** why, required, up to 500 characters. An SSN is refused, said under Why, and what was typed stays. Closing the window with a reason typed asks before discarding it. On a phone it is the shared full-height window. Its text is linked to the window, so it is read out.
   - **Then:** the row leaves Needs attention and its count, and "In Needs attention" goes from under the person's name. A line above the lists says "(202) 555-0118, ext. 204 is kept on. It is under RingCentral numbers." (Company emails for an email), and the focus goes to the next row, as after the register's other saves. On its own tab the row keeps its badge in grey, its Compared with Google or RingCentral button and what the last read says, and adds who kept it on, when and why. The person's Accounts window and the compare page's Matching tab say the same.
   - **Unlike a leaver's marked row,** which stays in Still on: that account should be off, and this one may stay on.
   - **One sentence for every mark,** here and on both compare pages: "Kept on by Taylor Brooks, Dec 30, 2026: Drivers still call it." (the compare pages' own marks: "Marked as known by …"), with the reason exactly as typed. One window for all three places.
   - **It ends by itself** when Google or RingCentral says something else about the account (its state, whose user it is, that user's name, email or extension), when the holder's main email or number changes, when the account's holders change, when it is recorded as a company mailbox or line, when someone here is recorded as using it or IT keeps it open for someone, or when the holder leaves. When they leave, or IT's finished removal lists it, it is flagged as any other: a mark made for someone working here never hides a leaver's account. While the holder has a setup or move open the register doesn't ask about the account, so the clean-up leaves the mark alone and judges it at the first good read afterwards.
   - **An ended mark is deleted at the next good read,** for Google too (which today only hides it), so it never comes back by itself. Only marks of this kind: the compare pages' own marks keep their rule.
   - **Taking it back:** Don't keep it on, first in the row's menu, without asking, as on the compare pages. The row goes back to Records to correct and the reason is deleted. The line above the lists says so and the focus stays on the row. If it can't be saved, an alert there says nothing changed.
   - **Refused:** with no reason the button waits. If the account changed since the page showed it, nothing is saved; the window says so and offers only Close.
   - **Two RingCentral accounts with the same number:** one answer keeps it on in each account that has it on, all together, and it counts only while every one holds. Don't keep it on removes them all.
   - **Kept:** the account, who, when and why, until the mark ends. No history, as on the compare pages. Marks also go when a connection is removed, when an MC's RingCentral checks are turned off, after 30 days without a good RingCentral read, or when its credentials turn out to be another account's. The windows that count them say "2 emails marked as known or kept on", or "2 numbers …" (today "differences"), and count an email or number once.
   - **Help on the compare pages:** Matching rules add "If IT chose Keep it on in the Accounts register, the row says so, with the reason. To undo it, use Don’t keep it on there." RingCentral's "What is read, and kept" says "with the marks made here and on the Accounts register".
   - **Never sent or changed:** nothing goes to Google, RingCentral, Telegram or Claude.
   - **Requests:** two new ones on the register, to mark and to take back, for the same two roles and in the web's allowlist. The API works the row out again itself; the page sends only the account, the reason and which state it showed. The register's part only finds the row and refuses; the Google and RingCentral services save and delete the marks. Both take the connection's row first, as RingCentral's does today and Google's doesn't yet, so no mark is left behind when a connection is removed at that moment.
   - **Migration:** none. The marks use the tables the compare pages use (`google_known`, `rc_known`), with a kind of their own that the compare pages' requests refuse. What a mark holds to is one hash (SHA-256), worked out in one place for the register, the compare pages and the clean-up after a read. RingCentral's clean-up must know the new kind, or it would delete each mark within the hour.
   - **During the deploy:** API first, then web; no quiet time. An older web page has no menu item, and shows a marked row on its own tab as "Replaced, still on" without the reason until it is reloaded. The API says which rows offer it, so a newer page on an older API doesn't. An older API deletes RingCentral marks it doesn't know at its next read, so one made in those few minutes may have to be made again: the row simply comes back.
   - **Tests to have:** a mark survives a read with nothing changed; off and on again, the main number changed and back, and the holder leaving and returning each need a new mark; an open move leaves it alone; every way an account stops being replaced, in both services; two people at once.
   - **Demo:** Riley Stone's replaced number can be marked; one marked row to look at.
   - **Not included:** saying which of two emails is the main one. When a manager records a newer email while IT's setup still holds the old one, the register calls the newer one replaced; keeping it on is the answer until IT's setup is corrected.
   - Screens: RegisterKnownScreen, RegisterKnownNumbersScreen, RegisterKnownStatesScreen, RegisterKnownPhoneScreen, RegisterKnownNumbersPhoneScreen.
   **As built** (Dec 30, 2026):
   - An account whose record changed is refused with the same words as one Google or RingCentral changed, and so is one read again between the page and the save.
   - Every refusal other than that (a network failure too) shows under Why, which gets the focus, on the compare pages as well. Closing Mark as known with a reason typed now asks first on Compared with Google too, as it did on RingCentral's.
   - Every mark has its date in the reader's own time. An older API sends the register no date, and the sentence leaves it out.
   - A Google read that ends after its checks were turned off ends no mark: turning Google's checks off keeps them, unlike RingCentral's.

### Defaults, approved
1. When a read says a leaver's account is off, the register shows that and stops flagging it. Nobody presses anything. If that connection is removed later, those accounts come back to Check by hand **(approved Dec 29)**.
2. "Record as closed" becomes "Confirm it's off", and shows only when the workspace can't check the account **(approved Dec 29)**.
3. An account confirmed off, or on a finished removal, is flagged again when a read says it is on **(approved Dec 29)**.
4. The last good read stands when newer reads fail, with its date **(approved Dec 29)**.
5. The home page counts accounts an open removal lists too, so one person can show twice there **(approved Dec 29)**.
6. What Google or RingCentral says shows only for people who left and replaced accounts, not for people working here **(approved Dec 29)**.
7. IT specialists see one person's accounts in a window on the register, not the person's page. It shows the email each load board seat signs in with, which can be a personal one, as the Load boards tab does today **(approved Dec 29)**.
8. No email or number lists people here with no email or no number for a dispatcher, and no email for a support or updater. A support without a number is fine **(approved Dec 29)**.
9. Accounts that aren't in the workspace show in a card below the lists and in the search, not in Needs attention or on the home page **(approved Dec 29)**.
