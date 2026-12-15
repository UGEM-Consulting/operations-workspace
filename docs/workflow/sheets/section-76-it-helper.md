## Section 76: IT helper — help solving tickets and tasks (with section 68)

**Why:** asked for by the user on Dec 15, 2026: a helper for IT's own work that suggests what might be wrong, the steps to try, where to look, the patterns across requests, and reads screenshots. The staff assistant for everyone else waits (the user's decision the same day). Section 68 (morning plan, note and vendor drafts, IT guides; approved Dec 9, never built) is built with it, because the checked IT guides are what the helper answers from.

Approving this sheet authorizes sending to Anthropic exactly what "What is sent" lists, and nothing else. Every default marked **(default, confirm)** can be accepted in one reply.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | Help me solve this on every help ticket and blocked checklist step; Patterns in IT tasks › Help | ask, ask a follow-up, tick a screenshot, save part of an answer as an internal note, mark Useful or Not useful |
| Administrator (everyday) | the same | the same, and Settings › Claude › IT helper (switches, limits, this month's use) |
| Emergency administrator | nothing of the helper | 403, as for other work it doesn't exist for |
| GM | nothing of the helper; IT tasks stay read only **(default, confirm)** | — |
| Everyone else (managers, Safety, claims, team leads, View only) | nothing | the routes answer 403; no button shows |

The helper never acts: it never sends a message to the asker, never changes a ticket, task or account, never presses a Google or Telegram action. A person reads, decides and does it.

### What is sent (per press)
- **The ticket:** each message's text after maskText (emails, numbers of 4+ digits, codes), with the sender as a role only (the person who asked, IT, someone else), the group as a kind only (department, team, private chat), the ticket's About, how long it has been open, whether it is urgent, and IT's internal notes, masked. A message the bot hid as a password is never sent, nor its text.
- **Account states, no addresses** **(default, confirm):** for the person who asked, only the words the workspace already shows IT: Google account Active / Suspended / Not found, 2-step on or off; RingCentral Assigned / None; load board seat Yes / No and which board. Never the address, number, extension or name.
- **Checked IT guides** for the ticket's About or the step's choice (section 68). Guides not checked are never sent.
- **Similar closed tickets:** up to 5 from the last 90 days with the same About, found by the workspace (not Claude), each as its first message (masked) and IT's closing words, no names. Shown to IT with their numbers, so IT can open them.
- **Screenshots, only when ticked:** a JPEG or PNG on the ticket, up to 5 MB, that IT ticks for this question, and only while Settings › Claude › Screenshots is on **(default: off, confirm)**. Masking can't hide what a picture shows, so the tick box says so and the picture is shown beside it.
- **A follow-up:** IT's typed words, masked, with the earlier question and answer of this panel. Up to 5 follow-ups per opening of the panel **(default, confirm)**.
- **Patterns:** open and recently closed tickets of the last 7 days (up to 60), each as Ticket 1, 2… with its About, group kind, time and first line (masked). No names, groups by name or account states.
- **Never sent:** names, usernames, group names, emails, phone numbers, extensions, passwords and codes, SSNs, drug and alcohol test results, medical details, ID photos, application answers, IP addresses, devices, anything from Dispatch, Safety, Insurance or Onboarding records. A PDF is never sent.

### States
Panel: Not asked → Thinking (up to 60 seconds, Stop gives the use back only if Claude hasn't answered) → Answered (likely causes with how sure, steps to try, where to look, similar tickets) or Couldn't answer (timeout, error, refused, cut off). Follow-ups add to the panel. Leaving the page clears it; nothing of the answer is kept unless IT presses Save as a note. Patterns: Not looked → Looking → Found (up to 5 threads, each with its tickets) or Nothing in common.

### Refused, and why
- Helper off → no button; the route answers 409 "The IT helper is off" (an older page).
- Claude not connected (no key) → "Claude isn't connected"; administrators see Open Settings.
- The month's IT helper limit reached → no call; "This month's 300 IT helper uses are used. An administrator can raise the limit in Settings › Claude."
- Your daily limit (40 a day) reached → "You've used today's 40. It resets at midnight US Eastern." **(default, confirm)**
- More than 20 presses in 15 minutes by one person → 429, "Wait a few minutes."
- Ticket closed or task finished → no button; the route answers 409 "This ticket is closed."
- Ticket changed while Claude was answering (a new message or note) → the answer shows with "The ticket changed since you asked. Ask again to include it."
- A screenshot over 5 MB, not JPEG/PNG, deleted by Keeping records, or on a message hidden as a password → not offered, with the reason under its tick box.
- A follow-up beyond 5 → "Start again to ask more" (a new opening, which counts as a new use).
- A follow-up whose text looks like a password (the help bot's password check) → refused before sending: "This looks like a password. Remove it first."
- Claude's answer in the wrong shape or empty → Couldn't answer (ERROR), the use is counted as failed.
- Identity: any step that resets, unlocks or changes sign-in shows the fixed line "Check who it is first" above it, added by the workspace, not Claude (section 69's rule).

### Kept, and never kept
- **Kept:** one it_helper_uses row per press: who, when, the ticket or task, the kind (SOLVE, FOLLOW_UP, PATTERNS), screenshots sent (a count), the outcome (ANSWERED, TIMEOUT, ERROR, REFUSED, CUT_OFF, LIMIT, STOPPED), Useful yes/no, and the cost. Kept 13 months for Settings and Reports, then deleted. claude_usage gains itHelper and itHelperFailed per US Eastern month.
- **Saved by a person:** Save as a note puts the part IT picked on the ticket as an internal note marked "From the IT helper, checked by Morgan Ellis", kept as the ticket is.
- **Never kept:** the question, the masked text sent, Claude's answer (unless saved as a note), screenshots sent (they stay only where they already were). Logs say only the outcome code, never text, images or the key.
- **What Claude read:** shown in the panel while it is open, exactly as sent; not stored.
- **Anthropic:** under its commercial API terms, what is sent isn't used to train models and is deleted within 30 days (kept longer only if flagged for a safety review). Settings › Claude says so; the user checks this against the company's agreement with Anthropic before switching on.

### Messages and alerts
None. The helper sends nothing to Telegram, email or the bell, and never writes in a group or to the asker.

### Section 68, built here as approved
Morning plan (rows as Person 1, 2…), Draft the note and Draft a message to the vendor (masked and numbered, put back), IT guides (drafted from the step and choice, shown only once checked), failure words (no Claude) and the one Settings › Claude table. Each use has its own switch, off to start. The IT and admin limit (section 68) covers the morning plan and drafts; the IT helper has its own limit, so troubleshooting can't use up the drafts.

### Settings › Claude › IT helper (administrators)
Switch (off to start), Screenshots switch (off to start), monthly limit (300 **default, confirm**), per person per day (40 **default, confirm**), this month's uses, failures and cost (about $0.05 a question, $0.01 more with a screenshot, $0.04 for patterns; from measured use once built), Useful / Not useful counts, and how Anthropic handles what is sent.

### Migration and rollback
ItHelper1793700000000 (next free number above dev's newest when built): claude_settings gains itHelperOn, itHelperImages, itHelperLimit, itHelperDaily, itHelperVersion; claude_usage gains itHelper, itHelperFailed; new table it_helper_uses (user and ticket/task columns ON DELETE SET NULL); section 68's it_guides table and its switches. Additive. Rollback refuses once a use was recorded, a guide written or a setting changed.

### During the deploy
API first. An older API sends no itHelper on the ticket and the web hides the button; an older web never calls the new routes. No quiet time needed.

### Live demo
demo/it.ts answers the helper routes for H-0014 (locked out) and the blocked RingCentral step with fixed fictional answers, a Patterns answer for the Help view, and Settings › Claude › IT helper with fictional counts. The demo never calls Claude.

### Not included
The staff assistant for other roles (later, the user's decision Dec 15). Drafting the reply to the asker (Save as a note and section 68's drafts only). Web search of vendor status pages. Reading PDFs. Any automatic run (the helper only answers a press). Questions about records outside IT. Using the helper on closed tickets.

### Slices
1. **Settings › Claude table and IT guides** (section 68 part 3), with the IT helper switches and limits, all off (2 days).
2. **Help me solve this on a ticket:** text only, follow-ups, What Claude read, Save as a note, Useful (3 days).
3. **Screenshots**, behind their own switch (1–2 days).
4. **On a blocked checklist step, and Patterns** in IT tasks › Help (2 days).
5. **Morning plan and the note and vendor drafts** (section 68 parts 1 and 2), and failure words (2 days).

AGENTS.md's AI line gains each use with exactly what it sends, in the slice that builds it.
