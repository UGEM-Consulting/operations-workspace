## Section 81: Co-driver for IT, part 2 — drawn Dec 17, 2026, revised after its design review the same day, for approval

**Why:** section 76 (Co-driver for IT, approved Dec 15 and built) left eight things for later. After the outside review on Dec 17, the user asked for the design of what was left out: answers that appear as they are written, reasons for Not useful, guides for each kind of request and Save as a guide, Copy and tick-offs on steps, how hard Claude thinks, reply drafts in the asker's language, live read-only checks, and Co-driver for other roles. Each part is its own slice and can be approved or left out on its own. Screens: Design System section 81, CoDriver2*Screen.

**Cost on answers (the user's decision of Dec 17 for section 80, applied here too):** no answer, draft or plan shows what it cost. Cost shows only in Settings › Claude, for administrators. Each question's real cost is still recorded.

**What needs your approval beyond section 76:** parts 6, 7 and 8 send something new to Anthropic or open Co-driver to more people. They are marked **(new AI use)**. When a part is approved, AGENTS.md's AI line gains it in the slice that builds it, with exactly what it sends. Parts 1 to 5 send nothing new.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, everyday administrator | all of section 76, and parts 1–7 | tick and copy steps, give a reason for Not useful, save an answer as a guide (Not checked), check and edit guides, ask again more carefully, run live checks, draft a reply |
| Administrator | the same, and Settings › Claude › Co-driver | the switches and limits below; Is Claude helping? |
| Staff with a sign-in (dispatch managers, team leads, supports, Safety, claims), part 8 only | a Co-driver button that answers "how do I…" questions from the checked staff guides | ask; Send to IT, which makes a help request |
| GM, View only, emergency administrator, applicants, drivers | nothing new | the routes answer 403 |

Co-driver still never acts: a draft reply goes into the ticket's reply box for IT to edit and send, a live check only reads, and Send to IT is the staff member's own request.

### The eight parts
1. **Answers that appear as they are written (streaming).** The answer fills in as Claude writes it: what might be wrong, then steps, where to look and similar tickets, each cause and each step shown once it is complete (never half a sentence). "Writing…" shows under the last part, and Stop stays until it ends. Each cause and each step shows once it is complete, never half a sentence, and "Writing…" shows below until the end. Stop before any part has shown gives the use back, as now. Stop after a part has shown keeps what is there, marked "Stopped: this answer isn't finished", and the use counts. What Claude read is the same. No setting.
2. **Reasons for Not useful.** Pressing Not useful opens five reasons under the answer: Wrong, Didn't fix it, Missed what's on the page, Unsafe step, Too long. Tapping one notes it at once; tapping another changes it. A note of up to 200 characters is optional (Add the note). Staff get three reasons: Wrong, Didn't fix it, Too long. They are kept with the question (co_driver_uses) for 13 months and never sent to Claude. The note is checked for passwords like any text. Settings › Claude › Is Claude helping? counts them by reason and by page (a ticket, a step, the Help list, no page), and lists the notes.
3. **Guides for each kind of request, and Save as a guide.**
   - IT guides gains **Help requests**: one guide per kind of request (Email, RingCentral, Load board, Device, Sign-in, Other) beside the checklist steps.
   - On a ticket, the checked guide for its kind is the first guide sent. The question's words still bring up to 2 more, at most 3 as now.
   - **Save as a guide** under an answer opens a dialog over the page you are on, for the ticket's kind or the step on the page. It is filled in with the steps of Claude's own answer, taken before the workspace put names back (so a mark such as [the person] stays a mark, for IT to edit), and marked "From the Co-driver" and Not checked. It is never sent to Claude until someone checks it, as section 68 already rules.
   - Saving over a guide that already has words asks first: Replace or Add below.
4. **Copy and tick-offs on steps.** Each step in an answer has a tick and a Copy button, and the answer has Copy steps.
   - Ticks show how far IT got. They live in the browser tab with the conversation, and New conversation clears them.
   - A ticked step stays readable (struck through, not hidden).
   - Copy copies the step's words as shown, with names put back only where the page showed them.
   - Nothing is sent or kept.
5. **How hard Claude thinks.** Settings › Claude › Co-driver gets "Thinking": **Quick** (effort low, as now) or **Careful** (effort medium, about twice the cost and a few seconds slower) **(default Quick, confirm)**.
   - Under any answer, the menu has "Ask again, more carefully": the same question and the same reading at Careful. It counts as one more question, and its real cost shows.
   - Is Claude helping? shows Useful and Not useful by Quick and Careful. Over a month this measures whether Careful is worth its cost. That is the effort test, with no extra setup.
6. **Reply drafts in the asker's language (new AI use).** Under an answer on a ticket, **Draft a reply** writes what IT could send the asker, in the language of their last message (English, Russian or Kyrgyz; IT can switch before or after).
   - **What is sent:**
     - Claude's own answer, before the workspace put names back (marks such as [the person] stay marks);
     - the asker's last 3 messages on the ticket, masked as the ticket is;
     - the chosen language.
     - Nothing else, and never a hidden message.
   - The draft comes back with marks such as [the person] put back as written, the way the IT drafts of section 68 work. It goes into the ticket's reply box, never sent by itself. If the box already has IT's words, Co-driver asks first: Add below, or Replace. Rewrite in Kyrgyz / Russian / English writes it again in another language, one more question each, said on the button's page. IT edits it and presses Send as today, and the reply goes to Telegram as any reply does.
   - It counts as a Co-driver question. It has its own switch **(default off, confirm)**. It is refused for a ticket that is closed, has no asker message, or is a patterns or step page.
7. **Live read-only checks (new AI use: 2-step and the last sign-in time, read live).**
   - On a ticket, the chip area offers **Check now**. The workspace reads, at that moment, Google's directory entry for the asker (Active, Suspended, Archived or Not found; 2-step enrolled or not; last sign-in time) and the load board register's seats.
   - It shows the results under the chip with the time they were read. The next question sends them as states and a time ("Google Active · 2-step on · last sign-in today 9:02 AM"), never an address.
   - Section 76 as built sends the stored states (Active, Suspended, Archived, Not found; 2-step isn't known to it, so it isn't sent); this adds 2-step enrolled and the last sign-in time, read live.
   - Its own switch, Live checks **(default off, confirm)**. A check goes with the next question only while the chip is there: × leaves it out too.
   - RingCentral isn't connected to the workspace, so it is never checked; the chip says so.
   - A check runs only when IT presses it **(default, confirm)**, at most once per ticket per 5 minutes. It counts as reading Google (section 71's limits), not as a Co-driver question, and nothing of it is kept.
   - Not checked, said as such: no company email recorded, an MC whose Google key was refused, or Google not answering.
8. **Co-driver for staff: "Ask IT how" (new AI use: more roles).** Signed-in staff (not the GM, View only or the emergency administrator) get the Co-driver button with one job: how-to questions about the tools IT looks after.
   - **What is sent:** the question and the conversation's earlier questions and answers (up to 10 a conversation), masked (the asker's own names too), and the checked **staff guides**. Never who is asking or their role. The staff guides are a new group in IT guides that IT writes for everyone ("Reset my Google password", "Set up RingCentral on my phone"). It is never sent a record, a ticket, a page, a screenshot or account states.
   - **Answers:** in English, Russian or Kyrgyz, the language of the question.
   - **Actions on each answer:** Send to IT, Useful and Not useful (three reasons). No What Claude read for staff (it read only their own words and a guide).
   - **Send to IT:** on every answer. It makes a help request from the person, as if they wrote in the IT group. Its first message is their question, and its source is the workspace. It also carries Co-driver's answer as an internal note marked "Co-driver told them". It is due as any request, and the person sees "Sent to IT as H-0031 at 2:14 PM" (staff have no ticket page, so there is nothing to open). IT's reply reaches them in Telegram if it is linked; if not, the request says so and IT calls or emails them.
   - **Limits:** its own switch **(default off, confirm)**, 200 questions a month and 10 a person a day **(defaults, confirm)**, apart from IT's Co-driver.
   - It never answers about passwords it would need to know, and it never tells anyone how to get around a company rule. A question with a password is refused as now.

### States
- **Writing:** causes and steps appear one by one with "Writing…", then the meta line (what was read, never a cost).
- **Stopped mid-answer:** what showed stays, marked unfinished.
- **Not useful:** the reasons show under the answer; a tap notes one ("Noted for Is Claude helping?"); the note is optional.
- **Ticks:** per step, in the tab.
- **Check now:** reading, read (with time), read recently (the last result, and when a new check is possible), not found, not checked (no company email recorded, the key was refused), couldn't read (Google didn't answer).
- **Draft a reply:** writing, asking Add below or Replace when the box has words, in the reply box (marked "Draft from the Co-driver" until edited), couldn't draft.
- **Staff:** answered, Send to IT, sent (H-number), the staff limits.

