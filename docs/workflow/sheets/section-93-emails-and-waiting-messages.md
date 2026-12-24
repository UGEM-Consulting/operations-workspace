# Section 93: System health, emails and waiting messages

**Status:** drawn, reviewed (docs/reviews/section-93-emails-and-waiting-messages-design.md) and approved Dec 23, 2026, with the defaults below.

**Why:** the review of System health (docs/reviews/system-health-2026-12-22.md) found two ways the page says "Everything is working" while people get nothing: sign-in and verification emails that fail (finding 4), and alerts that wait or were skipped (finding 5). The user asked for this design on Dec 23. Findings 8 (old failures), 10 (wrong advice) and 12 (Try again) touch the same words, so they are in it.

### Who can see and do what
As section 90: administrators only, the emergency administrator included, on System health and in Needs you. Everyone else gets nothing new (403, as today). Nothing new can be pressed.

### Sending email: a new line in Background jobs
A new job checks every 10 minutes that the email server accepts the workspace's sign-in. It opens a connection and signs in; it sends no email. Every real email counts too, whichever part of the workspace sends it: staff sign-in codes, applicants' and drivers' codes, applicant updates and Safety reminders.

| What happened | The line says |
|---|---|
| The check passes, or an email is accepted | **Working** |
| Sign-in refused, or no connection after the usual 3 tries (check or email) | **Failing**, with the reason, until a check passes or an email is accepted |
| The server signs in but refuses the message or the sending address | **Failing**, "The email server refused the message", until an email is accepted, or 24 hours after the last refusal. A passing check doesn't clear it |
| The server refuses one person's address | nothing: a mistyped address isn't email failing. A refused applicant update still shows under Messages not delivered |
| Staff sign-in codes have no sender, and an active person uses email codes | **Failing**, "Staff sign-in codes have no sender", with no "Last worked", for as long as it is so. With nobody using them, only Set up says so |
| A code not sent because of a sending limit of ours | nothing, as today |
| No check has finished for 30 minutes | **Late** |
| Email isn't set up | **Not set up**, or **No longer set up** if it worked in the last 30 days |

