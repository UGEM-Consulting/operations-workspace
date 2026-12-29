# Section 99: Accounts register, what Google and RingCentral say

**Status:** drawn Dec 29, 2026, for approval. Nothing is built. The first group (what the reads say, the lists, the home page) was reviewed first; the user then asked for all the groups, and what "Record as closed" means.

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
| **Record as company mailbox**, or line | the address or number belongs to no person | as today |
| **Edit number of seats** | how many seats a DAT account has | as today |

"Archive" and "Disable" aren't used as button names: they would promise to do it in Google or RingCentral.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, administrator | the register with what the reads say; the home rows | what they can today; no new action |
| Emergency administrator | the register with what Google says, never RingCentral | nothing that saves, as today |
| Everyone else, the GM and View only included | nothing (403, as today) | nothing |

**The emergency administrator and RingCentral:** the API leaves out RingCentral states, read times, MC names, marks, and every list or count that depends on them. Leavers' numbers the register calls open are in one list of their own, "Numbers still open for people who left", with today's words, right after Still on, who left longest ago first. They aren't counted as accounts to check by hand, and the alerts name Google only. When nothing is Still on, their alert is amber: "2 numbers still open for people who left" (1: "1 number still open for someone who left"), with "This goes by the workspace's records only." Company and the People tab use only the workspace's records and email domains for them.

### Needs attention: three lists
An empty list isn't shown. Load board seats are rows in these lists. A row is in the first list that fits:

| List | What is in it | Order |
|---|---|---|
| **Still on for people who left** | A leaver's account that is on: Active in Google; or RingCentral says Enabled, Not activated or a status the workspace doesn't know. Also when IT confirmed it off or a finished removal lists it, and a number on a leaver's RingCentral user that the workspace has no record of | signed in after their last day, then who left longest ago; marked as known last |
| **Check by hand** | A leaver's account the workspace can't check and nobody has answered for, or a leaver's load board seat | who left longest ago first |
| **Records to correct** | No owner; held by 2 people; a DAT account over its seats; a load board sign-in with a leaver's email; a replaced account that is still on | in this order |

A leaver's account that the read says is off isn't in any list. Its state says so on Company emails or RingCentral numbers. An open removal that lists it stays in IT tasks as today.

The cases that need a rule of their own:

| Case | Where |
|---|---|
| People here still use a leaver's account, and it is on | Still on, counted like the rest: the leaver may still know the password. Only the advice differs: "Riley Stone still uses it, so don't turn it off. Change its password and sign out its other devices, then ask Riley's manager to record it." It leaves the list once it is recorded for Riley or as a company mailbox. Not checked: Check by hand, with the same advice. Off: Records to correct, "Riley Stone is recorded as using it, but it is off." |
| Someone here signs in to a load board with a leaver's email that is on | Still on, with "Alex Kim signs in to Bluebird DAT with it. Move that sign-in first." |
| The address is now another name for the Google account of someone working here, or is an active staff sign-in | not flagged: "Now another address of Riley Stone's Google account", "Now Riley Stone's staff sign-in" |
| The address is another name for the leaver's own renamed account | Still on: "Active in Google as casey.new@example.test" |
| The number is on someone else's RingCentral user | not flagged: "Now on Riley Stone's RingCentral user" |
| RingCentral has the number with no user | not flagged: "In RingCentral with no user" |
| The number is in two RingCentral accounts | Still on if it is on in either |
| Anything else flagged that fits nothing above | Check by hand |

### What a row says
Only on leavers' rows and replaced accounts, on Needs attention, Company emails and RingCentral numbers. For people working here the compare pages say it already.
- **The badge is the state, in the service's own word.** Red "Still on". Grey "Suspended in Google", "Archived in Google", "Not in Google", "Disabled in RingCentral", "In RingCentral with no user" or "Not in RingCentral" when it is off. Grey "Someone else's now". Grey "Off" when no read says it: "On IT's finished removal." or "Checked by hand by Taylor Brooks, Dec 22, 2026". Today's badges everywhere else. "Closed" is no longer used on the register.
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
- **"Not in RingCentral" needs proof.** Only when the workspace knows whose MC the number is in (as the removal checklist works it out), and that MC's account had a complete read after they left, not one of test users only. Otherwise it isn't checked. The same for "Not in Google" and the email's domain.
- **The last good read stands until a newer one.** After 24 hours without a good read the state keeps its date: "Active in Google on Dec 27, the last read", "Suspended in Google on Dec 27, the last read". A person's own check doesn't expire either, and the line above the lists names the read that fails. One exception, not checked: an account that wasn't in the last good read, of someone who left after it.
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
5. green: "Nothing flagged", with "Nothing needs attention at the last read of Google and RingCentral." It names only what was read. With nothing read: "Nothing needs attention in the workspace's records. Google and RingCentral haven't been read."

