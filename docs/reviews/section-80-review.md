# Review: section 80, Co-driver for claims (design of Dec 17, 2026)

Review only. Nothing in the design or the code was changed. The review covers:
- the rules sheet, `docs/workflow/sheets/section-80-co-driver-claims.md`;
- the 18 screens in `docs/co-driver-claims/pages91.cjs`, both on `origin/claude/codriver-claims-design` (392ddff);
- the sheet and screens checked against AGENTS.md (Scope, Workflow), `docs/workflow/design-review.md`, `docs/workflow/rules-sheet.md`, `docs/areas/it.md` (IT guides and Co-driver), `docs/areas/claims.md` and `docs/worth-review.md` (on `claude/worth-review-61a844`).

**Recommendation: approve with changes, as a smaller first slice.** The core rule is sound: Co-driver prepares, and a person saves in the page's own form. The design shows the prepared fields and the old values clearly. Before it is approved:
- the privacy promises in "Never sent" must be something the masking can actually keep;
- held claims must send nothing;
- the fields Co-driver may prepare need a fixed list;
- slice 1 should be cut down to what earns its keep for one claims manager, given the worth review.

The changes to make before approval are listed at the end.

---

## Critical

None. No path lets Claude save, file, close, charge or send anything by itself. Every write is a person's Save, in the page's own form or on the chat's Save as a note.

## Important

### I-1. "Never sent" promises things maskText cannot keep (privacy)
**Rule:** What is sent › Never sent, and "Free text … is masked with maskText, plus every name the workspace knows".

"Never sent" lists plates and VINs, medical details and names. But the free text that goes to Claude is the claim's "What happened", its notes, correspondence notes and drivers' Telegram messages, and that text can hold:
- **plates and VINs:** maskText masks runs of 4 or more digits. "TX 7KR 221" or a VIN such as `1FUJGLDR5CLBP8834` keeps most of its letters and short digit runs;
- **names of people the workspace doesn't know:** the other driver in an accident, a witness, the receiver's staff, an attorney named in a message. "Every name the workspace knows" can't catch them;
- **injuries:** an auto liability "What happened" often says who was hurt and how. Nothing masks words.

Section 76 has the same limits, but IT text rarely holds them. Claims text holds them every day.

**Change:**
1. Add a claims masking pass before slice 1:
   - VINs: 17 characters from `[A-HJ-NPR-Z0-9]` with at least one letter and one digit;
   - plates: a token mixing letters and digits, 5 to 8 long, next to a state code or the word plate, tag or номер;
   - every value typed in the claim's own party fields (other party, adjuster, broker contact, attorney) as [name], whether or not the workspace knows them.
2. Reword "Never sent" to what is true: "Never sent as data: …. Free text is masked for numbers, emails, VINs, plates and every name on the claim or known to the workspace. A name or an injury written in a message by someone the workspace doesn't know can still be in it, as in section 61." What Claude read already shows what was sent, so the manager can see this.
3. Add one example of each to the staging test list.

### I-2. A claim in suit or on hold should send nothing (privacy, legal)
**Rule:** "In suit or on hold (default, confirm)". **Screen:** CdClaimsHeldScreen.

On a held claim the design still sends the whole claim, its notes and the driver's messages to Anthropic to answer "Where does it stand?". It only blocks drafts. The banner itself tells the manager to talk to the attorney before writing anything. Sending a litigated claim's file to an outside service is a decision for the attorney. The answer adds little, because the attorney drives a claim in suit.

**Change:** on a claim In suit or on a litigation hold, Co-driver reads nothing:
- the chip shows "C-0013 is in suit: Co-driver doesn't read it";
- every question is refused before sending (409, reason ON_HOLD) and nothing is counted;
- general questions with the chip removed still work;
- the same goes for Search: a held claim's reports are left out of the matches sent;
- in Patterns, a held claim counts as a row (kind, month, amounts, status) but its free text is never sent.