### Refused, and why
- **Reply drafts off, or the ticket closed:** no Draft a reply. An older page gets 409 "Reply drafts are off".
- **Ask again, more carefully, after the day's or month's limit:** refused as any question.
- **Check now within 5 minutes of the last:** the last result shows, "Read 2 minutes ago".
- **Save as a guide when the kind already has a guide being edited by someone else:** 409, reload.
- **Staff: a question with a password, the limits, Co-driver for staff off:** as IT's, with their own numbers. Staff never see Screenshots, What Claude read's ticket parts, patterns or steps.
- **Send to IT twice for the same answer:** the second opens the request already made.

### Kept, and never kept
- **Kept:**
  - co_driver_uses gains the Not useful reason and note, the effort (Quick or Careful), whether it was a reply draft and whether checks were run. Its 13 months stand.
  - Guides saved from an answer, like any guide.
  - Staff questions as co_driver_uses rows with role STAFF, never the words.
  - A request made by Send to IT, kept as any help request.
- **Never kept:**
  - the conversation, its ticks, a reply draft until IT sends it, live check results;
  - anything a staff member asked unless they press Send to IT.

### Messages and alerts
Send to IT: the person gets the usual "Got it" from the help bot only if they have Telegram linked. Otherwise the workspace shows "Sent to IT as H-0031", and IT's replies reach them as for any request made by IT for them. No new alert kind.

