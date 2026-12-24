## Section 88: Closing emails at other companies (drawn Dec 22, 2026, revised after its design review, approved by the user Dec 22, 2026 with the four defaults; slice 1 on dev Dec 22, slice 2 built Dec 22)

**Why:** the user, Dec 22, 2026: "I don't see archive button for another company account in IT remove step."

**The cause, tested on fictional data with a fake Google server:**

| Leaver's emails | Today |
|---|---|
| Main email at the main company, a second one at an MC connected with actions on | The main email has its button. The second has no button and no Google line. |
| Only an email at a connected MC, recorded under Accounts at other companies | No button, no Google line. The API answers "Close this account by hand." |
| The same MC email recorded as the main email | The button is there and works through the MC's connection. |

- **It is a gap in the approved design, not a bug against it.** Section 33 made every other company's email a by-hand step. Section 75 gave MC emails buttons, but only drew a checklist's one main email.
- **It also hides open accounts:** archiving the main email marks the Google Workspace step Completed, though the other companies' emails may still be open.

Screens: Design System section 88 (OtherEmails*Screen). Review: docs/reviews/section-88-other-company-emails-design.md.

### What changes
The removal's **Google Workspace** step lists the leaver's emails at other companies under the main one. Each has its own Google line, its own button and its own record. The step can be completed only when every email is recorded.
- The close itself, its confirmation and its Google failures are section 75's, for one address at a time.
- The list looks and behaves like section 84's seat list in Business software: same frame, heading, caption, status line and breakpoints.

### What each email shows
| Case | The row | Button |
|---|---|---|
| The MC is connected, actions on, tests passed | "Active in Google" | **Archive in Google** or **Suspend in Google**, as the manager chose; ⋯ Record what I did |
| Already archived or suspended there | "Archived in Google. Record it as Archived to finish." | Record what I did |
| No connection; buttons off; key refused; not tested | the reason, then "Archive it by hand in Lakeside Carriers' Admin console, then record it." | Record what I did |
| Google didn't answer | the last read, "(couldn't check again)" | Record what I did. The Google button is back once Check now reaches Google, as for the main email today |
| Not in that Google | "Not in Google. It may be deleted already, or the address may be wrong. Check it on Casey's page first." | Record what I did |
| An alias of another account | "Alias of another account. Don't close that account." | Record what I did |
| The manager chose Delete | "Delete stays by hand for other companies." | Record what I did |
| Google did only part of it | what worked, what didn't and when | **Try again**; ⋯ Record what I did |
| **Someone here still needs it** | "Keep open", who and why, then "Change its password and sign it out everywhere in …'s Admin console" | **Record password changed** |
| Recorded by hand | what was done, by whom and when | **Change**, until the step is Completed. For a kept email it is **Undo**: the row is open again |
| Archived or suspended by its button | the same | none |

- **Record what I did** offers Archived, Suspended, Deleted, and **Nothing to close** (it isn't there, or it's an alias of another account).
- **The leaver's own load board seat doesn't keep an email open.** The row says to end that seat in Business software too.
- The connection is chosen by the address's domain. If that isn't the company on the row, the row names whose Google it is.
- **Before the last day:** "The Google buttons appear on their last day." **Finished, cancelled or undone:** what was recorded, no buttons.

### Who keeps an email open (one rule, by address)
Anyone here except the leaver who:
1. was handed it, or shared it when the leaver was marked as leaving; or
2. has an open load board seat that signs in with it; or
3. has it recorded as their own now.

**Where point 1 is read from:** the sharing rows (`member_shared_accounts`) with this address and the leaver as owner, still open or ended by this leaving, whose user is still here. Not the names kept on the removal.

- It is read again when the button is pressed, not only when the page loads.
- **Shared but not handed over:** kept too, so nothing is closed by mistake. If that person says they don't need it, IT closes it by hand and uses ⋯ Record what I did. This is stricter than for the main email.
- **When a hand-over falls through,** a Completed step opens again as it does today, whichever company's email it was. That check stays by kind; only the main email's button, line and completion compare the address. For a seat or an own record, a Completed step stays as recorded.
- **The leaver may know the password,** so a kept email isn't finished until IT records that it was changed. This is about the mailbox. The Dec 18 decision that a shared load board sign-in needs no password change stands.
- While the step is open: if nobody needs it any more, the row turns back into one to close, and "password changed" no longer counts.
- **Fixed on the way:** today a handed-over email at another company also hides the main email's button, because the check looks at the kind and not the address.