Its text counts the rest: "Also: 2 to check by hand, 5 records to correct and 1 marked as known." Today's "Not checked by the register" list stays below the lists, and inside the green alert. The alert always counts every company, whatever the filter.

### Finding things
- **Search** also finds an extension: "231" finds the number with extension 231, and its person. An extension shows after its number, "(202) 555-0181, ext. 231", from the workspace's records. A difference with RingCentral stays on Compared with RingCentral.
- **Company** filters every tab: All companies, the main company, each MC that has an account here, and Not known. It works with the search. The company stays in the page's address, so Back keeps it; the search doesn't, because it can hold an email or a number.
- **Which company an account belongs to** comes from the rule the removal checklist uses: the person's account at that company, then the email's domain, then the RingCentral account that has the number. A load board account has its own company. When none says, it is under Not known.
- A search or filter hides the lists with no match. When no list has one, a single card says "Nothing matches "…" here.", or "Nothing at Bluebird here.", with Clear search or Show all companies. Tab counts follow both.

### People: one person's accounts
A new tab, after Load boards.

| Column | What it says |
|---|---|
| Person | name, position, company; "Setup open", "On leave" or "Left Dec 19" |
| Email, Number | the main one, with its extension; "Not recorded" in amber when it is missing; "2 more" when there are others |
| Load boards | "DAT, Truckstop", or none |
| Button | Accounts |

- **Who is listed:** everyone working here or on leave, and people who left while something of theirs is in a list. A search also finds everyone else who left.
- **Show:** Everyone, or Something missing with its count.
- **Something missing:** a dispatcher with no company email or no RingCentral number recorded anywhere (their own, at another company, or shared), and a support or updater with no company email. Not while their setup is open. It says "Ask Avery Cole's manager to record it." It isn't in Needs attention or on the home page: nobody can get in through it.
- **Accounts opens a window** titled with the person's name: email, number and extension, accounts at other companies, load board seats and what they share, each with its state as on the register. Open setup or Open removal when there is one; administrators also get Open their page. It saves nothing.
- **Every name on the register opens the same window.** Today IT specialists see plain names, because the person's page isn't for them. The window shows only what the register already shows them: never a personal email or phone, documents or history.

### Records the register now catches
- **A load board sign-in with a leaver's email.** Someone here signs in to DAT or Truckstop with an email that only people who left hold. "Signs in with casey.hart@example.test, the email of Casey Hart, who left Dec 19. Change the sign-in on Bluebird DAT, then record it." Button: Open account. Not when the email is a company mailbox, is kept open for them, or is recorded as shared with them.
- **A replaced account that is still on.** Someone here has a newer email or number on their record or newest setup, and the read says the older one is still on: "Replaced by (202) 555-0192, but still on. Turn it off if nobody needs it." Button: Compared with Google or RingCentral. Menu: Record as company mailbox, or line. It leaves when the read says it is off, or once it is recorded as the company's. Not when it is their account at another company or recorded as shared.
- **Replaced and off, or not checked:** badge "Replaced" instead of In use, on its own tab. Not flagged.
- **Turned off early:** a finished removal lists the account of someone still working here. Badge "Turned off by IT", with "Their last day is Dec 31." instead of In use. Not flagged. If it is still on after the last day, it is under Still on like any other.

### The button on each row
| Row | Button | Menu |
|---|---|---|
| An open removal lists it | Open removal | none |
| Still on, no open removal lists it | Compared with Google, or Compared with RingCentral | Record as company mailbox, or line, as today; It isn't off, when IT had confirmed it off |
| Still on, and the workspace has no record of the number | Compared with RingCentral | none |
| Check by hand, and people here still use it | Record as company mailbox, or line | none |
| Check by hand, the rest | Confirm it's off; Open account for a seat | Record as company mailbox, or line, as today |
| Off, checked by hand | It isn't off | none |
| Off by a read, or someone else's now | none | none |

A row in Still on has no button that hides it. IT turns the account off in Google or RingCentral, and it leaves after the next read. The compare page opens on that one row (the link carries a code for it, never the email or number), on the tab that holds it (Marked as known for a marked row), and has Read now to see it at once. Everything else keeps today's button. On a tablet or a zoomed laptop the words of the button and the badge wrap, so the table never scrolls sideways.

### Confirm it's off
- **Title:** "Confirm drew.park@lakeside.example.test is off?"
- **It says what to check and what it does:** "Look in Lakeside's Google first: suspended, archived or deleted all count as off." For a number: "Look in Lakeside's RingCentral first: the user is disabled or deleted, or the number was released." Then "This saves your answer in the workspace. It changes nothing in Google." An optional note, as today.
- **An account at another company** with an email and a number: one answer for both, as today, naming both. When a read says one of them is still on: "Number: still on. RingCentral said so at 2:10 PM today, so it stays under Still on until it is off."
- **Today's warnings stay:** the load board that still signs in with it, "Only an administrator can take this back, on Drew's page", and "Nothing else will flag it", since the workspace can't check it.
- **After it:** "drew.park@lakeside.example.test is off, checked by you. It is under Company emails."
- **It isn't off** asks first: "The register flags it again as still open for Drew Park."

