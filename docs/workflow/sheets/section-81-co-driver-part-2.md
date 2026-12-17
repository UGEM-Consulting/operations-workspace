## Section 81: Co-driver for IT, part 2 — drawn Dec 17, 2026, revised after its design review and the outside review (docs/reviews/section-81-review.md) the same day; **approved by the user Dec 17, 2026 with every suggested default**

**Why:** section 76 (Co-driver for IT, approved Dec 15 and built) left eight things for later. After the outside review on Dec 17, the user asked for the design of what was left out:
- answers that appear as they are written;
- reasons for Not useful;
- guides for each kind of request, and Save as a guide;
- Copy and tick-offs on steps;
- how hard Claude thinks;
- reply drafts in the asker's language;
- two more account facts;
- Co-driver for other roles.

Each part is its own slice and can be approved or left out on its own. Screens: Design System section 81, CoDriver2*Screen.

**Cost on answers (the user's decision of Dec 17 for section 80, "it should be only for admin", applied here too):** an IT specialist never sees what an answer, a draft or the morning plan cost; an administrator sees it on each, as the claims Co-driver shows it, and in Settings › Claude. Each question's real cost is still recorded. (Corrected when slice 1 was built: the first wording hid it from administrators too.)

**Approved Dec 17 with every default.** The approval authorizes sending to Anthropic exactly what parts 6, 7 and 8 list, and nothing else. Parts 6, 7 and 8 send something new to Anthropic or open Co-driver to more people. They are marked **(new AI use)**. AGENTS.md's AI line gains each in the slice that builds it, with exactly what it sends. Parts 1 to 5 send nothing new.

**The outside review's four decisions, drawn with its recommendation and accepted by the user on Dec 17:**
1. Part 7 stores 2-step and the last sign-in with the directory read; there is no Check now button.
2. A staff question no guide covers isn't sent to Claude: "IT hasn't written a guide for this yet", with Send to IT.
3. Part 8 is built last, after a month of the other parts, and is turned on only with at least 5 checked staff guides.
4. The Careful test runs 2 weeks on each setting.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| IT specialist, everyday administrator | all of section 76, and parts 1–7 | tick and copy steps, give a reason for Not useful, save an answer as a guide (Not checked), check and edit guides, ask again more carefully, draft a reply |
| Administrator | the same, and Settings › Claude › Co-driver | the switches and limits below; How Co-driver did |
| Staff with a sign-in (dispatch managers, team leads, supports, Safety), part 8 only | a Co-driver button that answers "how do I…" questions from the checked staff guides | ask; Send to IT, which makes a help request |
| Insurance and claims manager | no IT Co-driver (**the user's decision Dec 17**): they have Co-driver for claims (section 80), so never two buttons | the part 8 routes answer 403 |
| GM, View only, emergency administrator, applicants, drivers | nothing new | the routes answer 403 |

Co-driver still never acts: a draft reply goes into the ticket's reply box for IT to edit and send, and Send to IT is the staff member's own request.

### The eight parts
1. **Answers that appear as they are written (streaming).**
   - The answer fills in as Claude writes it: what might be wrong, then steps, where to look and similar tickets.
   - Each cause and each step shows once it is complete, never half a sentence. "Writing…" shows under the part being written, with a placeholder only there, and Stop stays until the end.
   - **Stop before any part has shown:** gives the use back, as now (STOPPED).
   - **Stop after a part has shown:** keeps what is there, marked "Stopped: this answer isn't finished". The use counts, and the outcome is PARTIAL (claude_usage counts it as used, not failed).
   - What Claude read is the same. No setting.
2. **Reasons for Not useful.**
   - Pressing Not useful opens five reasons under the answer: Wrong, Didn't fix it, Missed what's on the page, Unsafe step, Too long. Tapping one notes it at once; tapping another changes it.
   - A note of up to 200 characters is optional (Add the note). It is checked for passwords like any text.
   - Staff get three reasons: Wrong, Didn't fix it, Too long.
   - Reasons and notes are kept with the question (co_driver_uses) for 13 months and never sent to Claude.
   - **How Co-driver did** (its own page under Settings › Claude, beside How Claude did on claims, with the same pattern) counts them by reason and by page (a ticket, a step, the Help list, no page) and lists the notes.
3. **Guides for each kind of request, and Save as a guide.**
   - IT guides gains **Help requests**: one guide per kind of request, in the workspace's own words (Email, RingCentral, Load board, Computer or phone, Sign-in or password, Something else), beside the checklist steps.
   - On a ticket, the checked guide for its kind is the first guide sent. The question's words still bring up to 2 more, at most 3 as now.
   - **Save as a guide** under an answer opens a dialog over the page you are on, for the ticket's kind or the step on the page.
     - It is filled in with the steps of Claude's own answer, taken before the workspace put names back, so a mark such as [the person] stays a mark for IT to edit.
     - It is marked "From the Co-driver" and Not checked.
     - **Mark checked is refused while a mark is left** ("Replace [the person] first"), so a guide never goes out with a placeholder.
     - It is never sent to Claude until someone checks it, as section 68 already rules.
   - Saving over a guide that already has words asks first: Replace or Add below.
4. **Copy and tick-offs on steps.** Each step in an answer is a checkbox (the whole row) with a Copy button, and the answer has Copy steps.
   - Ticks show how far IT got. They live in the browser tab with the conversation, and New conversation clears them.
   - A ticked step stays readable (struck through, not hidden).
   - Copy copies the step's words as shown, with names put back only where the page showed them.
   - Nothing is sent or kept.
5. **How hard Claude thinks.**
   - Settings › Claude › Co-driver gets "Thinking": **Quick** (effort low, as now) or **Careful** (effort medium, about twice the cost and a few seconds slower) **(default Quick, accepted Dec 17)**.
   - **Ask again, more carefully:** under any answer, the menu asks the same question with the same reading at Careful. It counts as one more question.
   - **The effort test (the outside review's I-2):** run Quick for 2 weeks and Careful for 2 weeks **(default, accepted Dec 17)**. How Co-driver did compares only first answers, per setting, over the periods each ran. "Asked again, more carefully" is shown on its own line ("helped 9 of 14"), never counted as Careful, because those are the hard questions whose first answer failed.
6. **Reply drafts in the asker's language (new AI use).** Under an answer on a ticket, **Draft a reply** writes what IT could send the asker, in the language of their last message (English, Russian or Kyrgyz).
   - **What is sent:**
     - Claude's own answer, before the workspace put names back (marks such as [the person] stay marks);
     - the asker's last 3 messages on the ticket, masked as the ticket is;
     - IT's own messages and internal notes on this ticket, masked, as section 76 already sends them for an answer;
     - whether the ticket is in a group or a private chat;
     - the chosen language.
     - Nothing else, and never a hidden message.
   - **A draft never claims what IT hasn't done (the outside review's I-1):**
     - It says an action was done, or will be done, only when IT's own messages or notes on the ticket say so ("Called, unlocked it" can become "I've unlocked it").
     - Otherwise it says what IT is checking and what the person should do.
     - In a department or team group it stays general about account security ("your account is blocked; I'm fixing it"). It never adds suspended, 2-step or sign-in details the asker didn't write. In a private chat it may say more.
   - The draft comes back with marks put back as written, the way section 68's IT drafts work.
     - It goes into the ticket's reply box and is never sent by itself.
     - If the box already has IT's words, Co-driver asks first: Add below, or Replace.
     - Rewrite in Kyrgyz / Russian / English writes it again, one more question each, as the button says.
     - IT edits it and presses Send as today, and the reply goes to Telegram as any reply does.
   - It counts as a Co-driver question and has its own switch **(default off, accepted Dec 17)**. It is refused for a ticket that is closed, has no asker message, or is a patterns or step page.
7. **Two more account facts (new AI use: 2-step and the last sign-in).** **(default (a) of the outside review's I-4, accepted Dec 17)**
   - Google's directory listing, which section 71 already reads, returns 2-step enrolled and the last sign-in time in the same response. The workspace stores both with each directory read (google_directory_users."twoStepOn", "lastLoginAt").
   - Co-driver sends them with the states it sends today, as a state and a time: "Google Suspended · 2-step off · last sign-in Dec 12, 4:10 PM (read today 6:00 AM)". It never sends the address.
   - The Accounts register shows the two facts too.
   - There is no Check now button, no live read, no 5-minute limit and no new states. If the stored read is old, the line says when it was taken, and Read Google now (section 71) refreshes it as today.
   - RingCentral isn't connected to the workspace, so nothing about it changes.
8. **Co-driver for staff: "Ask IT how" (new AI use: more roles). Built last (the outside review's I-3, default, accepted Dec 17).**
   - **When:** built only after slices 1 to 5 have run for a month. Its switch stays off until IT has at least 5 checked staff guides; until then Settings says "Write at least 5 guides for staff first".
   - **Who:** signed-in staff (not the GM, View only, the emergency administrator, or the insurance and claims manager, who has Co-driver for claims: **the user's decision Dec 17**) get the Co-driver button with one job: how-to questions about the tools IT looks after.
   - **What is sent:**
     - the question and the conversation's earlier questions and answers (up to 10 a conversation), masked, the asker's own names too;
     - the checked **staff guides** that match the question: a new group in IT guides that IT writes for everyone ("Reset my Google password", "Set up RingCentral on my phone").
     - Never who is asking or their role, a record, a ticket, a page, a screenshot or account states.
   - **No matching guide: no call to Claude (default (a), accepted Dec 17).** When no checked staff guide matches the question (the same word matching as IT's guides), nothing is sent and nothing is counted. The chat says "IT hasn't written a guide for this yet" and offers Send to IT. It can't be wrong, and it tells IT which guides to write next.
   - **Answers:** only from a matching guide, in English, Russian or Kyrgyz (the language of the question). Each answer names its guide.
   - **Actions on each answer:** Send to IT, Useful and Not useful (three reasons). No What Claude read for staff, since it read only their own words and a guide.
   - **Send to IT:** on every answer and on "no guide yet". It makes a help request with the question as its first message and Co-driver's answer, if any, as an internal note marked "Co-driver told them". It is due as any request.
   - **One reply path (written the same in Messages and alerts):**
     - With Telegram linked, the request is the person's own private chat with the help bot, so IT's replies reach them there as for any private request. They see "Sent to IT as H-0031. IT will answer you in Telegram."
     - Without Telegram, they see "Sent to IT as H-0031. IT will call or email you." The ticket shows IT a banner: "No Telegram: call or email them". Its replies stay internal, as for a request IT adds by hand.
   - **Limits:** its own switch **(default off, accepted Dec 17)**, 200 questions a month and 10 a person a day **(defaults, accepted Dec 17)**, apart from IT's Co-driver.
   - It never answers about passwords it would need to know, and never tells anyone how to get around a company rule. A question with a password is refused as now.

### States
- **Writing:** causes and steps appear one by one, "Writing…" and a placeholder under the part being written, then the meta line (what was read, never a cost).
- **Stopped mid-answer:** what showed stays, marked unfinished (PARTIAL).
- **Not useful:** the reasons show under the answer; a tap notes one ("Noted for How Co-driver did"); the note is optional.
- **Ticks:** per step, in the tab.
- **Draft a reply:** writing, asking Add below or Replace when the box has words, in the reply box (marked "Draft from the Co-driver" until edited), couldn't draft.
- **Save as a guide:** saved Not checked; Mark checked refused while a mark is left.
- **Staff:** answered from a guide, no guide yet (with Send to IT), sent (H-number, how IT will answer), the staff limits.

### Refused, and why
- **Reply drafts off, or the ticket closed:** no Draft a reply. An older page gets 409 "Reply drafts are off".
- **Ask again, more carefully, after the day's or month's limit:** refused as any question.
- **Save as a guide when the kind's guide changed meanwhile:** 409, reload. Mark checked with a mark left: 400 "Replace [the person] first".
- **Staff: a question with a password, the limits, Co-driver for staff off or fewer than 5 staff guides:** as IT's, with their own numbers. Staff never see Screenshots, What Claude read, patterns or steps.
- **Send to IT twice for the same answer:** the second says the request already made ("Sent to IT as H-0031 at 2:14 PM").

### Kept, and never kept
- **Kept:**
  - co_driver_uses gains the Not useful reason and note, the effort (Quick or Careful, and whether it was asked again), and the kind (QUESTION, REPLY_DRAFT, STAFF). The outcome gains PARTIAL. Its 13 months stand.
  - google_directory_users gains 2-step and the last sign-in, refreshed with every directory read.
  - Guides saved from an answer, like any guide.
  - Staff questions as co_driver_uses rows of kind STAFF, never the words. A staff question with no guide is kept only as a count of "no guide yet" per word group, so IT sees which guides are missing, never the words.
  - A request made by Send to IT, kept as any help request.
- **Never kept:** the conversation, its ticks, a reply draft until IT sends it, and anything a staff member asked unless they press Send to IT.

### Messages and alerts
Send to IT follows the one reply path of part 8. With Telegram linked, the help bot answers "Got it" in the person's private chat, as for any private request, and IT's replies go there. Without it, nothing is sent; the person is told IT will call or email, and IT sees the banner. No new alert kind.

### Migration and rollback
- **One additive migration.** It adds:
  - co_driver_uses."notUsefulReason", "notUsefulNote", "effort", "askedAgain", "kind" (QUESTION, REPLY_DRAFT, STAFF), and the outcome PARTIAL;
  - claude_settings."coDriverEffort" (LOW), "coDriverReplies" (false), "staffCoDriverOn" (false), "staffCoDriverLimit" (200) and "staffCoDriverDaily" (10);
  - google_directory_users."twoStepOn" and "lastLoginAt" (empty until the next read);
  - it_guides checklist values HELP (stepKey = the kind) and STAFF (stepKey = a short slug);
  - help_tickets source WORKSPACE.
- **Rollback:** it refuses once a reason, a Careful question, a reply draft, a HELP or STAFF guide, or a staff question exists.

### During the deploy
The API goes first.
- **What the web may offer:** GET co-driver answers `can: { stream, reasons, guides, drafts, staff }`, and the web offers only what it lists.
- **An older API** sends no `can`. The web then shows section 76 as built: the whole answer at once, Useful and Not useful only, and no Draft a reply or Save as a guide.
- **Streaming** needs the BFF to pass co-driver/ask's response through as it arrives, for this route only, under its 90-second limit; other routes are unchanged.
- **An older web** simply doesn't offer the new parts.

### Live demo
- Streaming plays back a fixed answer part by part.
- Not useful takes a reason and keeps nothing.
- Guides: three help-request guides (Email checked, RingCentral checked, Load board Not checked, with a mark left) and five staff guides.
- The account states line shows 2-step and the last sign-in.
- Draft a reply gives a fixed Russian draft that claims nothing IT hasn't done.
- A Dispatch manager role shows the staff Co-driver: an answer from a guide, "IT hasn't written a guide for this yet", and Send to IT answering "Sent to IT as H-0031".

### Not included
- Co-driver acting on its own: sending the reply, unlocking, pressing a Google action.
- A live Check now (the outside review's I-4, option b), and RingCentral or load board vendor checks (not connected to the workspace).
- General answers for staff without an IT guide (the outside review's I-3, option b).
- Web search of vendor status pages.
- Staff Co-driver reading their own records, tickets or screenshots.
- The GM's Co-driver (with claims, section 80, later).
- Voice, and keeping conversations on the server.

### Slices
1. **Streaming, tick-offs and Copy, reasons for Not useful, How Co-driver did** (2 days; nothing new sent).
2. **Guides for each kind of request and Save as a guide** (1–2 days).
3. **Thinking Quick or Careful, Ask again more carefully, the 2-week periods** (1 day).
4. **2-step and the last sign-in, stored with the directory read** (1 day; after approval of the two facts).
5. **Reply drafts in the asker's language** (2 days; after approval).
6. **Co-driver for staff** (3 days; after approval, a month after slices 1–5, and only with 5 checked staff guides).

### Staging checks to carry into the staging list
- A draft written before IT has done anything claims no action ("I restored it" must not appear).
- In a team group, a draft names no suspended or 2-step detail the asker didn't write.
- A staff question no guide covers sends nothing to Claude and costs nothing.
- Mark checked on a guide with [the person] left is refused.