### The confirmation
The existing Archive and Suspend dialog, naming the company whose Google it runs in. It adds "New email to this address isn't forwarded" (forwarding was asked for the main email only) and "Casey's other emails stay as they are."

### How the step completes
- Each result is saved on its own, and the step becomes **In progress**. A line names what is still to record, the main email included.
- **Rows never complete the step.** When everything is recorded, the line says "Everything is recorded. Mark the step Completed with Update." This is section 84's rule for seats. Two main-email cases change the line:
  - **Forwarding:** "Everything is recorded. Set the forwarding rule, then mark the step Completed with Update."
  - **A handed-over main email** has nothing to record today, so it isn't counted: "The other companies are recorded. Change casey.hart@…'s password first, then mark the step Completed with Update." Its Sign out and set a new password button leaves the step In progress while another email is open.
- The main email's button completes the step as today, but only when no other email is open. Otherwise it saves what was done and leaves the step In progress. By hand, Update saves the main email's result with In progress too.
- In Update, Completed is left out while an email is open, and the Status hint names it. The API refuses it too.
- **A record belongs to the address it was made for.** If IT or an administrator changes the address, the record no longer counts and the row is open again. Changing one company's address no longer clears the main email's result.
- A step already Completed before the deploy stays Completed, and finishing the removal doesn't check again.

### After pressing a button
- Focus moves to the next open email's button, or to the step's Update when none is left. A status line says what happened and what is left.
- Every button's name for a screen reader includes its address, the main email's too. Errors are announced.
- **On phones** the step's Update moves under its content, and buttons are full width and 44px high.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, administrator | the rows | Archive, Suspend, record; 30 Google actions an hour each, counted together with the others |
| Emergency administrator, GM | the rows, on the read-only checklist they have today | nothing (403) |
| Everyone else | nothing new | nothing (403) |

On the person's page (slice 2), administrators, dispatch managers and the GM see why an email was kept. View only sees the status, never who uses it.

### Refused, and why
Today's answers stay as they are: a connection that can't act (409), no connection (400), not due yet (409), finished or cancelled, Google's own refusals, and the hourly limit. New:

| When | Answer |
|---|---|
| Someone here needs it now | 409 "Jordan Vale still uses this email, so it stays open. Reload." |
| It is an alias of another account (the main email too) | 409 "In Google this address is an alias of a different account. Don't close that account. Check who uses it in the Admin console." |
| Recorded already, or the address changed | 409 "This request changed. Reload before saving." (today's words) |
| Not one of this person's emails on this removal | 404 |
| Completed with an email open | 400 "Record each email at other companies first. Reload if you don't see them." |

A refusal that says Reload replaces the dialog's button with **Reload**. Google's own failures keep **Try again**.

### The API
- **Two new routes in slice 1,** IT specialists and administrators only, each with its exact path in the BFF allowlist. Both take an account id, never an address:
  - POST google/actions/removal/:id/accounts/:accountId/close
  - PATCH it/removals/:id/accounts/:accountId (a by-hand record; password changed, or that undone)
- **A third in slice 2,** for account requests: POST, same roles, exact BFF path, the request's id and version only. It acts on that request's own email while Close the email is open, within the same 30 an hour.
- **One shared close** for the main email and the others, so the checks, the parts and the refusals live once.
- **Its own activity event** (OTHER_EMAIL_CLOSED), done, partly or failed, with the account id. Never GOOGLE_ACTION: Undo leaving and Try again read those as the main email's. It carries `key: GOOGLE_WORKSPACE` (for the older web's words) and never a field called `emailDone`. Try again reads only that account's own tries.
- **An address change** already writes COMPANY_ACCOUNT_CHANGED with the account's id. A result or an earlier try counts only if the email hasn't changed since the address was read, before Google was called. An address changed while Google worked keeps the result as history, and the row is open. Compared under the person's lock. The older API writes it too.
- **One count from the API** of what is still to record, the main email included, with the names.
- **Google is read side by side,** one read per email. One slow company never hides another's button.