### Home page: Needs you
| Row | Counts | Opens |
|---|---|---|
| "2 Google accounts still active for people who left" (red) | emails in Still on, not marked as known | the register, at that list |
| "1 number still enabled in RingCentral for someone who left" (red) | as today | Compared with RingCentral, as today |
| "2 accounts of people who left to check by hand" (amber) | everything in Check by hand, not marked as known | the register, at that list |

- An account an open removal lists is counted too. The home page shows a removal only when it is overdue, due today or blocked, so leaving these out could hide an account that is still on.
- Under the Google row: "They may still be able to sign in and read mail. The register says what to do with each." In the register, when Still on holds an account people here still use, the list's text ends "…first, unless its row says people here still use it."
- The register opens with the focus on that list's heading. If the list is empty by then, it opens as usual.
- Records to correct and Something missing never show on the home page: nobody who left can get in through them.
- The card's text: "Overdue first, then accounts still on for people who left, due today, blocked, accounts to check by hand, messages that didn't go and security." With a failing job: "Background jobs first, then overdue, …".
- These rows never go to Claude's morning plan, as the RingCentral row doesn't today. When they are the only rows, the plan isn't offered.

### Refused, and why
One new refusal. Confirm it's off keeps every one Record as closed has, with "confirmed as off" for "recorded as closed", and is refused when a newer read can check the account: "Google checks this account now. Reload to see what it says." An older web, whose button is on every open account, gets that answer too.

### Kept, and never kept
Nothing new is stored. The new routes answer only the list, the line, the button, the company, the extension, a person's accounts and the counts, picked field by field: never two-step status, org unit, exact sign-in time, or RingCentral names and emails. The CSV gains Extension, Company and "Google or RingCentral says" (the state only). It has no People part. History keeps its entries; their words become "Confirmed off" and "Taken back".

### Messages and alerts
None. No Telegram, email or bell.

### Migration and rollback
None. The answers already saved with Record as closed show as "Off, checked by hand".

### Where it lives, and during the deploy
A small API module of its own, which uses the register, Google and RingCentral (they can't use each other: both reads already depend on the register). It reads the register once per answer and decides the list, the line, the button and the home counts. The web decides nothing.

API first, no quiet time. The server page loads the register and this answer together, so rows never move between lists after the page opens.
- **An older API** answers 404, and the page shows today's one list.
- **A failed answer** does the same, with "Couldn't load what Google and RingCentral say. The rows below go by the workspace's records only."
- **An older web** never asks for it.

### Live demo
One row of each kind, for the fictional MCs already there, the People tab with two people missing something, and the two home rows.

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
1. **One rule** (1 to 2 days): the two shared functions, with a table test of every register state against every read state. The register doesn't change yet. The table test includes a staff sign-in kept from dispatch and a number whose user's email was handed on. The compare pages change in three ways: an address that is now someone else's isn't listed as "left, still active"; nor is an account IT answered for after the last read; and Compared with Google keeps showing the last good read, with its time and why, of an account whose checks are on but whose key is refused, untested or unreadable (Compared with RingCentral already does). Reading Google and the Google buttons still need a working key.
2. **The register** (2 to 3 days): the states, the three lists, Confirm it's off, and the CSV.
3. **The home page** (about 1 day): the two new rows.
4. **Extensions and Company** (1 to 2 days).
5. **People** (2 to 3 days): the tab, the window, and Something missing.
6. **Records it now catches** (1 to 2 days): sign-ins with a leaver's email, replaced accounts, turned off early.

### Defaults to confirm
1. When a read says a leaver's account is off, the register shows that and stops flagging it. Nobody presses anything **(default, confirm)**.
2. "Record as closed" becomes "Confirm it's off", and shows only when the workspace can't check the account **(default, confirm)**.
3. An account confirmed off, or on a finished removal, is flagged again when a read says it is on **(default, confirm)**.
4. The last good read stands when newer reads fail, with its date **(default, confirm)**.
5. The home page counts accounts an open removal lists too, so one person can show twice there **(default, confirm)**.
6. What Google or RingCentral says shows only for people who left and replaced accounts, not for people working here **(default, confirm)**.
7. IT specialists see one person's accounts in a window on the register, not the person's page **(default, confirm)**.
8. Something missing means no email or no number for a dispatcher, and no email for a support or updater **(default, confirm)**.
