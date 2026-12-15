# Rules sheet: section 71 part B, Delete in Google with a Drive transfer, and the follow-ups

**Status:** approved by the user Dec 14, 2026. Slice 1 built Dec 14 and on dev; slice 2 built Dec 14 (branch claude/google-delete-2); slice 3 built Dec 14 (branch claude/google-delete-3); the Data Transfer privilege under a unit-limited role is checked in the combined staging test (a refusal deletes nothing). Screens: GoogleDeleteConfirmScreen, GoogleRemovalActionsScreen (forwarding follow-up), GoogleRestoreFilesMovedScreen (drawn Dec 10), and GoogleDeleteRunningScreen, GoogleDeleteNowScreen, GoogleTransferFailedScreen, GoogleFollowUpsNeedsYouScreen (new, Dec 14).

**Dec 15, 2026, staging test:** Delete (files deleted) worked against the real ugemconsulting.com. Google refused to give the Data Transfer privilege to a role limited to units, and the user decided against a role for the whole organization: moving the files first is off (GOOGLE_DRIVE_TRANSFER, off by default) and the dialog says to move them in the Admin console first if someone needs them. Slice 3's code stays behind that setting.

**Why:** today a removal whose manager chose Delete waits ("Delete: by hand"), and IT moves the Drive files and deletes the account in the Admin console. Forwarding rules set by hand are never removed unless someone remembers. The user chose part B after part A went to production (Dec 14, 2026). Plan: docs/google-workspace-plan.md, decision 8 (move Drive files before Delete: yes) and decision 7 (Delete never from a phone).

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, administrator | the Delete button, the follow-ups on the removal and in Needs you | Delete (with or without moving files), Delete now, Try the transfer again, Mark a follow-up done |
| GM | the follow-ups on the removal page | nothing (read only, as for part A) |
| Emergency administrator | nothing new | nothing (as for part A) |
| Managers, team leads, everyone else | nothing new; the manager's removal page says "Their account is being deleted" | nothing |

The routes answer 403 to every other role. Delete and Delete now are offered on a computer only; a phone shows the follow-up and "Open on a computer to delete".