Change CdClaimsHeldScreen to match, and record it as the user's decision (it is no longer a default).

### I-3. Fill in details needs a fixed list of fields (safety of actions)
**Rule:** "Fill in details on an open claim. A card lists the changes." **Screen:** CdClaimsFillScreen.

The sheet says what Co-driver never prepares (status, money, hold, links, removals). It doesn't say which details fields it may prepare. Kind, MC, policy, the amount claimed, the broker and the load are all details fields:
- changing the kind changes the evidence list;
- changing the MC or the policy reruns the in-force check;
- on a filed claim, the filed-gaps rule refuses some edits.

A Telegram message that says "the claim is 20,000" or "it was the other MC" should not be able to turn into a prepared change to money or the MC.

**Change:** add to the sheet "Co-driver may prepare only: what happened, where, the load number, the broker's claims contact (as typed in a message), and on New claim also the kind." The API takes the prepared fields from the answer and drops any others. The web opens Edit details only with those fields marked. The amount claimed, MC, policy, driver and truck are never prepared. Change "What happened" on CdClaimsFillScreen: no change in substance, but say the list on the card.

### I-4. Numbers put back must come from numbered masking of the original, and Claude must not pick among them unchecked (safety of actions, privacy)
**Rule:** "Numbers Claude saw as [number 1] are put back by the workspace", and "For drivers' messages, Claude reads the English From Telegram already has". **Screens:** CdClaimsStartScreen, CdClaimsFormScreen (Load number).

There are two problems.
- **The stored English has no numbers to put back.** Section 66's English was made from maskText's unnumbered masking, so its numbers are plain [number], with nothing to put back. A load number can only come back from the original message masked with numbered marks, as section 76's drafts do with maskNumbered. Today Ask in section 76 doesn't use maskNumbered at all.
- **Claude can choose the wrong number.** A driver's message often holds a load number, a phone number and a trailer number, each now [number n]. A Load number filled from the wrong mark looks right on the form.

**Change:**
- Send drivers' messages masked with maskNumbered (the original, plus Claude's English as a second line for reading), so that marks can be put back.
- Next to a number that was put back, the prepared card and the form show the words around it in the message: "From 'Груз 447655 в порядке', 7:05 AM". The manager can then see which number it was.
- Check that a load number that was put back passes the form's own validation.
- Add to the sheet: "A mark Claude changed or invented is left empty, never guessed."

### I-5. Key dates should be counted by the workspace, not by Claude (safety of actions, duplication)
**Rule:** "Key dates. The dialog opens filled in. For cargo it fills the 30 and 120 days of 49 CFR 370". **Screens:** CdClaimsDatesScreen, CdClaimsStandScreen.

claims.md (Key dates) says the page already offers 49 CFR 370's 30 and 120 days from the received date, as a suggestion, without Claude. Having Claude fill the same dates:
- duplicates a rule that already exists;
- brings in arithmetic errors that look right.

"Where does it stand?" also states the dates (Jan 13, Apr 13) in Claude's own words. They are right on the screen, but nothing checks them.

**Change:**
- Drop Key dates from slice 2. The existing suggestion stays the only source.
- In "Where does it stand?", send the workspace's computed due dates as labelled values ("acknowledge by 2027-01-13 (49 CFR 370.5)"), and tell Claude to quote them, never to compute dates.

### I-6. The slices are too large, and the feature runs against the worth review (value vs maintenance)
**Rule:** Slices.

The worth review, `docs/worth-review.md` on `claude/worth-review-61a844` (Dec 15), recommends:
- a 2-week feature freeze with "no new Claude, Google or Telegram uses";
- "Stop" for more Claude uses on the claims Telegram add-ons;
- stopping section 76 after slice 1, because one IT person already has Claude.

The user went on and built all five slices of section 76 (on main Dec 16), so the freeze was not taken. Section 80 would still be the 7th authorized Claude use. It would add:
- a second set of limits, settings and usage columns;
- four page kinds and a new event flag;
- a new masking pass (I-1, I-4);
- a new demo set.

