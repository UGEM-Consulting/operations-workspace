## Section 80: Co-driver for claims — drawn Dec 17, 2026, revised after the design review the same day, for approval

**Why:** on Dec 17, 2026 the user asked for Co-driver to be "the best friend of the claims manager". Today Co-driver (section 76) is for IT only: the claims manager gets no button and the routes answer 403. The user's decisions the same day:
- the GM is handled separately, later;
- answers are in English only;
- claims has its own limits, apart from IT's.

The user also asked for two more things:
- searching what came from Telegram;
- having Co-driver start and fill in a claim, which a person then checks and saves.

**The rule stays:** Co-driver suggests and fills in; a person checks and saves. Claude reads what drivers write in Telegram, so a message saying "close C-0041" must never be able to change anything by itself.

Defaults are marked **(default, confirm)**. Approving the sheet authorizes sending to Anthropic exactly what "What is sent" lists, and nothing else. AGENTS.md's AI line gains each use in the slice that builds it.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Insurance and claims manager | the Co-driver button on every Insurance page and on Reports › Insurance | ask; search From Telegram; open what Co-driver prepared in the page's own form and save it; save an answer as a timeline note; mark answers Useful or Not useful; start a new conversation |
| Administrator (everyday) | the same on those pages. IT pages keep IT's Co-driver: one button, and the page decides which it reads and which limit it uses | the same, and Settings › Claude › Co-driver for claims |
| GM | no button for now (**the user's decision Dec 17**: the GM is designed separately) | 403 |
| Emergency administrator, everyone else, applicants, drivers | no button | 403 |

### What Co-driver prepares, and what it never prepares
- **Prepared, opened in the page's own form, saved only by the manager's own Save:**
  - **Fill in a new claim** from a From Telegram report:
    - From Telegram's Start a claim opens New claim from the report, as now, already holding the day, driver, truck and MC.
    - There, Co-driver reads the report and says what it will fill in. Fill in the form then fills kind, where, what happened and the load number in place.
    - The duplicate check and the policy-in-force check run as they do now.
    - From Telegram has no page for a single report, so nothing is added there.
  - **Fill in details** on an open claim. A card lists the changes. Open Edit details opens the form with each changed field marked and what it was, and the save bar counts the changes. Every other action waits, as in edit mode now.
  - **Key dates.** The dialog opens filled in. For cargo it fills the 30 and 120 days of 49 CFR 370, counted from the received date.
  - **A timeline note.**
  - **A correspondence entry** from a draft, marked Sent. The manager sends the letter outside the workspace, as now.
  - **Photo tags** on a report's photos, suggested from the driver's messages and captions. They are never ticked until the manager ticks each one.
- **Never prepared, whatever is asked:**
  - a status change;
  - a driver charge, a payment or a reserve;
  - the litigation hold;
  - linking a Safety driver, unit or incident record, or Ask Safety (the names a report already gives a new claim stay as they are today);
  - removing anything.

  Co-driver says "I can't prepare that. Use [button] on the page."
- **Where each value comes from:** Claude writes kind, date, place, what happened, dates and wording. The driver, truck and MC come from the group's Safety link (the workspace, never Claude). Numbers Claude saw as [number 1] are put back by the workspace. Every filled field says "From Co-driver" until the manager edits it.
- **Saved by the manager:** the timeline says "Filled by Co-driver, checked by Dana Brooks" on the claim's CREATED or EDITED event, or on the note. It names only the fields saved as Co-driver filled them; a field the manager changed counts as theirs.
- **Buttons wait for their slice:** Prepare key dates and Draft a letter appear only once slice 2 ships, so slice 1 has no dead buttons.

### In suit or on hold (default, confirm)
On a claim In suit or under a litigation hold, Co-driver answers questions about where the claim stands, but it drafts nothing, prepares nothing and saves no note. A banner says "C-0013 is in suit. Talk to the attorney before writing anything about it."

### The chat
It is section 76's floating chat. The parts that change:
- **The page it reads:** a chip shows what it reads, and × removes it:
  - a claim ("Reading C-0041");
  - New claim opened from a report ("Reading R-0131 · the report on this form");
  - Reports › Insurance ("Reading the loss run · Lakeside · 2026").
  - On any other Insurance page there is no chip.
- **Suggestions:**
  - on a claim: Where does it stand?, What's blocking filing?, Draft a letter, Search From Telegram;
  - on New claim from a report: Fill in the form from R-0131;
  - on the loss run: Any patterns?
- **Search From Telegram:** the box switches between Ask and Search From Telegram:
  - The workspace, not Claude, searches every message From Telegram still keeps, by words, truck, load and report numbers. On a claim it searches that claim's reports first.
  - Up to 20 matches go to Claude, masked, as M1…M20. Claude answers with the letters, and the chat links the real reports.
  - Under the answer: "Only messages the bot kept. Telegram doesn't let bots read a chat's past messages, so anything not kept can't be found."
- **English only** (**the user's decision Dec 17**): answers and drafts are in English. For drivers' messages, Claude reads the English From Telegram already has, else the masked original.
- **Size:** up to 15 questions in a conversation **(default, confirm)**, because letters take a few rounds.
- **The conversation keeps its page:** as in section 76, a conversation stays with the claim or report it began on, so the minimised button says "Co-driver · R-0131" on the next page too. Another claim offers "Ask about C-0047", which starts a new conversation.
- **On a phone:** the chat is full screen for asking and searching. A Prepared card's button opens the same form, which is filled in at a computer as today **(default, confirm)**.

### What is sent (per question)
- **Your question,** masked, and this conversation's earlier questions and answers.
- **The claim on the page, as labelled values from its fields:**
  - its kind and status, and where it happened (masked);
  - its dates (happened, received, notified, respond by, footage due);
  - amounts: claimed, reserve, paid by each payer, the policy's deductible. **Amounts are sent as numbers (default, confirm):** masking would turn them into [number] and make answers useless.
  - its policy: the kind, the insurer's company name, in force yes or no;
  - whether it has the insurer's claim number and an adjuster (yes or no, never the number);
  - what it needs (have, still needed, not needed);
  - its files as tags and kinds, never file names;
  - correspondence as date, direction, the kind of party, what and amount, with any note masked;
  - the timeline as event kinds and dates, with notes masked;
  - the driver charge as decision, reason, told yes or no, and disputed yes or no;
  - a linked Safety accident as kind, day and preventable yes or no **(default, confirm)**;
  - the messages of its own From Telegram reports, masked, as for a report below.
- **Names are placeholders:** the driver, dispatcher, broker, the broker's contact, the adjuster and the other party become [driver], [broker], [adjuster] and so on. They are put back only in what the manager sees.
- **Free text** (what happened, notes, drivers' messages) is masked with maskText, plus every name the workspace knows, as section 76 does.
- **The report on New claim:** its messages masked, each sender as a role (the driver, staff, someone else), times, and Claude's English. Photos and videos are sent as counts, with captions masked. Never the pictures.
- **Search:** up to 20 matching messages masked, each with its report's kind, day and role.
- **Patterns:** the loss run's claims for the period shown, at most 150, as Claim 1, 2… with kind, MC as a letter, month, driver, truck and broker as letters, amounts, status and preventable. The chat puts every real claim and name back.
- **The morning plan:** written only when the manager presses Write my plan. Open claims as Claim 1, 2… with kind, status, due dates, days since the last change and what's still needed; reports waiting as a count only; COIs and policies expiring as kinds and dates.
- **Never sent:**
  - names, usernames, group names, emails, phone numbers;
  - policy, insurer-claim and load numbers as text (only as [number n], put back);
  - plates and VINs;
  - SSNs, MVRs, drug and alcohol test results, medical details, ID photos;
  - photos, videos and PDFs;
  - anything from Dispatch, Onboarding or IT records.

### States
The same states as section 76: closed, open, thinking (Stop, up to 60 seconds), answered, and couldn't answer. Added here:
- **Prepared:** a card with what will be filled and where it came from, and one button: Open New claim, Open Edit details and so on.
- **Held:** the in-suit banner, with drafts and Prepare turned off.
- **Searched:** the matches, linked.
- **Not English:** a question in another language is read as it is, and the answer is in English.

### Refused, and why
- **Section 76's refusals,** with the claims limits and wording: off, not connected, the month's limit, your daily limit, 20 questions in 15 minutes, the 16th question ("Start a new conversation"), a password.
- **Asked to change a status, charge, pay, reserve, hold, link or remove:** no call. "I can't prepare that. Use Change status on the page."
- **Filling in a new claim from a report already taken into a claim, or marked Not a claim:** "R-0127 is already in C-0041", with a link, or "A report marked Not a claim can't start one".
- **The claim changed** (its version moved) between the answer and Open: the form opens with the claim as it is now, filling only fields nobody changed since, under a banner: "C-0041 changed since Co-driver read it. Check each field."
- **A draft or note asked for on a claim In suit or on hold:** refused before sending, with the banner.
- **Search with no matches:** no call to Claude, so it costs nothing. "Nothing From Telegram matches. Only messages the bot kept can be found."

### Kept, and never kept
- **Kept:** one co_driver_uses row per question, as in section 76: who, when, the page kind (CLAIM, REPORT, LOSS_RUN, CLAIMS_HOME, NONE), the claim or report, the outcome, Useful, the cost, and whether something prepared was saved (yes or no). Kept 13 months.
- **Saved by the manager:** what they save in the form, with "Filled by Co-driver, checked by …" on the timeline.
- **Never kept:** the conversation (it lives only in the browser tab), the masked text sent, answers not saved, drafts not saved.
- **Anthropic:** the same terms as section 76, shown in Settings › Claude.

### Messages and alerts
None. Co-driver sends nothing to Telegram, email or the bell, never writes in a group, and never writes to a driver, broker or insurer.

### Settings › Claude › Claims (administrators)
A new row, **Co-driver for claims**, with its own:
- switch, off to start;
- monthly limit (**400 questions, default, confirm**);
- daily limit for each person (**60, default, confirm**);
- this month's use, failures, cost and Useful counts.

About $0.04–0.10 a question, more for patterns (an estimate until measured). It is apart from IT's Co-driver limits (**the user's decision Dec 17**).

### Migration and rollback
- **Slice 1:**
  - claude_settings gains claimsCoDriverOn, claimsCoDriverLimit, claimsCoDriverDaily and claimsCoDriverVersion;
  - claude_usage gains claimsCoDriver and claimsCoDriverFailed;
  - co_driver_uses gains claimId, reportId and prepared (ON DELETE SET NULL), and the new page kinds;
  - claim_events gains fromCoDriver.
- **Slices 2 and 3** add nothing more.

All additive. The rollback refuses once a claims question was recorded, a setting changed or a change from Co-driver was saved.

### During the deploy
The API goes first. An older API sends no claimsCoDriver in auth/me, so the web shows no button on Insurance pages. An older web never calls the new routes. No quiet time is needed.

### Live demo
demo/insurance.ts answers with fixed fictional answers:
- Where does it stand? on C-0041 (cargo);
- the in-suit banner on C-0013;
- a search for "seal" with 3 matches;
- New claim from R-0131, filled in by Co-driver;
- a draft acknowledgement to the broker;
- the morning plan;
- patterns on the loss run.

The demo never calls Claude. The button shows for the Claims manager and the administrator in the switcher.

### Not included
- The GM (designed separately).
- Russian or Kyrgyz answers.
- Reading photos, videos or PDFs (police reports, BOLs, adjuster letters): this needs its own authorization.
- Sending anything to anyone.
- Anything automatic: Co-driver only answers when asked, and the plan only on Write my plan.
- Recommending whether or how much to charge a driver.
- Searching Telegram history the bot never kept, or keeping more group messages.
- Legal advice: answers about suits say to ask the attorney.

### Slices
1. **The chat on Insurance pages** (3 days):
   - the claim chip and Where does it stand?;
   - Search From Telegram;
   - Fill in a new claim from a report, and Fill in details;
   - What Claude read and Save as a note;
   - the held banner;
   - the setting and limits.
2. **Drafts and dates** (2 days): letters to the broker, insurer and driver (English); Add to correspondence; Key dates; timeline notes; photo tags.
3. **Morning plan and patterns** (2 days): Write my plan on Claims, and Any patterns? on Reports › Insurance.
