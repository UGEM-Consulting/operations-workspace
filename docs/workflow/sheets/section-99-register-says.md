# Section 99: Accounts register, what Google and RingCentral say

**Status:** drawn Dec 29, 2026, for approval. Nothing is built.

**Why:** the user looked for an email the register called "Still open for someone who left" and Google no longer had it. The workspace already knew: its hourly read of Google said so, but only on Compared with Google. The user asked for the first group of the register's improvements on Dec 29: show what the last read says, warn on the home page, and put urgent rows first.

Screens: Design System section 99 (RegisterSays*Screen, source docs/register-says/pages110.cjs).

### What changes
| Today | New |
|---|---|
| A flagged row goes by the workspace's records only | It also says what Google or RingCentral said at the last read |
| One list, ordered by email and number | Four short lists, the most urgent first |
| A closed account that is still on shows Closed and isn't flagged | It is flagged in the first list |
| The home page warns about leavers' RingCentral numbers only | It warns about their Google accounts too, and accounts to check by hand |

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, administrator | the register with what the reads say; the home rows | what they can today; no new action |
| Emergency administrator | the register with what Google says, never RingCentral, as on the compare pages | nothing that saves, as today |
| Everyone else, the GM and View only included | nothing (403, as today) | nothing |

### Needs attention: four lists
A row is in the first list that fits. An empty list isn't shown. Load board seats are rows in these lists.

| List | What is in it | Order |
|---|---|---|
| **Still on for people who left** | Only leavers hold it, and Google says Active, or RingCentral says Enabled or Not activated. Also when the register says Closed | signed in after their last day first, then who left longest ago |
| **Check by hand** | A leaver's account the workspace can't check, or a leaver's load board seat | who left longest ago first |
| **Records to correct** | No owner, held by 2 people, or a DAT account over its seats | as today |
| **Already off** | A leaver's account the register calls open, and Google says Suspended, Archived or Not in Google, or RingCentral says Disabled or Not in RingCentral | who left longest ago first |

### What a row says
- **Google:** "Active in Google", "Suspended in Google", "Archived in Google" or "Not in Google", with the last sign-in when the read has one. After their last day: "Signed in Dec 27, after their last day (Dec 19)".
- **RingCentral:** "Enabled in RingCentral", "Not activated in RingCentral", "Disabled in RingCentral" or "Not in RingCentral".
- **Not checked:** "The workspace can't check this email" (or number), because no connected account covers it, its checks are off, or nothing was read in the last 24 hours.
- The same line is on the Company emails and RingCentral numbers tabs, for people working here too. There it is information: differences for people working here are still counted only on the compare pages.
- One line above the lists says when each was last read, and names a read that failed.

### Rules
- **One rule, not a copy.** Which account an email or number belongs to, and what the read says of it, come from the functions the two compare pages use. The register never decides it again.
- **An old read never clears anything.** After 24 hours without a good read, a row can stay in Still on ("on Dec 27"), but is never moved to Already off.
- **IT's newer answer wins until the next read.** An account recorded as closed, or on a removal finished, after the last read leaves the lists. If the next read still says it is on, it comes back.
- **An email that is now another name for someone else's Google account** isn't still on for the leaver. The row says "Now another address of Riley Stone's account" and is under Already off.
- **A number now on someone else's RingCentral user** isn't still on for the leaver either, as on Compared with RingCentral.
- **Marked as known** on a compare page: the row stays in its list with "Marked as known" and its note, and the home page doesn't count it. A closed account marked as known isn't flagged.
- **Nothing changes by itself:** the workspace never records an account as closed because a read says it is gone. A person presses it.

### The button on each row
| Row | Button | Menu |
|---|---|---|
| An open removal lists it | Open removal | none |
| The register calls it open, no open removal lists it | Record as closed | as today |
| Still on, and the register calls it Closed | Open comparison (Compared with Google or RingCentral) | none |

Everything else keeps today's button.

### Record as closed says what the read says
- **Not there or off:** "Google had no account with this email at 2:05 PM today." instead of "First check in Google".
- **Still on:** a warning, not a refusal, because IT may have turned it off since the read: "Google said this is active at 2:05 PM today. Turn it off there first. If it is still on at the next read, this row comes back."
- **An email and a number together:** one line for each.
- **Can't be checked:** as today.

### Home page: Needs you
| Row | Counts | Opens |
|---|---|---|
| "2 Google accounts still active for people who left" (red) | Still on, emails, that no open removal lists | the register |
| "1 number still enabled in RingCentral for people who left" (red, as today) | as Compared with RingCentral counts it, less those an open removal lists | Compared with RingCentral, as today |
| "3 accounts of people who left to check by hand" (amber) | Check by hand that no open removal lists | the register |

- What an open removal lists is already on the home page as that removal, so it isn't counted twice.
- Records to correct and Already off never show on the home page: nobody can get in through them.
- These rows never go to Claude's morning plan, as the RingCentral row doesn't today.

### Refused, and why
No new refusal. Record as closed keeps every one it has.

### Kept, and never kept
Nothing new is stored. The answer holds a state, a last sign-in time and a read time that the compare pages already show to the same roles. The CSV gains one column, "Google or RingCentral says", with the state only.

### Messages and alerts
None. No Telegram, email or bell.

### Migration and rollback
None.

### During the deploy
API first, no quiet time. What the reads say comes from its own route, so:
- **an older API** answers 404, and the page shows today's one list;
- **a failed answer** does the same, with "Couldn't load what Google and RingCentral say. The rows below go by the workspace's records only.";
- **an older web** never asks for it.

### Live demo
One row of each kind, for the fictional MCs already there, and the two home rows.

### Not included
- Reading Google or RingCentral when the page opens: it uses the hourly read. Read Google now stays on the compare page.
- Turning an account off from the register: removals do that.
- Recording several accounts as closed at once.
- Mark as known from the register.
- DAT and Truckstop: there is no connection to either.
- Extensions, a filter by MC, and one person's accounts together (the second group of improvements).

### Slices
1. **The register** (2 to 3 days): what the reads say, the four lists, the dialog and the CSV.
2. **The home page** (about 1 day): the two new rows, and the RingCentral row's count.

### Defaults to confirm
1. A closed account that Google or RingCentral says is still on is flagged on the register too **(default, confirm)**.
2. Record as closed on an account that is still on warns, and doesn't refuse **(default, confirm)**.
3. A read older than 24 hours never puts a row under Already off **(default, confirm)**.
4. The home page leaves out Records to correct and Already off **(default, confirm)**.
5. The RingCentral home row stops counting what an open removal already lists **(default, confirm)**.
