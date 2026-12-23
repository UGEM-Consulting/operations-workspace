# Section 93: System health, emails and waiting messages

**Status:** drawn Dec 23, 2026, for approval. Nothing is built.

**Why:** the review of System health (docs/reviews/system-health-2026-12-22.md) found two ways the page says "Everything is working" while people get nothing: sign-in and verification emails that fail (finding 4), and alerts that wait or were skipped (finding 5). The user asked for this design on Dec 23. Findings 8 (old failures), 10 (wrong advice) and 12 (Try again) touch the same words, so they are in it.

### Who can see and do what
As section 90: administrators only, the emergency administrator included, on System health and in Needs you. Everyone else gets nothing new (403, as today). Nothing new can be pressed.

### Sending email: a new line in Background jobs
A new job checks every 10 minutes that the email server accepts the workspace's sign-in. It opens a connection and signs in; it sends no email. Every real email counts too, whichever part of the workspace sends it: staff sign-in codes, applicants' and drivers' codes, applicant updates and Safety reminders.

| What happened | The line says |
|---|---|
| The check passes, or an email is accepted | **Working** |
| Sign-in refused, or no connection after the usual 3 tries (check or email) | **Failing**, with the reason, until a check passes or an email is accepted |
| The server signs in but refuses the message or the sending address | **Failing**, until an email is accepted, or 24 hours after the last refusal. A passing check doesn't clear it |
| The server refuses one person's address | nothing: a mistyped address isn't email failing. A refused applicant update still shows under Messages not delivered |
| A code not sent because of a sending limit of ours | nothing, as today |
| The check hasn't finished for 30 minutes | **Late** |
| Email isn't set up | **Not set up**, or **No longer set up** if it worked in the last 30 days |

- It follows section 90's rules in everything else, so the banner, Needs you (after 30 minutes without working) and the lists need nothing of their own.
- **Set up** says when email is on but staff sign-in codes have no sender: "Set up, but not for staff sign-in codes".

### Messages that wait
- A message still waiting **over an hour** after it was made (or put back) shows under Messages not delivered as **Waiting**, amber. The usual 5 tries take about 50 minutes, so nothing normal shows.
- It isn't lost: it goes by itself once its job works, and says so instead of Try again.
- Order: stuck sending, waiting (oldest first), then not delivered (newest first). The limits of section 90 stay: 10 shown, 100 read, "Only the first 100 of 130 are listed here".
- It counts in the banner, in Needs you's row for its kind of message ("Staff alerts: 12 waiting over an hour") and in the home page's number.

### Alerts that reached nobody
- One alert can have several copies: a person, another person, a group, an email. It **reached nobody** when every copy was skipped because Telegram or email was off, or because the person hasn't connected Telegram. One copy sent, waiting or failed is enough to leave it out: it arrived, or it already shows above.
- Copies skipped for a good reason (no longer needed, not for them any more, taken back) never count. An alert with only those isn't listed.
- They show in their own card, **Alerts that reached nobody**, for the last 7 days: one line for each kind, who it is for and why, with how many and the latest time. 5 lines, then "Show 3 more". With none, the card isn't there.
- They aren't sent later: the card says so, and what to look at instead.
- They turn a green banner **blue**, never amber, and don't show in Needs you: when Telegram is lost, its jobs are already there, and a person without Telegram isn't urgent.

### The banner
- **Not delivered counts the last 7 days**, as the home page does. The list keeps 30 days.
- **An alert to an account that is turned off doesn't count** in the banner or on the home page, because there is nothing to do. It stays in the list.
- **No job needs a look, but messages wait or failed (amber):** "12 waiting over an hour · 2 not delivered in the last 7 days". A part that is 0 is left out.
- **Only alerts that reached nobody (blue):** "7 alerts reached nobody in the last 7 days", with a link to the card.
- Green, and the rest, as section 90 has it.

### Try again
- The button stays Try again. The dialog says why the message failed and what to fix first.
- When it is pressed the page says **"Put back to send"**, not "Sent again".
- An applicant update is checked again when it goes: if the application has moved on, it is dropped as no longer needed.

### What these problems mean
- Advice for a message and for a job is separate: a message that failed is never "tried again on the next run".
- New: Waiting, and the email server refusing the message. "Email sign-in refused" says who is stuck: staff with email codes can sign in with a recovery code.
- Every reason a message or a job can record has words, and a test fails for one that hasn't. A code nobody knows says "Something went wrong" with the code after it.

### Refused, and why
Nothing new.

### Kept, and never kept
- **Kept:** one job_runs row for Sending email, as every job has. No list of emails, and no count.
- **Never:** addresses, names, codes, message text or the server's answer. The reason is a safe code.
- The check sends the email server nothing but the workspace's own sign-in.

### Messages and alerts
None. Needs you only.

### Migration and rollback
None. job_runs takes a new name, and everything else is read from the outboxes.

### During the deploy
API first, no quiet time. **Older API, newer web:** no waiting or reached-nobody counts are sent, so those parts are left out; its 30-day count shows with its own words. **Newer API, older web:** the new line shows its recorded name until the web follows, and a waiting message shows as not delivered. The web follows within minutes.

### Live demo
Sending email working, two waiting alerts, and two lines under Alerts that reached nobody.

### Not included
- A Telegram message to administrators when email stops. It is possible, unlike for Telegram's own outage; first see how the row works.
- Who didn't get a code. An applicant's failed code is on their invitation, as today.
- A button that sends a test email.
- Links from a message to its person or application (finding 11).
- Bot replies and the four loops with no line (the review's Later list).

### Slices
1. **Sending email** (1 to 2 days): the check, recording every email, the line, its words, Set up. Tests: each row of the table above; one bad address changes nothing.
2. **Waiting and reached nobody** (2 days): the lists, the banner, Needs you, 7 days, the demo. Tests: each outbox; an alert with one good copy is left out.
3. **Words and Try again** (1 day): separate advice, every code in words, the dialog, the check at sending.

### Defaults (confirm)
1. Email is checked every 10 minutes, and reaches Needs you after 30 minutes without working.
2. A message counts as waiting after an hour.
3. Alerts that reached nobody turn the banner blue, not amber, and stay out of Needs you.
4. The banner counts 7 days; the list keeps 30.
5. No Telegram message about email for now.