All of it goes into the insurance and updates modules, the two with the most churn since Dec 1 (49 and 79 commits). It serves one person, the claims manager. And slice 1 alone is chat, search, fill in a new claim, fill in details, note, the held state and settings: "3 days" is not realistic, given the masking work it needs.

The most valuable part needs no Claude at all. **Search From Telegram is done by the workspace** (the sheet says so), and From Telegram has no search today. A plain search box on From Telegram, by words and truck, load and report numbers, would:
- answer "did the driver ever send the seal number?" for free;
- send nothing to anyone;
- need no authorization.

**Change:** cut the build as follows.
- **Slice 0, no Claude:** a search box on From Telegram (and on the claim page's reports), with the same "only messages the bot kept" note. This is ordinary search; it fits even inside a freeze as a fix to daily work.
- **Slice 1 (Claude):** on New claim from a report only, the Fill in the form card (I-3, I-4), plus the setting, limits, co_driver_uses and What Claude read. This is where Co-driver saves real typing.
- **Slice 2 (Claude):** the claim chip with "Where does it stand?" and Fill in details.
- **Later, only if the first 30 days show use** (the worth review's rule: fewer than 5 uses a month means Hide): letter drafts with Add correspondence, then the morning plan and patterns. Drop photo tags (see M-3).

Before slice 1, read section 76's own numbers in Settings › Claude (questions, Useful marks) once it has been on main for a few weeks. If IT's Co-driver is little used, that is a signal for claims too.

### I-7. Which Co-driver an administrator gets is unclear (flow)
**Rule:** Who can see: "IT pages keep IT's Co-driver: one button, and the page decides which it reads and which limit it uses"; and "The conversation keeps its page".

An administrator with an IT conversation about H-0012 opens C-0041. Because the conversation keeps its page, the button says "Co-driver · H-0012". The sheet doesn't say:
- whether a question there counts against IT's limit or claims';
- whether the claims system prompt (letters, 49 CFR 370) or IT's is used.

**Change:** add a rule. A conversation has a kind, IT or claims, fixed at its first question by the page it began on. On a page of the other kind, the panel shows "This conversation is about H-0012 (IT)" and offers "Ask about C-0041", which starts a new claims conversation, the same pattern as "Another claim". On a page with no chip (Admin, Settings), the conversation keeps its kind. Draw this as a state on CdClaimsStatesScreen.

### I-8. Patterns per driver and truck edge into judging people (privacy, scope)
**Rule:** Patterns (slice 3). **Screen:** CdClaimsPatternsScreen ("Truck 207 in 3 accidents since August … 2 of them preventable").

The sheet lists "Recommending whether or how much to charge a driver" under Not included, and the screen adds "this alone is no reason to charge or let anyone go". Still, a pattern ranked by driver or truck, with Safety's preventability, is a per-driver judgement made by an outside AI. Section 55 already sets the rule that language never counts against a driver.

**Change:** if slice 3 is kept, patterns group by kind, MC, broker, month and place only, never by driver or truck. Preventability is sent only as a count per group. "Truck 207 in 3 accidents" is something Reports or Safety can show without Claude. Also remove "a linked Safety accident as kind, day and preventable" from what is sent for a single claim, unless the manager asks about it. It is Safety's record, and nothing in the claims answers on the screens uses it.

## Moderate

### M-1. A letter draft shows a name Claude could not have known
**Screen:** CdClaimsDraftScreen, "Dear Ms. Reyes,".

Claude saw [contact 1], so it can't know the surname or the honorific. The workspace puts back the whole value, which would give "Dear Ana Reyes,". Drawn as it is, the screen suggests either that the surname was sent or that Claude guessed a gender.

**Change:** draw "Dear Ana Reyes,". Add a rule: a mark is put back as its whole value, and Claude never adds a title (Mr., Ms.) to a mark.

### M-2. Letter drafts need a liability guard
**Rule:** Slice 2, letters to the broker, insurer and driver.

A friendly draft can admit fault ("we regret the damage our driver caused"), promise payment, or quote a figure. The manager might copy it as it is. This also matters if a driver's message tries to steer the wording.

**Change:** add to the sheet:
- the system prompt never admits fault, accepts liability, promises or offers an amount, or comments on the driver;
- a draft to a driver is factual only;
- under every draft: "Check before sending: it must not admit fault or promise payment."

### M-3. Photo tags from captions are guesses
**Rule:** Photo tags. **Screen:** CdClaimsFormScreen ("4 suggested: Damage").

Claude never sees the photos (rightly), so "Damage" on all four photos is a guess from one caption. Even unticked, it adds a mark to check and code to keep, for little gain.

**Change:** drop photo tags from section 80. Slice 2 can be one item smaller.

### M-4. Conversation size: 15 against IT's 10, with no fit order stated
**Rule:** Size, "up to 15 questions"; the refusals ("the 16th question").

Section 76 refuses the 11th question. A different number on each side means two constants and two states to test. Because of the 30,000-character budget (fitContent), turns past 10 mostly drop earlier ones anyway.

**Change:**
- keep 10, as IT; the letter's few rounds fit within it;
- add to the sheet what is left out first when a claim is over the budget: earlier turns, then the oldest timeline events, then the oldest report messages; the claim's labelled values and the question always go;
- say so in What Claude read, as section 76 does.

### M-5. Limits for the plan, patterns and search aren't stated
**Rule:** Settings › Claude › Claims.

The sheet doesn't say:
- whether a search with matches, the morning plan and patterns each count as one of the 400 a month and 60 a day;
- whether they have their own per-hour cap (IT's plan has 20 an hour);
- what happens to a Search when the month is full (the workspace's search could still show the matches without Claude's summary).

**Change:**
- every Claude call counts as one use;
- Search with the month full shows the matches with "Co-driver's summary is off for this month", so it is never a dead end;
- the plan has 20 an hour per person, as IT.

### M-6. Fill in the form with nothing to read
**States.** No state is drawn for a report that has only photos, a voice message or a single "accident" word. The card would have nothing to fill.

**Change:** add a state with no call to Claude: "R-0131 has no words to fill in from. Fill in the form yourself." Nothing is counted.

### M-7. Phone: the Prepared card on a phone is ambiguous
**Rule:** "On a phone … A Prepared card's button opens the same form, which is filled in at a computer as today (default, confirm)". **Screens:** CdClaimsPhoneScreen, CdClaimsPhoneSearchScreen.

It isn't clear whether "Open New claim" on a phone opens the filled form or tells the manager to use a computer. There is no phone screen for:
- the Prepared card;
- the held state;
- a limit state.

**Change:** decide one way. The recommendation is that on a phone the card says "Open on a computer to fill in" and has no button, because the claims forms are desktop-first. Draw the Prepared card and the held state at 390px.

### M-8. No cost on the claims manager's screens (the user's decision, Dec 17)
**Screens:** CdClaimsStandScreen, CdClaimsSearchScreen, CdClaimsStartScreen, CdClaimsFillScreen, CdClaimsDraftScreen, CdClaimsHeldScreen, CdClaimsPlanScreen, CdClaimsPatternsScreen, CdClaimsPhoneScreen, CdClaimsPhoneSearchScreen, CdClaimsStatesScreen ("No matches … so this cost nothing").

The user decided on Dec 17 that what a question costs is shown only to administrators. The claims manager sees no dollar amounts in the chat.

**Change:**
- Remove "about $0.0x" from every answer's line and from the plan card. Keep what it read ("Read the claim, 3 report messages and the policy").
- No matches says "Nothing was sent to Claude."
- Keep the "4 of 60 today" count, so the manager knows the daily limit.
- Cost stays in Settings › Claude, for administrators only.
- Add the rule to the sheet's chat section. If an administrator asks on a claims page, the cost may still show for them.

## Minor

- **m-1. Screen widths.** The design review asks for each screen at 1920, 1366 and 390. The screens are drawn at 1440 (one at 1366) and 390, and none at 1920. Check the 470px chat gap (paddingRight: 470) at 1366: the claim's cards narrow to about 650px.
- **m-2. Accessibility of the Ask / Search switch.** MODE draws it as two `span role=button aria-pressed`, and the chip's × as a `span role=button`. Build them as real `button`s, or as a two-option radio group with arrow keys, so Enter, Space and focus work. Everything else (labelled icon buttons, "From Co-driver" as icon plus text, "Was:" in text, the held banner with icon and words) doesn't rely on colour alone.
- **m-3. Kind as an Input on the filled form.** CdClaimsStartScreen draws Kind as a Select, and CdClaimsFormScreen as an Input. The built form keeps the page's own Select; correct the screen.
- **m-4. The Settings screen shows the switch on.** The sheet says "off to start". The screen shows a month in use, which is fine, but add a note on the screen so nobody builds it on by default.
- **m-5. The insurer's name is sent, the broker's is not.** What Claude read sends "Prairie Insurance" in plain text, and the broker as [broker]. Both are companies, not people. Either is defensible, but state the rule in the sheet: "companies (insurer, broker) are sent by name; people are placeholders". Or mask both, consistently.
- **m-6. Saving from a prepared answer must be tied to that answer.** As in section 76's note, a "Filled by Co-driver" mark on a CREATED or EDITED event should be accepted only with the asker's own answered useId for that claim or report. Otherwise a client can stamp the mark on anything. Add it to the sheet's Refused list.
- **m-7. Rules sheet gaps from the template:**
  - **Refused** is missing: a report deleted by Keeping records while the conversation is open; a person whose role changed mid-conversation (sessions are revoked, so say the panel closes); an older API answering 404 on the new query fields.
  - **Live demo** doesn't name the records it adds to demo/insurance.ts (R-0131 with a Russian message, C-0041's broker contact).
  - **AGENTS.md:** the AI line is already one very long sentence. Ask the build to add section 80 as its own short line, pointing to docs/areas/claims.md, rather than extending that sentence.

---

## Angle by angle, in short

1. **Flow and structure:** it fits the manager's day where it saves typing: a new claim from a report, filling details from the driver's words. "Where does it stand?" mostly repeats what the claim page's What it needs and Key dates cards already say. It is consistent with section 76 (chip, What Claude read, Save as a note, Ask about…). The gaps are the IT and claims switch (I-7) and the phone card (M-7).
2. **Privacy:** good structure (labelled values, placeholders, no files, nothing kept). But the "Never sent" list overpromises for free text (I-1), held claims shouldn't be read at all (I-2), numbers need numbered masking (I-4), and Safety's preventability doesn't belong (I-8).
3. **Safety of actions:** no path to an automatic save, status change or charge, and injected text can't act. The marks "From Co-driver", "Was:" and the save bar count make a wrong suggestion easy to spot. It needs a fixed field list (I-3), visible number sources (I-4), dates from the workspace (I-5) and a liability guard on letters (M-2).
4. **Cost and limits:** about $0.05 a question at Opus 5.5's prices within the 30,000-character budget. 400 a month is at most about $40 a month, which is cheap. The limits are separate from IT's, as the user decided. What counts as a use, and the Search fallback when full, are still to be stated (M-5).
5. **Value vs maintenance:** the biggest maintenance cost for the smallest audience. Build search without Claude first, then Fill in the form; defer the rest until use shows it is worth it (I-6).
6. **Rules sheet:** it follows the template well: roles, refusals, kept and never kept, migration, deploy overlap, demo, not included, slices. The gaps are in m-7, M-4 and M-5, and the slice sizes are in I-6.
7. **Screens:** clear and consistent. They are missing a 1920 check, the phone Prepared and held states, and the nothing-to-read state, and they have a few accessibility fixes (m-1 to m-3, M-6, M-7).

## Changes to make before approval

1. Add the claims masking pass (VINs, plates, the claim's own party names) and reword "Never sent" to what is true (I-1).
2. Read nothing on a claim in suit or on hold (I-2).
3. A fixed list of fields Co-driver may prepare; never money, MC, policy, driver or truck (I-3).
4. Numbered masking of the original messages, with the source of each number shown next to it (I-4).
5. Key dates from the workspace only, and Claude quotes the dates it is given (I-5).
6. Re-cut the slices: search without Claude first, then Fill in the form on a new claim; letters, plan and patterns only after 30 days of use (I-6).
7. Fix a conversation's kind for administrators (I-7).
8. Patterns without drivers or trucks, and no Safety preventability per claim (I-8), if slice 3 stays at all.
9. Fix the moderate items on the screens and in the sheet: M-1 to M-8 (M-8: no cost shown to the claims manager, the user's decision).

## Judgement calls for the user

- **Hold or start small:** Hold the Claude parts entirely and build only the search (the worth review's freeze), **or** approve slice 1 as "Fill in the form on a new claim" only. Recommended: search now, and Fill in the form after section 76 shows some use.
- **Amounts as numbers:** fine as the default. They are business figures, not personal data, and answers need them.
- **The GM:** left out, as decided. No change.

---

# Second pass: the revised design (659b7af, Dec 17)

The design session folded the review into the sheet and the screens. This pass checks each first-pass finding against 659b7af, then looks at what is new. The preview index already shows the revised screens: Dates is gone, and Phone Prepared and Phone Held are added.

**Recommendation now: approve, with the small changes below.** None of them needs a hold. The first one needs a screen before slice 0 is built.

## The first-pass findings

| Finding | Now |
|---|---|
| I-1 masking promises | **Fixed.** A claims pass for VINs and plates, the claim's own party fields masked as names, and "The honest limit" written into the sheet and into What Claude read. The Settings row still overpromises (see S-3). |
| I-2 held claims | **Fixed.** Nothing is read or counted (409 ON_HOLD), the chip says so, Search leaves held claims out, and there is a phone screen. |
| I-3 field list | **Fixed.** Only kind (on a new claim), where, what happened, the load and the broker's contact. The API drops other fields. |
| I-4 numbers | **Fixed**, with one build question (S-2). |
| I-5 key dates | **Fixed.** The Dates screen is removed, and the workspace sends the due dates for Claude to quote. |
| I-6 slices | **Fixed.** Slice 0 is search with no Claude, slice 1 is Fill in the form, slice 2 is on a claim. Letters, plan and patterns wait for 30 days of use, and the sheet says to check section 76's use first. |
| I-7 conversation kind | **Fixed.** It is a rule and a state. |
| I-8 patterns | **Fixed.** Patterns never group by driver or truck. Only "linked: yes" is sent for Safety. |
| M-1 "Ms. Reyes" | **Fixed.** "Dear Ana Reyes", and the rule is in the sheet. |
| M-2 liability | **Fixed.** The instructions and the check line are under the draft. |
| M-3 photo tags | **Fixed.** Removed and listed under Not included. One stale subtitle is left (S-4). |
| M-4 size | **Fixed.** 10 questions, and the order for leaving parts out is stated. |
| M-5 what counts | **Fixed.** Every call is one use, and search still works with the month full. |
| M-6 nothing to fill in | **Fixed.** It is a state, with no call. |
| M-7 phone | **Fixed.** The Prepared card on a phone has no button, and there is a phone held screen. |
| M-8 no cost for the claims manager | **Fixed.** No cost is shown in any chat screen. Settings keeps it for administrators. |
| m-2 accessibility | **Fixed.** The Ask / Search switch and the chip's × are real buttons. |
| m-3 Kind | **Fixed.** Kind is a Select on the filled form. |
| m-5 companies | **Fixed.** Companies are sent by name, people as placeholders, in the sheet and in What Claude read. |
| m-6 the mark needs a use | **Fixed.** A "Filled by Co-driver" mark is refused with 400 without the manager's own answered question. |
| m-7 sheet gaps | **Fixed.** Report removed, role changed, older API and the demo records are covered. AGENTS.md gets section 80 as its own line. |
| m-1 1920 check | Still to do when the screens are shown. The design review asks for 1920, 1366 and 390. |

## What is left

### S-1. Slice 0 has no screen and few rules (moderate)
The search box on From Telegram is now the first thing to build, but it is only described, not drawn. Under design-first it needs its screen, and the sheet needs these rules:
- **Who:** every claims role, the GM included. It is ordinary search on a page the GM already sees, which is different from Co-driver's GM decision.
- **Results:** how many show, in what order (newest first), and More or pages. Whether reports marked Not a claim and possible claims are included, and labelled.
- **Limits:** the shortest search (for example 3 characters or one number), and a search that matches nothing.
- **Kept:** search words are never kept or logged, because they can hold names.

**Change:** draw "From Telegram with a search", on desktop, on a phone and with no matches, and add the four rules to the sheet's slice 0 part.

### S-2. Claude's stored English has no numbered marks (moderate, build)
What Claude read shows "English: … load [number 1]". Section 66's English was made from maskText's unnumbered masking, so it holds plain [number]. Matching those to the original's marks by their order is fragile.

**Change:** add to the sheet: "Claude's English is sent only when its plain [number] marks equal the original's numbered marks in count. Its marks are then numbered in the same order. Otherwise only the masked original is sent." Or, more simply, send only the original, masked with numbered marks. Claude reads Russian and Kyrgyz.

### S-3. Settings › Claude still says the old things (minor)
The new row's "What is sent to Anthropic" still says:
- "Names as [driver], [broker], [adjuster]", but brokers are now sent by name;
- "Never … plates, VINs", without the honest limit.

**Change:** use the sheet's words: "companies by name, people as placeholders", and "a name or injury written by someone the workspace doesn't know can still be in a message".

### S-4. Leftovers in the screens' source (minor)
- The subtitle of CdClaimsFormScreen still says "photo tags suggested, never ticked".
- The DATES constant is still defined, though no screen uses it.
- On CdClaimsHeldScreen the reply says "The Key dates card says the answer to the suit is due Dec 19". The refusal comes from the workspace, not Claude. Quoting the claim there blurs "Co-driver doesn't read it". Drop the date.

### S-5. A claim put on hold during a conversation (minor)
A conversation about C-0041 holds its earlier answers, and those are re-sent with every question. If C-0041 goes on hold while that conversation is open, the next question would still send the earlier turns.

**Change:** a question in a conversation whose claim is now held or in suit is refused, with "C-0041 is now on hold. Start a new conversation." The earlier turns are never sent again.

### S-6. Slice 1 is still full (judgement)
In 3 days, slice 1 holds:
- the claims masking pass, with its tests;
- numbered marks and where each number came from;
- Fill in the form;
- the setting, limits and migration;
- the conversation kind;
- What Claude read;
- the held refusal.

It can work. If it runs over, split it: the masking pass and its tests first (nothing to see, no switch), then the rest.

## Fixed (68af4ac, Dec 17, at the user's request)
S-1 to S-5 are fixed on `claude/codriver-claims-design`:
- **S-1:** slice 0 is drawn (CdClaimsTgSearchScreen, CdClaimsTgSearchNoneScreen and CdClaimsTgSearchPhoneScreen), and its rules are in the sheet.
- **S-2:** drivers' messages go to Claude as the masked original only.
- **S-3:** the Settings row uses the sheet's words.
- **S-4:** the leftovers are removed.
- **S-5:** a claim put on hold during a conversation now has a rule and a state.

S-6 is noted in the slices as a split to use if slice 1 runs over. The 1920px check (m-1) is still for the showing.