### Migration and rollback
- **One additive migration.** It adds:
  - co_driver_uses."notUsefulReason", "notUsefulNote", "effort", "kind" (QUESTION, REPLY_DRAFT, STAFF) and "checked";
  - claude_settings."coDriverEffort" (LOW), "coDriverReplies", "coDriverChecks" and "staffCoDriverOn" (false), "staffCoDriverLimit" (200) and "staffCoDriverDaily" (10);
  - it_guides checklist values HELP (stepKey = the kind) and STAFF (stepKey = a short slug);
  - help_tickets source WORKSPACE.
- **Rollback:** it refuses once a reason, a Careful question, a reply draft, a HELP or STAFF guide, or a staff question exists.

### During the deploy
The API goes first. An older API ignores the reason fields (the web keeps showing Useful and Not useful only), answers 404 to the new routes (the page hides Draft a reply, Check now and Save as a guide), and never streams (the web falls back to the whole answer at once). An older web simply doesn't offer the new parts.

### Live demo
Streaming plays back a fixed answer part by part. Not useful takes a reason and keeps nothing. Three help-request guides (Email checked, RingCentral checked, Load board Not checked) and two staff guides. Check now answers fixed states. Draft a reply gives a fixed Russian draft. A manager role (Dispatch manager) shows the staff Co-driver with Send to IT answering "Sent to IT as H-0031".

### Not included
- Co-driver acting on its own: sending the reply, unlocking, pressing a Google action.
- Live RingCentral or load board vendor checks (not connected to the workspace).
- Web search of vendor status pages.
- Staff Co-driver reading their own records, tickets or screenshots.
- The GM's Co-driver (with claims, section 80, later).
- Voice, and keeping conversations on the server.

### Slices
1. **Streaming, tick-offs and Copy, reasons for Not useful** (2 days; nothing new sent).
2. **Guides for each kind of request and Save as a guide** (1–2 days).
3. **Thinking Quick or Careful, Ask again more carefully, Is Claude helping? by effort** (1 day).
4. **Live read-only checks** (1–2 days; after approval of the two new facts).
5. **Reply drafts in the asker's language** (2 days; after approval).
6. **Co-driver for staff: Ask IT how, staff guides, Send to IT** (3 days; after approval).
