# Rules sheet: safe overlapping deploys (workflow review, item 6)

**Status:** waiting for the user's approval; nothing is built.

**Why:** Render keeps the old API running while the new one starts, and both sweep the same outboxes. An old API that claims a row of a kind it doesn't know sends a blank or wrong message ("undefined", a link to the wrong page). So far at least 6 features record it (8 "residual risk" notes in the area docs), and every release with a new alert kind has to wait for a quiet time.

### Who can see and do what
Nobody changes anything here: it is how the API's senders pick work. Nothing changes on any page.

### States
Unchanged (PENDING → SENDING → SENT, SKIPPED or FAILED). The one change is in what each sender claims: **a sender claims only rows whose kind it knows.** It leaves the others PENDING, untouched, for an instance that knows them.

### Refused, and why
- An old instance doesn't claim an unknown kind. It doesn't fail it, skip it or count an attempt.
- A row whose kind no running instance knows (only possible after a rollback of the code) stays PENDING. System health lists PENDING rows older than an hour as stuck **(default, confirm)**, so an administrator sees them.

### Kept, and never kept
No new data. The outbox rows stay as they are: no text and no addresses.

### Messages and alerts
- No new messages.
- Every outbox that sends by kind gets the rule: notification_deliveries, telegram_group_deliveries, safety_reminder_deliveries and applicant_update_deliveries (its kinds are fixed, so this is for completeness).
- Team announcements have no kinds, so they are left as they are.
- Each sender's claim query adds `AND kind = ANY($known)`, with `$known` taken from the same table that words the messages, so a kind can't be known without its words.

### Migration and rollback
None. It is a code change only.

### During the deploy
- **The first release with this rule still has the old risk:** the instance it replaces doesn't have the rule yet. Deploy that release at a quiet time, as now.
- From the release after that, a new alert kind is safe at any time: the old instance leaves it alone, and the new one sends it within the usual sweep (two minutes; a minute for group messages).
- After that release, the "Residual risk … deploy at a quiet time" lines for alert kinds no longer apply. They are removed from the area docs.
- What still needs a quiet time: Telegram reading (an older poll moves the shared offset past updates it drops, sections 50 and 69). That is a separate change, and not part of this one.

### Live demo
Nothing to show.

### Not included
- Telegram polling overlap.
- Webhook delivery.
- Changing Render's deploy settings.
- Blue-green deploys.

### Slices
One slice of about half a day: the claim filter in the four senders, a test that an instance with a shorter kind list leaves an unknown row PENDING, and the System health line for stuck PENDING rows.
