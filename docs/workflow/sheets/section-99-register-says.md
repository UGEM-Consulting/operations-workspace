# Section 99: Accounts register, what Google and RingCentral say

**Status:** drawn and reviewed Dec 29, 2026, for approval. Nothing is built.

**Why:** the user looked for an email the register called "Still open for someone who left" and Google no longer had it. The workspace already knew: its hourly read of Google said so, but only on Compared with Google. The user asked for the first group of the register's improvements on Dec 29: show what the last read says, warn on the home page, and put urgent rows first.

Screens: Design System section 99 (RegisterSays*Screen, source docs/register-says/pages110.cjs). Review: docs/reviews/section-99-register-says-design.md.

### What changes
| Today | New |
|---|---|
| A flagged row goes by the workspace's records only | A leaver's row also says what Google or RingCentral said at the last read |
| One list, ordered by email and number | Four short lists, the most urgent first |
| A closed account that is still on shows Closed and isn't flagged | It is flagged in the first list |
| The home page warns about leavers' RingCentral numbers only | It warns about their Google accounts too, and accounts to check by hand |

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, administrator | the register with what the reads say; the home rows | what they can today; no new action |
| Emergency administrator | the register with what Google says, never RingCentral | nothing that saves, as today |
| Everyone else, the GM and View only included | nothing (403, as today) | nothing |

**The emergency administrator and RingCentral:** the API leaves out RingCentral states, read times, MC names, marks, and every list or count that depends on them. Leavers' numbers the register calls open are in one list of their own, "Numbers still open for people who left", with today's words, right after Still on, who left longest ago first. They aren't counted as accounts to check by hand, and the alerts name Google only. When nothing is Still on, their alert is amber: "2 numbers still open for people who left" (1: "1 number still open for someone who left"), with "This goes by the workspace's records only."

### Needs attention: four lists
An empty list isn't shown. Load board seats are rows in these lists. A row is in the first list that fits:

| List | What is in it | Order |
|---|---|---|
| **Still on for people who left** | A leaver's account that is on: Active in Google; or RingCentral says Enabled, Not activated or a status the workspace doesn't know. Also when the register says Closed, and a number on a leaver's RingCentral user that the workspace has no record of | signed in after their last day, then who left longest ago; marked as known last |
| **Check by hand** | A leaver's account the register calls open and the workspace can't check, or a leaver's load board seat | who left longest ago first |
| **Records to correct** | No owner, held by 2 people, a DAT account over its seats, or a leaver's account that is off while the record says people here still use it | as today |
| **Already off** | A leaver's account the register calls open, that is off, gone or someone else's now | who left longest ago first |

The cases that need a rule of their own:

| Case | List |
|---|---|
| People here still use a leaver's account, and it is on | Still on, counted like the rest: the leaver may still know the password. Only the advice differs: "Riley Stone still uses it, so don't turn it off. Change its password and sign out its other devices, then ask Riley's manager to record it." It leaves the list once it is recorded for Riley or as a company mailbox. Not checked: Check by hand, with the same advice |
| The address is now another name for the Google account of someone working here, or is an active staff sign-in | Already off: "Now another address of Riley Stone's Google account", "Now Riley Stone's staff sign-in" |
| The address is another name for the leaver's own renamed account | Still on: "Active in Google as casey.new@example.test" |
| The number is on someone else's RingCentral user | Already off: "Now on Riley Stone's RingCentral user" |
| RingCentral has the number with no user | Already off: "In RingCentral with no user" |
| The number is in two RingCentral accounts | Still on if it is on in either |
| Anything else flagged that fits nothing above | Check by hand |

### What a row says
Only on leavers' rows, on Needs attention, Company emails and RingCentral numbers. For people working here the compare pages say it already.
- **The badge:** "Still on" in the first list, "Off, not recorded as closed" or "Not theirs now, not recorded as closed" in Already off, and today's badges everywhere else.
- **Google:** "Active in Google", "Suspended in Google", "Archived in Google" or "Not in Google", with the last sign-in when the read has one. After their last day: "Signed in Dec 27, after their last day".
- **RingCentral:** "Enabled in RingCentral", "Not activated in RingCentral", "Disabled in RingCentral", "In RingCentral with no user" or "Not in RingCentral".
- **Not checked, with its cause:**
  - "Not checked: no connected Google account covers this email" (or RingCentral, this number);
  - "Not checked: Bluebird's Google checks are off";
  - "Not checked: Google hasn't been read since Dec 27", or "hasn't been read yet";
  - "Not checked: the workspace isn't connected to DAT" (or Truckstop).
