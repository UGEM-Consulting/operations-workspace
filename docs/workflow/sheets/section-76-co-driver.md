## Section 76: Co-driver — a floating assistant, for IT first (with section 68) — approved Dec 15, 2026 with every suggested default

**Why:** the user asked for this on Dec 15, 2026: a helper for IT's own work. It suggests what might be wrong, the steps to try and where to look, finds patterns across requests and reads screenshots. The same day the user said it should be "something like a floating bot". The staff assistant for everyone else waits (the user's decision the same day). Section 68 (morning plan, note and vendor drafts, IT guides; approved Dec 9, never built) is built with it, because the checked IT guides are what the helper answers from.

**Name and icon:** Co-driver, chosen by the user on Dec 15. In trucking the co-driver rides along and helps but never takes the wheel, which is the rule here: it suggests, a person acts. The icon is a steering wheel with a small spark (co-driver in the Design System icons; the web gets the same SVG as a small icon component). The name is general on purpose: other roles can get Co-driver later, each only with its own approval of what it reads.

**Approved by the user on Dec 15, 2026, with every suggested default** (marked "accepted Dec 15" below). The approval authorizes sending to Anthropic exactly what "What is sent" lists, and nothing else. It also authorizes building section 68 as approved on Dec 9. AGENTS.md's AI line gains each use in the slice that builds it.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist | the Co-driver button on every page they open | open the chat, ask, tick or paste a screenshot, remove the page from what it reads, save an answer as an internal note on the ticket or step, mark Useful or Not useful, start a new conversation |
| Administrator (everyday) | the same | the same, and Settings › Claude › Co-driver (switches, limits, this month's use) |
| Emergency administrator | no button | 403, as for other work it doesn't exist for |
| GM | no button; IT tasks stay read only **(default, accepted Dec 15)** | — |
| Everyone else (managers, Safety, claims, team leads, View only), applicants, drivers | no button | the routes answer 403 |

Co-driver never acts. It never sends a message to the asker, never changes a ticket, task or account, and never presses a Google or Telegram action. A person reads, decides and acts.

### The chat
- **The button:** it floats in the bottom-right corner. On a phone it is a round icon. Pages leave room for it at the bottom, so it never covers their own buttons. Opening it reads and costs nothing.
- **The panel:** about 440 px wide, docked bottom-right. On a phone it is full screen. It has New conversation, Minimise and Close. A minimised or closed chat keeps its conversation in the browser tab until New conversation, sign-out or the tab closes. A conversation is never stored on the server.
- **The page it reads:** on a ticket, a checklist step, or IT tasks › Help (for patterns), a chip says what it reads, for example "Reading H-0021". × removes it, and then only your words and the checked guides are read. On any other page there is no chip.
- **Another ticket:** a conversation stays with the page it began on. Opening another ticket offers "Ask about H-0022", which starts a new conversation.
- **Suggestions:** an empty conversation offers What might be wrong?, Steps to fix it, Similar tickets and Any patterns this week?. Each is a question like any typed one.
- **Size:** up to 10 questions per conversation **(default, accepted Dec 15)**.

### What is sent (per question)
- **Your question,** masked with maskText, and the earlier questions and answers of this conversation.
- **The ticket on the page:** each message's text after maskText (emails, numbers of 4 or more digits, codes) and IT's internal notes, masked. Each sender appears only as a role (the person who asked, IT, someone else) and the group only as a kind (department, team, private chat). Names the workspace knows are replaced. Also its About, how long it has been open and whether it is urgent. A message the bot hid as a password is never sent.
- **The step on the page:** the step, the manager's choice, the reason IT typed (masked) and other open IT tasks as kinds and steps only. The person being set up is never named.
- **Account states, no addresses** **(default, accepted Dec 15):** for the person who asked, only the words the workspace already shows IT: Google account Active / Suspended / Not found, 2-step on or off; RingCentral Assigned / None; load board seat Yes / No and which board. Never the address, number, extension or name.
- **Checked IT guides** that match the question, ticket or step (section 68). Unchecked guides are never sent.
- **Similar closed tickets:** up to 5 from the last 90 days with the same About, found by the workspace (not Claude). Each is sent as its first message (masked) and IT's closing words, with no names.
- **Patterns:** on IT tasks › Help, up to 60 requests of the last 7 days, sent as Ticket 1, 2… with each one's About, group kind, time and first line (masked). Claude answers with ticket numbers and the chat links the real tickets, so it can't invent one.
- **Screenshots, only while Settings › Claude › Screenshots is on** **(default off, accepted Dec 15):**
  - A ticket's screenshot is sent only when IT ticks it in the chip area, for the next question only.
  - IT can also paste one into the chat (Ctrl V or the picture button). It is sent for that question only and never stored.
  - JPEG or PNG up to 5 MB.
  - A screenshot sent next to a message hidden as a password is never offered.
  - Masking can't hide what a picture shows, and the chat says so.
- **Never sent:** names, usernames, group names, emails, phone numbers, extensions, passwords and codes, SSNs, drug and alcohol test results, medical details, ID photos, application answers, IP addresses, devices, anything from Dispatch, Safety, Insurance or Onboarding records. A PDF is never sent.

### States
- **Closed:** the button.
- **Open:** an empty conversation with the suggestions.
- **Thinking:** up to 60 seconds. Stop gives the use back only if Claude hasn't answered yet.
- **Answered,** with Save as a note (on a ticket or step), Useful, Not useful and What Claude read. A ticket answer has four parts: what might be wrong (with how sure), steps to try, where to look and similar tickets. The workspace adds "Check who it is first" above any unlock, reset or sign-in change (section 69's rule).
- **Couldn't answer:** timeout, error, refused or cut off.

### Refused, and why
- **Co-driver off:** no button. An older page that still calls the route gets 409 "Co-driver is off".
- **Claude not connected (no key):** "Claude isn't connected". Administrators see Open Settings.
- **The month's Co-driver limit reached:** no call. "This month's 300 Co-driver questions are used. Ask an administrator to raise the limit in Settings › Claude." The typing box is off until the limit is raised or the month turns.
- **Your daily limit (40 questions a day) reached:** "You've asked today's 40. It resets at midnight US Eastern." **(default, accepted Dec 15)**
- **More than 20 questions in 15 minutes by one person:** 429, "Wait a few minutes."
- **The 11th question in a conversation:** "Start a new conversation to ask more."
- **A question that looks like a password** (the help bot's password check): refused before sending, "This looks like a password. Remove it first."
- **A picture over 5 MB, not JPEG or PNG, or Screenshots off:** refused before sending.
- **A screenshot deleted by Keeping records,** or next to a hidden password: not offered.
- **The ticket was closed while the chat was open:** the chip says "Closed", and the chat still answers about it.
- **The ticket changed while Claude was answering:** the answer shows with "The ticket changed since you asked. Ask again to include it."
- **Claude's answer in the wrong shape, or empty:** Couldn't answer (ERROR). The use counts as failed.

### Kept, and never kept
- **Kept:** one co_driver_uses row per question, kept 13 months for Settings and Reports, then deleted. It holds:
  - who and when;
  - the page kind (TICKET, STEP, HELP_LIST, NONE) and the ticket or task, if any;
  - screenshots sent (a count) and pasted (a count);
  - the outcome (ANSWERED, TIMEOUT, ERROR, REFUSED, CUT_OFF, LIMIT, STOPPED);
  - Useful yes or no;
  - the cost.

  claude_usage gains coDriver and coDriverFailed per US Eastern month.
- **Saved by a person:** Save as a note puts the answer, or the part IT picks, on the ticket or step as an internal note marked "From the Co-driver, checked by Morgan Ellis". It is kept as long as the ticket is.
- **Never kept:**
  - the conversation, which lives only in the browser tab;
  - the masked text sent;
  - Claude's answers, unless saved as a note;
  - pasted pictures.

  Screenshots already on a ticket stay only where they were. Logs say only the outcome code, never text, images or the key.
- **What Claude read:** shown in the chat for each answer, exactly as sent, while the conversation lasts. It is not stored.
- **Anthropic:** under its commercial API terms, what is sent isn't used to train models and is deleted within 30 days (kept longer only if flagged for a safety review). Settings › Claude says so. The user checks this against the company's agreement with Anthropic before switching it on.

### Messages and alerts
None. Co-driver sends nothing to Telegram, email or the bell. It never writes in a group or to the asker.

### Section 68, built here as approved
Section 68 is built here unchanged:
- the morning plan (rows sent as Person 1, 2…);
- Draft the note and Draft a message to the vendor (masked and numbered, then put back);
- IT guides (drafted from the step and choice, shown only once checked);
- failure words (no Claude);
- the single Settings › Claude table.

Each use has its own switch, off to start. Section 68's IT and admin limit covers the morning plan and drafts. The Co-driver has its own limit, so the chat can't use up the drafts.

### Settings › Claude › Co-driver (administrators)
- the Co-driver switch (off to start; while off, no button shows);
- the Screenshots switch (off to start);
- a monthly limit (300 questions **default, accepted Dec 15**);
- a limit per person per day (40 **default, accepted Dec 15**);
- this month's questions, failures and cost: about $0.03–0.06 a question, $0.01 more with a screenshot, $0.04 for patterns (estimates until measured);
- Useful and Not useful counts;
- how Anthropic handles what is sent.

### Migration and rollback
Each slice adds its own migration, numbered above dev's newest when it is built. Slice 1 is CoDriverGuides1793710000000: section 68's guides and IT and admin columns, and Co-driver's settings columns. Slice 2 adds co_driver_uses and the usage counts. Together they add:
- claude_settings gains coDriverOn, coDriverImages, coDriverLimit, coDriverDaily and coDriverVersion;
- claude_usage gains coDriver and coDriverFailed;
- a new table, co_driver_uses (user and ticket or task columns ON DELETE SET NULL);
- section 68's it_guides table and its switches.

All additive. The rollback refuses once a question was recorded, a guide written or a setting changed.

### During the deploy
The API goes first. Slice 1's IT guides links (IT tasks and Settings) open a page that answers 404 until the API has its routes, so the web deploys after the API. An older API sends no coDriver in auth/me, so the web shows no button. An older web never calls the new routes. No quiet time is needed.

### Live demo
demo/it.ts answers the Co-driver routes with fixed fictional answers:
- for H-0021 (locked out);
- for the blocked RingCentral step;
- for a how-to question;
- for Any patterns this week? on the Help list.

Settings › Claude › Co-driver shows fictional counts. The demo never calls Claude, and the button shows for the IT and administrator roles in the switcher.

### Not included
- The staff assistant for other roles (later, the user's decision Dec 15).
- Drafting the reply to the asker: there is only Save as a note and section 68's drafts.
- Web search of vendor status pages.
- Reading PDFs.
- Anything automatic: Co-driver only answers a question.
- Questions about records outside IT.
- Keeping conversations on the server or sharing them between IT people.
- Voice.

### Slices
1. **Settings › Claude table and IT guides** (section 68 part 3), with the Co-driver switches and limits, all off (2 days).
2. **The floating chat:** the button, the panel, questions with no page and on a ticket, What Claude read, Save as a note, Useful (3 days).
3. **Screenshots:** ticking a ticket's and pasting one, behind their own switch (1–2 days).
4. **Checklist steps and patterns** on IT tasks › Help (2 days).
5. **Morning plan, the note and vendor drafts** (section 68 parts 1 and 2), and failure words (2 days).

Each slice adds its use to AGENTS.md's AI line, with exactly what it sends.
