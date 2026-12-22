## Section 88: Closing emails at other companies (drawn Dec 22, 2026, waiting for the user's approval; nothing is built)

**Why:** the user, Dec 22, 2026: "I don't see archive button for another company account in IT remove step."

**The cause, tested on fictional data with a fake Google server:**

| Leaver's emails | Today |
|---|---|
| Main email at the main company, a second one at an MC connected with actions on | The main email has its button. The second has no button and no Google line. |
| Only an email at a connected MC, recorded under Accounts at other companies | No button, no Google line. The API answers "Close this account by hand." |
| The same MC email recorded as the main email | The button is there and works through the MC's connection. |

- **It is a gap in the approved design, not a bug against it.** Section 33 made every other company's email a by-hand step. Section 75 gave MC emails buttons, but only drew a checklist's one main email.
- **It also hides open accounts:** archiving the main email marks the Google Workspace step Completed, though the other companies' emails may still be open.

Screens: Design System section 88 (OtherEmails*Screen).

### What changes
The removal's **Google Workspace** step lists the leaver's emails at other companies under the main one, each with its own Google line, its own button and its own record. The button, its confirmation, its checks and its refusals are section 75's. The step is Completed only when every email is recorded.

### What each email shows
| Case | The row | Button |
|---|---|---|
| The MC is connected, actions on, tests passed | "Active in Lakeside Carriers' Google" | **Archive in Google** or **Suspend in Google**, as the manager chose for this removal; ⋯ Record what I did |
| Already archived or suspended there | "Archived in … Google", with when it was read | Record what I did (starts at Archived) |
| No connection, or actions off | "Not connected: close it by hand" / "Google buttons are off for this company: close it by hand" | Record what I did |
| Key refused, or the connection's tests not passed | "Its Google connection needs a new key" / "…isn't ready yet", then "close it by hand" | Record what I did |
| Google didn't answer | "Couldn't reach Google", with the last read's time | the Google button stays, and tries again; ⋯ Record what I did |
| Not in that Google, or only an alias of another account there | "Not found in …" / "This is another name for a different account there" | Record what I did |
| The manager chose Delete | "Delete stays by hand for other companies" | Record what I did |
| **Someone staying uses it** (signs in to a load board seat with it, uses it, or was handed it) | "Keep it: Jordan Vale still signs in to Northwind Truckstop with it. Move their seat first to close it." | none, and nothing to record |
| Recorded | "Archived in Google · Morgan Ellis · Dec 19, 5:10 PM", or "Archived by hand · …" | none; a by-hand record has ⋯ Change what I recorded until the step is Completed |

- **The leaver's own seat doesn't keep an email open.** The row says "Casey's own seat on Lakeside DAT signs in with it: end that seat in Business software too."
- The same address as the main email is not listed twice.
- **Before the last day:** the rows show, with "The Google buttons appear on their last day."
- **Finished, cancelled or reversed removal:** what was recorded, no buttons.

### The confirmation
The existing Archive and Suspend dialog, saying which company's Google it runs in. Two differences:
- **Forwarding** was asked for the main email only: "New email to this address isn't forwarded."
- **The Dispatch group tick** shows only when they are a member of that MC's own Dispatch group and that connection's group test passed. It never completes the checklist's Dispatch group step, which is about the main company. If the group half fails, the account stays closed and the row says so.

### How the step completes
- Each result is saved on its own. After one, the step is **In progress** and says "1 of 3 still to record".
- The last one marks the step Completed, whichever email it is. If it is the checklist's last open step, IT still finishes with Update, as today.
- In Update, Completed is left out while an email is open, and the Status hint names it. The API refuses it too.
- **Done in part:** the row says what worked and what didn't, with **Try again**, which skips what is done.
- A step already Completed before this is deployed stays Completed.
- If the manager corrects an address, its record no longer counts and the row is open again. Corrections already reopen the step.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, administrator | the rows | Archive, Suspend, record; 30 Google actions an hour each, counted together with the others |
| GM | the rows, on the read-only checklist they have today | nothing |
| Emergency administrator, everyone else | nothing new (the routes answer 403) | nothing |

### Refused, and why
| When | Answer |
|---|---|
| Someone staying began using it | 409 "Jordan Vale still uses this email, so it stays open. Reload." |
| It is an alias in Google | 409 "In Google this is another name for a different account. Close it by hand." |
| The address or the removal changed | 409 "This changed meanwhile. Reload and try again." |
| Recorded already | 409 "This email is already recorded. Reload." |
| Not connected, actions off, key or tests | 400 "Close this account by hand." |
| Before the last day | 400 "They're still working: close their emails from their last day." |
| Finished or cancelled removal | the answers of today |
| Completed with an email open | 400 "Record each email at other companies first. Reload if you don't see them." |
| Google refuses | nothing recorded; Google's reason in the dialog, as today |
| 31st action in the hour | 429, as today |

### Close requests, coming back, the register (slice 2)
- **"Close one account" and "Change MC" requests:** Close the email gets the same line and button, for the one email the request is about. It is refused while an open load board seat uses it, as today.
- **When the removal finishes,** each email recorded as closed marks that account Closed on their page, as a close request does, if its RingCentral number is none or its step is done. The Accounts register then shows Closed. An email that was kept stays open and is not shown as Closed.
- **Coming back, or an undone removal:** nothing at another company comes back by itself. The page already lists what doesn't come back; it now names these. IT restores the account in that MC's Admin console, and the manager adds it again.
- **Marking someone as left whose only email is at another company** asks Archive, Suspend or Delete too. Today nobody is asked, and it is Suspend.

### What stays by hand
RingCentral at other companies (the RingCentral step), Delete, forwarding, Restore, a new password for a handed-over email, and every MC that isn't connected.

### Kept, and never kept
- **Kept:** in the removal's activity, the account, the company, what was done, by Google or by hand, who and when, and Google's request number.
- **Never:** the address in the activity, a password, or anything new read from Google.

### Messages and alerts
None.

### Migration and rollback
None. Records are removal activity entries, as section 84's seats are. An older API ignores the new kind.

### During the deploy
API first. An older web shows no rows: archiving the main email then works in Google, but the step can't be marked Completed from it, and says to update it as usual. An older API sends no rows, so the new web shows today's page. No quiet time.

### Live demo
A removal with three other emails: one with the button, one by hand, one kept for someone staying.

### Not included
- One button for all emails at once: each is a separate company and is confirmed on its own.
- A different choice per email: the manager's one choice covers them all.
- Leave checklists, and closing RingCentral by button.

### Slices
1. **The removal** (2 to 3 days): rows, buttons, records, Completed held back, the demo.
2. **Around it** (1 to 2 days): Closed on the page and in the register, the close and Change MC requests, asking when the only email is at another company.

### Defaults to confirm
1. One choice (Archive or Suspend) covers all of the leaver's emails. **(default, confirm)**
2. Completed waits until every email is recorded, including those closed by hand. **(default, confirm)**
3. Restore at another company stays by hand. **(default, confirm)**