### States
- **The removal's Google step** (no new step states): Delete with files moved → the account is suspended now and the step is **Completed** as "Suspended, deletion follows" (emailDone SUSPENDED). Delete with files deleted → the step is **Completed** as Deleted. The removal finishes on its day as today; nothing here holds it open.
- **A follow-up** (new): **Waiting** (Delete now while the transfer runs; it isn't offered yet) → **Due** (the transfer finished, or the forwarding date came) → **Done** (who, when; for Delete now, Google confirmed the deletion). **Cancelled** is final: Delete now is cancelled when the person comes back. A transfer that failed makes Delete now **Due** with "The transfer failed: nothing was deleted".
- **The transfer** (Google's): checked every 15 minutes from 7 AM to 7 PM Eastern, and with Check Google now on the follow-up. Google can't stop or reverse a transfer.
- **Remove the forwarding rule** (by hand): created when a removal with forwarding finishes; due 30 days after the last day; due at once if the person comes back; moves to the new manager in a manager hand-over (its words say to change the rule to them).

### Refused, and why
- Manager chose Archive or Suspend → no Delete button; the API answers 409 "The manager chose archive for this email".
- Forwarding asked for → never Delete (already refused today: "A deleted account can't forward new email").
- Email handed over or shared with someone here → no Delete (as part A).
- Not due yet → waiting SCHEDULED (as part A).
- The typed email doesn't match → the button stays off; the API also checks it (400).
- Moving files to a manager without a Google account in the main domain (another MC's email, or none) → "Move them to …" isn't offered; Delete with the files, or do it by hand.
- Delete now when the transfer isn't finished → 409 "Google is still moving the files"; when the person came back → 409 "They're back: nothing to delete"; when the account is no longer in /Leavers or is active → 409 with what Google shows, nothing deleted.
- A follow-up someone else already ticked → 409, the page reloads.
- Actions off, checks off or not connected → no buttons, the step says what to do in the Admin console (as part A).
- Google refuses (no Data Transfer permission, user outside the units) → 409 with Google's reason word; nothing deleted. A call that may have landed is read back from Google, as part A.

### Kept, and never kept
- **Kept:** each follow-up (kind, removal, member, due day, state, Google's transfer ID and status, who and when for done or cancelled). Retention deletes follow-ups with the member's records (KNOWN_REFERENCES). Every Google call is a GOOGLE_ACTION in the removal's activity: MOVE_FILES (suspended and the transfer started), TRANSFER (Google reported it DONE or FAILED) or DELETE (with files MOVED or DELETED), with result, safe code, reason word and Google's request ID.
- **Never kept:** file names, file counts, mail, anything from inside the Drive; Google's messages; passwords.
- **Sent to Google:** the user's ID and the manager's ID for the transfer; nothing about applicants or drivers.

### Messages and alerts
No Telegram or email. Follow-ups show in IT's **Needs you** (section 67) on their due day, to IT specialists and administrators: "Delete now: <name>'s files were moved to <manager>", "The transfer for <name> failed: nothing was deleted", "Remove the forwarding rule for <email>", "They're back: remove the forwarding rule". The sidebar's IT count includes Due follow-ups.

### Migration and rollback
One additive migration per slice. Slice 1: a new table `removal_follow_ups` (removal, kind, email, forwardTo, dueOn, returnedAt, handedOverAt, done, cancelled, version), deleted with its removal; slice 3 adds DELETE_NOW and the transfer's ID and status. No changes to existing columns. Its rollback refuses once any follow-up exists. Google side, by the user, before slice 3: add the **Data Transfer** privilege to the service account (decided after the test below) and nothing else.

### During the deploy
The API goes first. An older web doesn't ask for follow-ups and keeps showing "Delete: by hand". An older API answers 404 to the follow-up routes, and the new web hides the follow-ups card. The 15-minute transfer check runs only in the new API (it knows the table); an older instance never touches it. No quiet time needed.

Slice 1, found in the review: removals finished before the deploy, or by an older API while both run, get their forwarding follow-up from a catch-up the new API runs two minutes after start and every hour (idempotent; only while the 30 days last). While both run, an older API doesn't make a follow-up due on a return or move it in a hand-over; an older web asked to deactivate a manager who has only forwarding follow-ups shows an open-records count with no row (the hand-over still works); an older API's retention job refuses to run until it is gone (it doesn't know the new reference). All end with the deploy.

Slice 3 (review, Dec 15): while both run, an older API shows a running Delete now as due in Needs you worded "Remove the forwarding rule", and an older web can tick a finished or failed one as if it were; the new API refuses ticking one while Google is moving the files. A transfer whose start got no answer stays running without an ID ("Check by hand"): IT checks the Admin console and marks it done; Delete without the files isn't offered until then.

Slice 2: an older web with the newer API gets offers.delete, which it doesn't know, and shows nothing on a Delete step (it used to say "Delete stays by hand") until the web deploys; a newer web with an older API still shows that line.

### Live demo
A removal with Delete chosen (the confirm dialog), one with the transfer running, one Due with Delete now, one with a failed transfer, a forwarding follow-up due in Needs you, and a rehire with "They're back: remove the forwarding rule". Fictional names and example.test emails only.

### Not included
Forwarding by a button; Dispatch group changes; restoring a deleted account (by hand from Recently deleted, as today); moving files back after someone returns (by hand, the page says so); transferring Calendar or other apps' data (Drive only); auto-reply; other MCs' domains; deleting from a phone.

### Before slice 3: a test on staging
With the staging service account and a fictional account in /Leavers: does the Data Transfer privilege work for a custom role limited to the three units, and does it work when the manager (the receiver) is outside them? If Google allows Data Transfer only for the whole organization, the transfer role is a third role and the user decides whether to give it. Until the test passes, slice 3 isn't built.

### Slices
1. **Follow-ups and the forwarding follow-up** (no new Google permission): the table, the follow-ups card on the removal, Needs you rows, Mark as done, due at once on rehire or Undo leaving, moving with a manager hand-over.
2. **Delete without moving files:** the Delete dialog with "Nobody needs them, delete them too" only, typed email, computer only; the step completed as Deleted.
3. **Delete with moving files:** the Data Transfer test above, then "Move them to <manager> first", suspend now, the 15-minute check, Delete now, the failed transfer, and the warning on Restore.