- **Which refusal it was** comes from the email command that failed, not only from the mailer's code: the recipient's address (RCPT TO, or an address the mailer itself rejects) is that person's; the sender (MAIL FROM), the content (DATA) and EMESSAGE are the server refusing us, a new safe code. The codes that are never tried again are one shared list, used by email itself and by the three outboxes.
- **One row in job_runs.** While the stored code is the server's refusal and is under 24 hours old, a passing check records only that it finished, decided inside the one upsert. A later sign-in failure replaces the refusal; the next refused email shows it again.
- **After a refused sign-in it checks once an hour**, not every 10 minutes, so a wrong password isn't tried 144 times a day: each run skips the check while this server's own last result is a refused sign-in under an hour old (its own, so in a deploy the old server's password doesn't hold back the new one's checks). The line says "Checked every hour while the sign-in is refused" then. An accepted email goes back to every 10 minutes. A restart checks at once, and the advice asks for one. We don't know whether Google would slow the account for this.
- **Staff codes with no sender** is worked out from the setting and from whether an active person uses email codes, not from a run, because other emails keep succeeding. It reaches Needs you at once: only a restart changes it.
- Everything else follows section 90's rules: the banner, Needs you (after 30 minutes without working) and the lists.

### Messages that wait
- A message counts as **Waiting** when nothing has happened to it for **over an hour**: since its last try, or since it was put back or made. So a message still being tried again (up to 80 minutes for Safety reminders) doesn't show.
- **One line for each kind, who it is for and channel**, not one for each message: "12 waiting", amber, with when the oldest was made. Nobody can act on a single one, and 130 of them would hide a failed message that can still be tried again.
- Order: stuck sending, waiting (oldest first), then not delivered (newest first). The limits of section 90 stay for stuck and failed messages: 10 lines shown, 100 read. Waiting lines are read apart and don't use up the 100.
- Instead of Try again the line says **Goes by itself**, or **Telegram isn't set up** (or Email) when that is why. Alerts to a group and announcements wait, they aren't skipped, while the bot is missing.
- It counts in the banner, in Needs you's row for its kind of message ("Staff alerts: 4 waiting over an hour") and in the home page's number, except:
  - while the job that sends it is already in the jobs row, it has no Needs you row of its own: one cause, one row;
  - once that job is only Not set up (after 30 days), it stays in the list and changes nothing else.

### Alerts that reached nobody
- **One alert** is the same kind, about the same record, made in the same moment (the same createdAt, compared in SQL), across the staff and group outboxes. An applicant's update is one for each review; a Safety reminder is its own row, the weekly summary with its group copy.
- It **reached nobody** when every copy was skipped for one of the reasons below. One copy sent, waiting or failed is enough to leave it out, and so is a notice in someone's bell.

| Why a copy was skipped | |
|---|---|
| Telegram or email wasn't set up (DISABLED), not connected to Telegram (NOT_CONNECTED), no email address (NO_ADDRESS), group unlinked (UNLINKED) | counts |
| No longer needed or true, not for them any more, taken back, renewed, changed, still waiting for something, closed | doesn't count. An alert with only these isn't listed |

- They show in their own card for the last 7 days: one line for each kind, who it is for and why, with how many, the latest time and a link to the page to look at (IT tasks, Applications, Claims, Drivers). 5 lines, then "Show 3 more". With none, the card isn't there.
- They aren't sent later, and the card says so. An applicant whose update was skipped wasn't told, so the advice is to contact them.
- **The blue banner is only for alerts skipped because Telegram or email wasn't set up.** Not connected, no address and unlinked stay in the card: one person who never connects Telegram would keep the page blue for good.
- Never amber by themselves, and never in Needs you: when Telegram is lost, its jobs are already there.

### The banner
- **Not delivered counts the last 7 days**, as the home page does. The list keeps 30 days.
- **An alert to an account that is turned off doesn't count**, because there is nothing to do. It stays in the list with a gray badge, and the text says "No undelivered messages in the last 7 days, except to accounts that are turned off."
- The first that fits:

| | Title | Text |
|---|---|---|
| Amber | A job needs a look: section 90's words | "6 alerts reached nobody while Telegram wasn't set up. 3 not delivered in the last 7 days, 1 stuck sending, 4 waiting over an hour." |
| Amber | "3 not delivered in the last 7 days · 1 stuck sending · 2 waiting over an hour" | as today |
| Blue | "Telegram isn't set up" | the alerts that reached nobody, then the jobs sentence |
| Blue | "5 alerts reached nobody while Telegram wasn't set up" | "They were skipped in the last 7 days and aren't sent later." and the jobs sentence |
| Green | "Everything is working" | as section 90 |

- A part that is 0 is left out. The order is always not delivered, stuck, waiting, here and in Needs you.
- With alerts that reached nobody, the banner has **See these alerts**, beside See background jobs if both fit. As that button does, it puts the focus on the card's title, clear of the top bar.
- **One count for each outbox** (not delivered in 7 days, stuck, waiting) is worked out in one place in the API's health module, for this page and for the home page, so they can't disagree.

### Try again
- The button stays Try again. The dialog's first words say if it would fail again or how to find out, so a screen reader hears them; the steps are in the box. Three versions:
  - **Email or Telegram is still failing** (sign-in refused, no connection, not set up): "Email is still failing, so it would fail again." and what to fix first.
  - **The email server refused the message:** "If you've fixed it, try again: an email that goes clears Failing."
  - **It works again:** only why it failed. This is also the one while only the staff codes have no sender: other email still goes.
- When it is pressed the page says **"Put back to send"**: "It goes within a few minutes. If it fails again, it shows here." Not "Sent again".
- The line then goes away, so the focus goes to the title of Messages not delivered; after Cancel, to the button.
- An applicant update is checked again when it goes: if the application has moved on, it is dropped as no longer needed.
- On a phone each line keeps the table's labels ("Try again: not offered"), as the page does today.

### What these problems mean
- Advice for a message and for a job is separate: a message that failed is never "tried again on the next run".
- One phrase for one problem, everywhere: "The email server refused the message" replaces "Email refused".
- **Gave up after 5 tries:** "It was tried 5 times, over about an hour, and failed each time." What to do: "Look at Background jobs for a problem with Telegram or email. Once that is fixed, use Try again if it's offered."
- **Not connected** says Account security, the page's real name, here and in today's advice; and that only some alerts can go to a group.
- Every reason a message or a job can record has words, skipped ones included, and a test fails for one that hasn't. A code nobody knows says "Something went wrong" with the code after it.

- **Email sign-in refused** (changed in slice 1's review): the advice first says that it is already fixed if Sending email doesn't say the same, because an old message can still show it.

### Refused, and why
Nothing new.

### Kept, and never kept
- **Kept:** one job_runs row for Sending email, as every job has. No list of emails, and no count.
- **Never:** addresses, names, codes, message text or the server's answer. The reason is a safe code.
- The check sends the email server nothing but the workspace's own sign-in.
- **Nothing new goes to Claude.** The morning plan leaves out a row that only has waiting messages, as it does the jobs row; a mixed row sends what it sends today.

### Messages and alerts
None. Needs you only.

### Migration and rollback
None. job_runs takes a new name, and everything else is read from the outboxes.

### During the deploy
API first, no quiet time. The counts the API sends today keep their meaning; the new ones are new, optional fields. **Older API, newer web:** the new parts are left out, and its 30-day count shows with its own words. **Newer API, older web:** the new line shows its recorded name until the web follows, and waiting messages don't show. The web follows within minutes.

### Live demo
Sending email working, one waiting line, and two lines under Alerts that reached nobody.

### Not included
- A Telegram message to administrators when email stops. It is possible, unlike for Telegram's own outage; first see how the row works.
- Who didn't get a code. An applicant's failed code is on their invitation, as today.
- A button that sends a test email.
- Links from a message to its person or application (finding 11).
- Alerts with nobody to tell: they write no row, so they can't be counted (a claim date with no claims manager or GM, an onboarding update with no linked group).
- Two help alerts under Alerts that reached nobody (a possible request, a password in a group): they join one that is already waiting, so they would be listed although someone was told.
- Bot replies and the four loops with no line (the review's Later list).

### Slices
1. **Sending email** (2 days): the check, recording every email, telling the refusals apart, the line, its words, Set up. Tests: each row of the table; each email command; a refusal, then a passing check; the 24 hours; a refused sign-in, then an accepted email; checks pass but the staff sender is missing, and it reaches Needs you; one bad address changes nothing.
2. **Waiting, 7 days and Needs you** (1 to 2 days): the shared count, waiting lines, the banner, turned-off accounts. Tests: each outbox; a Safety reminder on its fourth try; 130 waiting don't hide a failed one; the banner over every mix.
3. **Words and Try again** (1 day): separate advice, every code in words, the dialog, the focus, the check at sending.
4. **Alerts that reached nobody** (2 days): the card, the blue banner, the demo. Tests: two alerts about one record, one lost and one sent; a bell notice; each skip reason. Last, so it can still be left out.

**As built, slice 2** (Dec 23, 2026): because there is one count for each outbox, the home page's number and Needs you's rows leave out messages to accounts that are turned off too, not only the banner. Such a message can be tried again once the account is on again, within its week.

**As built, slice 3** (Dec 23, 2026): the dialog's advice for Telegram comes from Reading Telegram, and only for failures that stop sending too: a second bot reader or messages that couldn't be saved don't. With no connection, or another failure that passes by itself, the box is titled "Wait first". A problem a job and a message share is one entry that says what to do about each. A Safety reminder for someone whose role is no longer in Safety is skipped as no longer for them, instead of failing as turned off. The names of skipped reasons are in words too, though the page never lists a skipped message. Changed after the review, from the approved words: the dialog no longer says that every message is checked to be still needed, because some alerts have no such check ("It is put back to send, with up to 5 tries, to the person’s current email or Telegram. If the workspace sees it is no longer needed, it is dropped. You can do this once."); the refused version starts "The email server refused the last email. If you’ve fixed that, try again: an email that goes clears Failing."; and while the channel isn't set up there is no Try again button, because the API refuses it ("Email isn’t set up, so it can’t go. Nothing is sent until it is.").

**As built, slice 4** (Dec 23, 2026): when a copy each went to several sorts of people, or was skipped for several reasons, the one line names them all. The banner has See these alerts only when it names alerts that reached nobody; the ones it doesn't name (not connected, no address, unlinked) are in the card just below. An alert lost while email wasn't set up says email. With Telegram not set up and no alert lost yet, the banner still says that Telegram alerts are being skipped. The advice for an applicant or a driver is only to contact them. Changed after the review: an alert with a copy dropped because the matter was already done isn't listed; a finished setup or removal counts as reached, because the manager has a notice in the bell; each Look at link opens the list that has the record (approved or refused applications, scheduled removals, every dispatcher, company documents for a COI); and the advice for a missing setting says "Open the page beside each alert and check what is new or due from the last 7 days. The list shows only the latest time.", because one line can cover several days.

### Defaults (confirmed Dec 23, 2026)
1. Email is checked every 10 minutes, and reaches Needs you after 30 minutes without working. After a refused sign-in it is checked every hour.
2. A message counts as waiting an hour after its last try, and waiting ones show as one line for each kind.
3. Alerts that reached nobody get their own card. Only a missing Telegram or email setting turns the banner blue, and they stay out of Needs you.
4. An alert that reached only someone's bell counts as reached.
5. The banner counts 7 days; the list keeps 30.
6. No Telegram message about email for now.