- **One line above the lists** says when Google and RingCentral were last read. With several accounts it gives the oldest read, and names each exception on a line of its own: "Couldn't read Bluebird's RingCentral since 9:05 AM today, showing that read.", "Bluebird's Google checks are off.", "Cedar's Google hasn't been read yet."

### Rules
- **One rule, not a copy.** "What the last read says of this account" becomes one function for Google and one for RingCentral. The compare pages, the register and the home page all use it, so they always agree.
- **"Not in RingCentral" needs proof.** Only when the workspace knows whose MC the number is in (as the removal checklist works it out), and that MC's account had a complete read in the last 24 hours, not one of test users only. Otherwise the number is under Check by hand. The same for "Not in Google" and the email's domain.
- **An old read never clears anything.** After 24 hours without a good read, a row can stay in Still on ("Active in Google on Dec 27, the last read"), but is never put under Already off. A Google key that is refused, replaced but not yet tested, or unreadable counts as a failed read, so the last good read stands until then. Checks turned off means not checked.
- **"Someone else's now" needs proof too.** Either the email, or the RingCentral user's email, is an active staff sign-in (someone who moved from dispatch to the office keeps theirs), or the account's main address is held now by someone working here. Without that it is still the leaver's.
- **IT's newer answer wins until the next read.** An account recorded as closed, on a removal finished, or closed at another company, after the last read, leaves the lists, the home page and the compare pages' differences. If the next read still says it is on, it comes back.
- **Marked as known** on a compare page: the row stays in its list, last, with "Marked as known" and its note. The alert and the home page don't count it. A closed account marked as known isn't flagged. Recording a marked account as closed ends its mark, as any change to the record does today.
- **Nothing changes by itself:** the workspace never records an account as closed because a read says it is gone. A person presses it.

### The alert on top
The first that fits:
1. red: "3 accounts are still on for people who left" (1: "1 account is still on for someone who left");
2. amber: "2 accounts of people who left to check by hand" (1: "1 account of someone who left to check by hand");
3. amber: "3 records to correct" (1: "1 record to correct");
4. blue: "2 accounts of people who left aren't recorded as closed", with "They are off, gone or someone else's now." (1: "1 account of someone who left isn't recorded as closed", "It is off, gone or someone else's now.");
5. blue: "1 account is still on, marked as known";
6. green: "Nothing flagged", with "Nothing needs attention at the last read of Google and RingCentral." It names only what was read. With nothing read: "Nothing needs attention in the workspace's records. Google and RingCentral haven't been read."

Its text counts the rest: "Also: 2 to check by hand, 3 records to correct, 2 already off and 1 marked as known." Today's "Not checked by the register" list stays below the lists, and inside the green alert.

### Searching
A search hides the lists with no match. When no list has one, a single card says today's "Nothing matches "…" here." with Clear search.

### The button on each row
| Row | Button | Menu |
|---|---|---|
| An open removal lists it | Open removal | none |
| Still on, no open removal lists it, and the register calls it open | Compared with Google, or Compared with RingCentral | Record as closed, then today's |
| Still on, and the register calls it Closed | the same | Not closed, when it was closed with Record as closed |
| Still on, and the workspace has no record of the number | Compared with RingCentral | none |
| Still on or Check by hand, and people here still use it | Compared with Google or RingCentral when it is on; Record as company mailbox (or line) when not checked | Record as company mailbox (or line), when it isn't the button. Never Record as closed, as today |
| Check by hand and Already off, the rest | Record as closed; Open account for a seat | as today |

Record as closed isn't the main button on a Still on row: it would hide the row until the next read (until morning, after 7 PM) and turn nothing off. The compare page opens with that email or number already searched, on the tab that holds it (Marked as known for a marked row), and has Read now to confirm it is off. Everything else keeps today's button.

On a tablet or a zoomed laptop the words of the button and the badge wrap, so the table never scrolls sideways.

