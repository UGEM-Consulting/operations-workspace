## Section 80: Co-driver for claims — drawn Dec 17, 2026, revised after the design review and two passes of the section 80 review the same day, for approval

**Why:** on Dec 17, 2026 the user asked for Co-driver to be "the best friend of the claims manager". Today Co-driver (section 76) is for IT only: the claims manager gets no button and the routes answer 403.

The user's decisions the same day:
- the GM is handled separately, later;
- answers are in English only;
- claims has its own limits, apart from IT's;
- the claims manager sees no cost, only administrators do.

The user also asked for two more things:
- searching what came from Telegram;
- having Co-driver fill in a claim, which a person then checks and saves.

**The rule stays:** Co-driver suggests and fills in; a person checks and saves. Claude reads what drivers write in Telegram, so a message saying "close C-0041" or "the claim is 20,000" must never be able to change anything by itself.

The section 80 review (docs/reviews/section-80-review.md) is folded in. Defaults are marked **(default, confirm)**. Approving the sheet authorizes sending to Anthropic exactly what "What is sent" lists, and nothing else. AGENTS.md gets section 80 as its own short line, pointing to docs/areas/claims.md, in the slice that builds it.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Insurance and claims manager | the Co-driver button on every Insurance page and on Reports › Insurance | ask; open what Co-driver prepared in the page's own form and save it; save an answer as a timeline note; mark answers Useful or Not useful; start a new conversation. Never sees a cost. |
| Administrator (everyday) | the same on those pages, with the cost of each answer. IT pages keep IT's Co-driver | the same, and Settings › Claude › Co-driver for claims |
| GM | no button for now (**the user's decision Dec 17**: the GM is designed separately) | 403 |
| Emergency administrator, everyone else, applicants, drivers | no button | 403 |

**A conversation has a kind, IT or claims,** fixed by the page of its first question:
- On a page of the other kind, the panel says "This conversation is about H-0012 (IT)" and offers "Ask about C-0041", which starts a new claims conversation.
- On a page with no chip (Admin, Settings), a conversation keeps its kind.
- The kind decides the instructions to Claude and which limit counts.

### Search From Telegram: no Claude (slice 0)
From Telegram and each claim's From Telegram card get a search box. The workspace searches every message the bot kept:
- words in the text, and Claude's English;
- truck, load and report numbers.

It is ordinary search, so nothing is sent to anyone and no authorization is needed. Each result links to its report. Under the results: "Only messages the bot kept. Telegram doesn't let bots read a chat's past messages, so anything not kept can't be found."
- **Who:** every claims role, the GM included. It is ordinary search on a page they already see, unlike Co-driver.
- **What it searches:** Waiting, Possible claims and Done, reports marked Not a claim included, each result labelled with its report's state ("In C-0041", "Not a claim"). Reports of a claim on hold show too: nothing leaves the workspace.
- **Results:** one row per message, with the report, the group, who sent it, when, and Claude's English under the original. Newest first, 50 at a time, with More for the next 50.
- **Searching:** at least 3 characters, or any number; shorter, the line under the box asks for more and nothing is searched. Words match in any case, with Ё and Е as one letter; a number matches anywhere in the text. No match shows an empty state with Clear the search.
- **Kept:** the search words are never kept or logged (they can hold names).

In the chat, Search From Telegram uses the same search. Up to 20 matches then go to Claude for a short summary, masked as M1…M20 (letters linked back by the workspace). With the month's limit used, the matches still show, with "Co-driver's summary is off for this month."

### What Co-driver prepares, and what it never prepares
Everything prepared opens in the page's own form and is saved only by the manager's own Save.

- **Fill in a new claim** from a From Telegram report (slice 1):
  - From Telegram's Start a claim opens New claim from the report, as now, already holding the day, driver, truck and MC.
  - There, Co-driver says what it will fill in, and Fill in the form fills it in place.
  - It may fill only kind, where, what happened, the load number and the broker's claims contact as typed in a message.
  - The duplicate check and the policy-in-force check run as they do now.
- **Fill in details** on an open claim (slice 2):
  - It may change only what happened, where, the load number and the broker's claims contact.
  - A card lists the changes. Open Edit details opens the form with each change marked and what it was; every other action waits, as in edit mode now.
- **A timeline note** from an answer (Save as a note), as section 76.
- **The API keeps only the allowed fields** from Claude's answer and drops any others. These are never prepared, whatever is asked:
  - the amount claimed, the MC, the policy, the driver and the truck;
  - a status change;
  - a driver charge, a payment or a reserve;
  - the litigation hold;
  - linking a Safety driver, unit or incident record, or Ask Safety;
  - removing anything.

  Asked, Co-driver says "I can't prepare that. Use [button] on the page. Nothing was sent."
- **Numbers:**
  - Drivers' messages are sent as the original, masked with numbered marks (maskNumbered: [number 1], [number 2]…). Claude's stored English isn't sent: it was masked without numbers, so its marks can't be put back, and Claude reads Russian and Kyrgyz.
  - The workspace puts back the whole value of the mark Claude names. A mark Claude changed or invented is left empty, never guessed.
  - Beside a number put back, the card and the form show where it came from ("From 'Груз 447655 в порядке', 7:05 AM"), so the manager sees which number it was.
  - A value put back must still pass the form's own checks.
- **Dates are never computed by Claude.** The 49 CFR 370 days stay the Key dates dialog's own suggestion. Answers quote the dates the workspace sends as labelled values ("acknowledge by 2027-01-13").
- **Saved by the manager:** the claim's CREATED or EDITED event, or the note, says "Filled by Co-driver, checked by Dana Brooks". It names only the fields saved as Co-driver filled them; a field the manager changed counts as theirs. The API accepts that mark only with the manager's own answered question about that claim or report.

### In suit or on hold: Co-driver reads nothing (default, confirm)
On a claim In suit or under a litigation hold, Co-driver reads nothing. Sending a litigated claim to an outside service is the attorney's call.
- The chip says "C-0013 is in suit: Co-driver doesn't read it".
- A question there is refused before sending (409, ON_HOLD), and nothing is counted.
- With the chip removed, general questions still work.
- Search never sends a held claim's reports to Claude; the workspace's own search still lists them.
- **Put on hold during a conversation:** the next question in a conversation about that claim is refused before sending (409, ON_HOLD) with "C-0041 was put on hold since this conversation began. Start a new conversation." Its earlier turns are never sent again.

### The chat
It is section 76's floating chat. The parts that change:
- **The page it reads:** a chip shows what it reads, and × removes it:
  - a claim ("Reading C-0041");
  - New claim opened from a report ("Reading R-0131 · the report on this form");
  - Reports › Insurance ("Reading the loss run · Lakeside · 2026").
- **Suggestions:**
  - on a claim: Where does it stand?, What's blocking filing?, Fill in details, Search From Telegram;
  - on New claim from a report: Fill in the form from R-0131.
- **Answers:**
  - they say what was read ("Read the claim and 3 report messages") and how many of today's questions are used ("4 of 60 today");
  - the claims manager never sees a cost (**the user's decision Dec 17**); administrators do.
- **English only** (**the user's decision Dec 17**): answers are in English, and a question in another language is read as it is. Drivers' messages go to Claude in their own language, masked.
- **Size:** 10 questions in a conversation, as IT. When a claim is over the 30,000-character budget, the oldest parts are left out first, in this order: earlier turns, then the oldest timeline events, then the oldest report messages. The claim's labelled values and the question always go, and What Claude read says what was left out.
- **The conversation keeps its page:** as in section 76, the minimised button says "Co-driver · R-0131" on the next page. Another claim offers "Ask about C-0047".
- **On a phone:** the chat is full screen for asking and searching. A prepared card says "Open on a computer to fill in" and has no button, because the claims forms are desktop-first **(default, confirm)**.

### What is sent (per question)
- **Your question,** masked, and this conversation's earlier questions and answers.
- **The claim on the page, as labelled values from its fields:**
  - its kind and status;
  - where it happened, masked;
  - its dates, and the due dates the workspace counts;
  - amounts: claimed, reserve, paid by each payer, the policy's deductible. **Amounts are sent as numbers (default, confirm):** they are business figures, and answers need them.
  - its policy: the kind, the insurer's name, in force yes or no;
  - whether it has the insurer's claim number and an adjuster (yes or no, never the number);
  - what it needs (have, still needed, not needed);
  - its files as tags and kinds, never file names;
  - correspondence as date, direction, the kind of party, what and amount, with any note masked;
  - the timeline as event kinds and dates, with notes masked;
  - the driver charge as decision, reason, told yes or no, and disputed yes or no;
  - the messages of its own From Telegram reports, masked as below.
- **Never Safety's preventability:** a linked Safety accident is sent only as "linked: yes". Preventability is Safety's record.
- **Companies by name, people as placeholders:**
  - the insurer and the broker are sent by name;
  - the driver, dispatcher, the broker's contact, the adjuster, the other party, witnesses and attorneys become [driver], [contact 1], [adjuster] and so on;
  - every value typed in the claim's own party fields is masked as a name, whether or not the workspace knows it;
  - names are put back only on the manager's screen, as a whole value. Claude never adds a title (Mr., Ms.).
- **Free text** (what happened, notes, drivers' messages) is masked with:
  - maskText (emails, numbers of 4 or more digits, codes), with numbered marks for drivers' messages;
  - every name the workspace knows, as section 76 does;
  - a claims pass for VINs (17 characters, letters and digits) and plates (5–8 letters and digits next to a state code, or the words plate, tag or номер).
- **The report on New claim:** its messages in their own language, masked with numbered marks, each sender as a role (the driver, staff, someone else), and times. Photos and videos are sent as counts, with captions masked. Never the pictures.
- **Search summaries:** up to 20 matching messages, masked, each with its report's kind, day and role. Never from a held claim.
- **Never sent as data:**
  - usernames, group names, emails, phone numbers;
  - policy, insurer-claim and load numbers as text (only as numbered marks);
  - SSNs, MVRs, drug and alcohol test results, medical records, ID photos;
  - photos, videos and PDFs;
  - anything from Dispatch, Onboarding, IT or Safety records beyond "linked: yes".
- **The honest limit:** a name or an injury written in a message by someone the workspace doesn't know can still be in the text, as in section 61. What Claude read shows exactly what was sent, and Settings says so.

### States
The same states as section 76: closed, open, thinking (Stop, up to 60 seconds), answered, and couldn't answer. Added here:
- **Prepared:** a card with what will be filled in and where each value came from, and one button.
- **Held:** the chip says Co-driver doesn't read the claim.
- **Now on hold:** the claim was put on hold during the conversation; New conversation.
- **Searched:** the matches, linked.
- **Nothing to fill in from:** the report has only photos, a voice message or a word. No call is made and nothing is counted: "R-0131 has no words to fill in from. Fill in the form yourself."
- **Another kind:** "This conversation is about H-0012 (IT)", with Ask about C-0041.

### Refused, and why
- **Section 76's refusals,** with the claims limits and wording: off, not connected, the month's limit, your daily limit, 20 questions in 15 minutes, the 11th question ("Start a new conversation"), a password.
- **Asked to prepare a field outside the list, or a status, charge, payment, reserve, hold, link or removal:** "I can't prepare that. Use Change status on the page." No call is made.
- **A claim in suit or on hold:** refused before sending (409, ON_HOLD); nothing is counted. The same for a conversation whose claim was put on hold after it began.
- **Filling in a new claim from a report already taken into a claim, or marked Not a claim:** "R-0127 is already in C-0041", with a link, or "A report marked Not a claim can't start one".
- **The claim changed** (its version moved) between the answer and Open: the form opens with the claim as it is now, filling only fields nobody changed since, under a banner: "C-0041 changed since Co-driver read it. Check each field."
- **A report removed by Keeping records** while the conversation is open: "R-0131 is no longer kept", and nothing is sent.
- **A role changed mid-conversation:** sessions are revoked, so the panel closes with the page.
- **A "Filled by Co-driver" mark** sent without the manager's own answered question about that claim or report: refused (400).
- **An older API:** it answers 404 on the new routes and fields, and the web shows no button.

### Kept, and never kept
- **Kept:** one co_driver_uses row per question, as in section 76: who, when, the conversation's kind, the page kind (CLAIM, NEW_CLAIM, LOSS_RUN, CLAIMS_HOME, NONE), the claim or report, the outcome, Useful, the cost (shown only to administrators), and whether something prepared was saved (yes or no). Kept 13 months.
- **Saved by the manager:** what they save in the form, with "Filled by Co-driver, checked by …" on the timeline.
- **Never kept:** the conversation (it lives only in the browser tab), the masked text sent, answers not saved, and drafts.
- **Anthropic:** the same terms as section 76, shown in Settings › Claude.

### Messages and alerts
None. Co-driver sends nothing to Telegram, email or the bell, never writes in a group, and never writes to a driver, broker or insurer.

### Settings › Claude › Claims (administrators)
A new row, **Co-driver for claims**, off to start. Its "What is sent to Anthropic" says what this sheet says: companies by name and people as placeholders, notes and messages masked (VINs and plates too), nothing from a claim on hold, and the honest limit. It has its own:
- monthly limit (**400 questions, default, confirm**);
- daily limit for each person (**60, default, confirm**);
- this month's use, failures, cost and Useful counts.

Every call to Claude counts as one use. A search with no matches makes no call. It is apart from IT's Co-driver limits (**the user's decision Dec 17**).

### Migration and rollback
- **Slice 0:** none (search reads what From Telegram keeps).
- **Slice 1:**
  - claude_settings gains claimsCoDriverOn, claimsCoDriverLimit, claimsCoDriverDaily and claimsCoDriverVersion;
  - claude_usage gains claimsCoDriver and claimsCoDriverFailed;
  - co_driver_uses gains kind, claimId, reportId and prepared (ON DELETE SET NULL), and the new page kinds;
  - claim_events gains fromCoDriver.
- **Slice 2** adds nothing more.

All additive. The rollback refuses once a claims question was recorded, a setting changed or a change from Co-driver was saved.

### During the deploy
The API goes first. An older API answers 404 to search and sends no claimsCoDriver in auth/me, so the web shows no search box and no button. An older web never calls the new routes. No quiet time is needed.

### Live demo
demo/insurance.ts adds:
- R-0131, a Russian message with Claude's English, 4 photos, Truck 412 · Aidar Saliev;
- C-0041 (cargo) with Summit Logistics and its claims contact Ana Reyes;
- R-0127's three messages about the seal.

It answers with fixed fictional answers:
- the search for "seal";
- Fill in the form on New claim from R-0131;
- Where does it stand? on C-0041;
- Fill in details on C-0041;
- the held chip on C-0013.

The demo never calls Claude. The button shows for the Claims manager and the administrator in the switcher.

### Not included
- The GM (designed separately).
- Russian or Kyrgyz answers.
- Reading photos, videos or PDFs (this needs its own authorization).
- Photo tags (they would be guesses: Claude never sees the photos).
- Key dates from Claude (the dialog already counts them).
- Patterns by driver or truck, and Safety's preventability.
- Sending anything to anyone.
- Recommending whether or how much to charge a driver.
- Searching Telegram history the bot never kept, or keeping more group messages.
- Legal advice.

### Later, only if slices 1 and 2 are used (default, confirm)
These wait for the first 30 days of use: fewer than 5 uses a month means they aren't built. Each is drawn here to show the idea:
- **Letter drafts** in English, with names put back and Add correspondence filled in as Sent. The instructions never admit fault, accept liability, promise or offer an amount, or comment on the driver. A draft to a driver is factual only. Under every draft: "Check before sending: it must not admit fault or promise payment."
- **Your plan for today** on Claims, written only when the manager presses Write my plan. Claims are sent as Claim 1, 2…, waiting reports as a count only, and the plan has 20 an hour per person.
- **Any patterns?** on the loss run, grouped by kind, MC, broker, month and place only, never by driver or truck.

Before slice 1, read section 76's own use in Settings › Claude (questions, Useful marks). If IT's Co-driver is little used, that is a signal for claims too.

### Slices
0. **Search From Telegram, no Claude** (1–2 days): the search box on From Telegram and on a claim's From Telegram card (CdClaimsTgSearchScreen, CdClaimsTgSearchNoneScreen, CdClaimsTgSearchPhoneScreen).
1. **Fill in a new claim** (3 days):
   - the claims masking pass;
   - numbered marks and where each number came from;
   - Fill in the form on New claim from a report;
   - the setting, limits, co_driver_uses, the conversation kind;
   - What Claude read;
   - the held refusal.
   If slice 1 runs over, split it: the masking pass and its tests first (nothing to see, no switch), then the rest.
2. **On a claim** (2 days): the claim chip, Where does it stand?, Fill in details, Search's summary, Save as a note.