### Locks and versions
- The order is person, company account, removal, for the record, the removal's finish and a close request's finish.
- Everything is checked before Google is called. Once Google has done it, the result is always saved, whatever the version.
- Two people pressing at once: the second is told it is recorded already.

### Undo leaving and coming back
- Undo reads the main email's own record. A step that is In progress only because of another company's email no longer asks IT to restore the main one, and the Undo dialog names the other companies' emails already closed. (Slice 1.)
- Nothing at another company comes back by itself. "Doesn't come back by itself" in Undo leaving and Rehire names the closed accounts. IT restores one in that MC's Admin console, then an administrator opens it again on their page (corrected in slice 2's review: IT specialists have no Dispatchers page). (Slice 2.)

### Around it (slice 2)
- **When the removal finishes,** the accounts whose email was recorded as closed become Closed on their page. One kept for a load board seat becomes Kept for load boards, which exists today. One kept for another reason stays Active, with "Kept for Jordan Vale" for those who may see why. Undo leaving does the same for what was already closed. If the account's RingCentral number is still on (or the email is kept and the number is off), the two are split, as Change MC does today. **Nothing to close** changes nothing on their page: the address there needs correcting.
- **The Accounts register** shows those as Closed, which means also reading closed accounts at other companies. A kept one shows who it is kept for and isn't counted in Needs attention while they still need it; after that it is Left open. Removals finished before this read as they do today. Section 87's reason table needs the same row, so its Record as closed isn't offered for an email IT kept on purpose; whichever is built second adds it.
- **Close one account and Change MC requests:** Close the email gets the same line, button and checks, for the request's one email. It is refused while an open load board seat uses it, as today.
- **That MC's Dispatch group:** the confirmation offers "Also remove from Lakeside Carriers' Dispatch group" when they are a member and that connection's group test passed. It doesn't touch the checklist's Dispatch group step. If it fails, the email stays closed and the row says so. Until then, Compared with Google has Remove.

### What stays by hand
RingCentral at other companies (the RingCentral step), Delete, forwarding, Restore, a kept email's new password, and every MC that isn't connected.

### Kept, and never kept
- **Kept:** in the removal's activity, the account's id, the company, what was done, by Google or by hand, the parts that worked, who and when, Google's request number, and (slice 2) the Dispatch group's change.
- **Never:** a person's address in the activity, a password, or anything new read from Google. Claude is sent nothing new.

### Messages and alerts
None of its own. A removal opened late, for a support on notice whose first account is added or opened again, sends IT's usual removal alert.

### Migration and rollback
None. Activity entries have no fixed list of kinds.

### During the deploy
API first, no quiet time.
- **Older web:** no rows. Archiving the main email works in Google, but the step can't be marked Completed while another email is open; it says to update it as usual. New entries show as "Task updated · Google Workspace".
- **Older API:** sends no rows, so the new web shows today's page. For those minutes it can complete a step with an email open; that email stays open on their page.

### Live demo
A removal with three other emails: one with the button, one by hand, one kept for someone staying. One removal with no main email.

### Not included
- One button for all emails at once, or a different choice per email.
- Leave checklists, and closing RingCentral by button.
- Nothing to close for the main email. If it is an alias, IT corrects the recorded address first.

### Slices
1. **The removal** (3 days): rows, buttons, records, Completed held back, Undo leaving, the demo. Also asks Archive, Suspend or Delete when marking someone as left whose only email is at another company. Today nobody is asked and it is Suspend; removals already open say "Nobody was asked, so it's Suspend." The removal's first activity entry notes that the choice was asked, so a real Suspend reads as the manager's. Clearing a wrong main email keeps the choice while another company's email is on the removal, and resets only the forwarding.
2. **Around it** (2 to 3 days): Closed on the page and in the register, Undo and Rehire, close and Change MC requests, that MC's Dispatch group.

### Defaults to confirm
1. One choice (Archive or Suspend) covers all of the leaver's emails. **(default, confirm)**
2. Completed waits until every email is recorded, those closed by hand too. **(default, confirm)**
3. An email kept for someone here also waits for "password changed". **(default, confirm)**
4. Restore at another company stays by hand. **(default, confirm)**