### Record as closed says what the read says
| The read | What the dialog says instead of "First check in …" |
|---|---|
| Not in Google | "Google had no account with this email at 2:05 PM today." |
| Suspended or archived | "Google said this account is suspended at 2:05 PM today." |
| Not in RingCentral | "RingCentral had no user with this number at 2:10 PM today." |
| Disabled | "RingCentral said this user is disabled at 2:10 PM today." |
| In RingCentral with no user | "RingCentral had this number with no user at 2:10 PM today." |
| Another address of someone else's account | "Google says this is now another address of Riley Stone's account, so leave it on there." |
| Someone's staff sign-in | "This is now Riley Stone's staff sign-in, so leave it on in Google." |
| On someone else's user | "RingCentral says this number is now on Riley Stone's user, so leave it on there." |
| Still on | a warning, not a refusal, because IT may have turned it off since the read: "Google said this is active at 2:05 PM today", "Turn it off there first. If it is still on at the next read, this row comes back." |
| Not checked | as today |

An email and a number together: one line for each.

### Home page: Needs you
| Row | Counts | Opens |
|---|---|---|
| "2 Google accounts still active for people who left" (red) | emails in Still on, not marked as known | the register, at that list |
| "1 number still enabled in RingCentral for someone who left" (red) | as today | Compared with RingCentral, as today |
| "2 accounts of people who left to check by hand" (amber) | everything in Check by hand | the register, at that list |

- An account an open removal lists is counted too. The home page shows a removal only when it is overdue, due today or blocked, so leaving these out could hide an account that is still on.
- Under the Google row: "They may still be able to sign in and read mail. The register says what to do with each." In the register, when Still on holds an account people here still use, the list's text ends "…first, unless its row says people here still use it."
- The register opens with the focus on that list's heading. If the list is empty by then, it opens as usual.
- Records to correct and Already off never show on the home page: nobody can get in through them.
- The card's text: "Overdue first, then accounts still on for people who left, due today, blocked, accounts to check by hand, messages that didn't go and security." With a failing job: "Background jobs first, then overdue, …".
- These rows never go to Claude's morning plan, as the RingCentral row doesn't today. When they are the only rows, the plan isn't offered.

### Refused, and why
No new refusal. Record as closed keeps every one it has.

### Kept, and never kept
Nothing new is stored. The new route answers only the list, the line, the button and the counts, picked field by field: never two-step status, org unit, exact sign-in time, or RingCentral names and emails. The CSV gains one column, "Google or RingCentral says", for leavers' rows, with the state only.

### Messages and alerts
None. No Telegram, email or bell.

### Migration and rollback
None.

### Where it lives, and during the deploy
A small API module of its own, which uses the register, Google and RingCentral (they can't use each other: both reads already depend on the register). It reads the register once per answer and decides the list, the line, the button and the home counts. The web decides nothing.

API first, no quiet time. The server page loads the register and this answer together, so rows never move between lists after the page opens.
- **An older API** answers 404, and the page shows today's one list.
- **A failed answer** does the same, with "Couldn't load what Google and RingCentral say. The rows below go by the workspace's records only."
- **An older web** never asks for it.

### Live demo
One row of each kind, for the fictional MCs already there, and the two home rows.

### Not included
- Reading Google or RingCentral when the page opens: it uses the hourly read. Read now stays on the compare pages.
- Turning an account off from the register: removals do that.
- Recording several accounts as closed at once.
- Mark as known from the register.
- DAT and Truckstop: there is no connection to either.
- Extensions, a filter by MC, and one person's accounts together (the second group of improvements).

### Slices
1. **One rule** (1 to 2 days): the two shared functions, with a table test of every register state against every read state. The register doesn't change yet. The table test includes a staff sign-in kept from dispatch and a number whose user's email was handed on. The compare pages change in three ways: an address that is now someone else's isn't listed as "left, still active"; nor is an account IT recorded as closed after the last read; and Compared with Google keeps showing the last good read, with its time and why, of an account whose checks are on but whose key is refused, untested or unreadable (Compared with RingCentral already does). Reading Google and the Google buttons still need a working key.
2. **The register** (2 to 3 days): the lines, the four lists, the dialog and the CSV.
3. **The home page** (about 1 day): the two new rows.

### Defaults to confirm
1. A closed account that Google or RingCentral says is still on is flagged on the register too **(default, confirm)**.
2. Record as closed on an account that is still on warns, and doesn't refuse **(default, confirm)**.
3. A read older than 24 hours never puts a row under Already off **(default, confirm)**.
4. The home page counts accounts an open removal lists too, so one person can show twice there **(default, confirm)**.
5. What Google or RingCentral says shows only on leavers' rows, not on people working here **(default, confirm)**.
