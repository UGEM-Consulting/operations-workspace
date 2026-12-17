# Review: section 81, Co-driver for IT, part 2 (design of Dec 17, 2026)

Review only. Nothing in the design or the code was changed. The review covers:
- the rules sheet, `docs/workflow/sheets/section-81-co-driver-part-2.md`;
- the 12 screens in `docs/co-driver/pages92-section-81.cjs`, both on `origin/claude/co-driver-part2-design` (698bad8), looked at in the preview at 1366 and 1920px and in a 390px frame (light);
- the sheet and screens checked against AGENTS.md (Scope, Workflow), `docs/workflow/design-review.md`, `docs/areas/it.md` (IT guides and Co-driver), section 76's sheet, section 78 (Settings) and the Co-driver code on `origin/dev` (8e47104). That code already has the fixes from the first outside review (a201586): the question is always kept, Cyrillic names are masked, similar tickets are ranked by their words, and the real cost is recorded.

**Recommendation: approve parts 1 to 5 (slices 1 to 3) with the small changes below. Approve part 6 (reply drafts) only with I-1. Simplify part 7 (I-4). Hold part 8 (staff) until I-3 is settled.** The design keeps section 76's core rule: Co-driver suggests and a person acts. Nothing is sent or changed by itself, and every new use of Claude has its own switch, off to start.

---

## Critical

None. No path lets Claude send a message, change an account or save a guide as checked by itself. Draft a reply fills the box, Save as a guide saves Not checked, Check now only reads, and Send to IT is the staff member's own press.

## Important

### I-1. A reply draft says IT did things IT hasn't done (part 6)
**Rule:** "Draft a reply writes what IT could send the asker", from "Claude's own answer" and the asker's last 3 messages. **Screen:** CoDriver2ReplyScreen.

The draft is written from Co-driver's answer, which is a list of suggestions. The screen's own example shows the risk. Co-driver suggested "Reactivate it, then ask him to turn on 2-step". The draft tells Aziz "Я его восстановил" ("I restored it") and "я пришлю инструкцию" ("I'll send you instructions"). Neither is true yet. The draft is in Russian, so IT, who reads it as a translation at best, can easily miss a false claim. It then goes out under IT's name. On a team ticket, the whole team group reads it.

**Change:**
1. Say in the rules that a draft never says an action was done or will be done unless IT's own messages or notes on the ticket say so. Otherwise it says what IT is checking and what the person should do.
2. Send IT's own messages and internal notes on this ticket (masked, as section 76 already sends them for an answer) with the draft. Then "Called Jordan, unlocked" can become "I've unlocked it". This sends nothing that section 76 doesn't already send.
3. A reply in a department or team group shouldn't spell out account security details (suspended, 2-step off) beyond what the asker wrote. The draft stays general there ("your account is blocked; I'm fixing it"). In a private chat it may say more.
4. Change the example on CoDriverReplyScreen to match. For example: "Азиз, ваш аккаунт Google заблокирован. Я сейчас проверяю и напишу, когда можно будет войти." ("Aziz, your Google account is blocked. I'm checking it now and will write when you can sign in.")
5. Add a staging test: a draft before IT has done anything must not claim an action.

### I-2. The Quick against Careful figures don't measure what they claim (part 5)
**Rule:** "Is Claude helping? shows Useful and Not useful by Quick and Careful … That is the effort test, with no extra setup." **Screen:** CoDriver2HelpingScreen ("Careful (asked again) · 92%").

With Thinking left on Quick, the Careful answers are all "Ask again, more carefully". Those are the hard questions, where the first answer already failed. They are also marked after IT has seen two answers. Comparing them with every Quick answer says nothing about whether Careful is better. 92% against 84% could easily be the other way round in truth.

**Change:**
- The effort test is the Thinking setting itself. Run 2 weeks on Quick and 2 weeks on Careful, or alternate question by question, and compare only first answers.
- Show "Asked again, more carefully" as its own line ("helped in 9 of 14"), not as Careful.
- Change the screen's table to the two settings over the periods they ran, and take "That is the effort test, with no extra setup" out of the sheet.

### I-3. Staff Co-driver: answers with no guide, replies with nowhere to go, and who it serves (part 8)
**Rule:** part 8, "Messages and alerts". **Screens:** CoDriver2StaffScreen, CoDriver2StaffPhoneScreen.

1. **No matching staff guide isn't covered.** The sheet says answers come "from IT's checked staff guides", but not what happens when none matches. The screen shows exactly that case. "it asks for a code I don't have" gets an answer that no guide gave. Without a guide, Claude answers from general knowledge about Google or RingCentral. That can contradict how the company does things, and staff will take it as IT's word.

   **Change:** when no checked staff guide matches, don't call Claude. Show "IT hasn't written a guide for this yet" with Send to IT. That costs nothing, can't be wrong, and tells IT which guides to write next. If you prefer general answers, they should say so plainly ("Not from an IT guide: general advice") and be approved as such.
2. **The reply path contradicts itself.** Part 8 says IT's reply goes by Telegram if it's linked, and otherwise "IT calls or emails them". "Messages and alerts" says the replies reach them "as for any request made by IT for them". A request IT adds by hand is quiet (`chatKind NONE`) and its replies go nowhere. Staff have no page to see them on.

   **Change:** pick one and use it in both places. I recommend: with Telegram linked, the request is the person's own and replies go there. Without it, the confirmation says "IT will call or email you" and the ticket shows IT a banner, "No Telegram: call or email them".
3. **Who it serves.** Dispatchers ask IT most, and they don't sign in to the workspace. The staff who do sign in (managers, team leads, Safety, claims) already ask in Telegram. Part 8 is the largest slice (3 days), adds a new group of people sending to Anthropic, and needs IT to write a new set of guides first.

   **Change:** build it last, after slices 1 to 5 have run for a month. Turn it on only once IT has at least 5 checked staff guides. Settings could say "Write at least 5 staff guides first".

### I-4. Live checks could be a stored read instead of a button (part 7)
**Rule:** part 7. **Screens:** CoDriver2ChecksScreen, CoDriver2StatesScreen.

Check now adds a button, a 5-minute limit, five check states and a Live checks switch, all to send two more facts: 2-step enrolled and the last sign-in time. Google's directory listing that section 71 already reads returns both facts (isEnrolledIn2Sv, lastLoginTime) in the same response. Storing them with each directory read gives Co-driver the same two facts with no button and no new states. The Accounts register could show them too.

**Change (judgement call):**
- **(a), recommended:** store 2-step and the last sign-in with the directory read. Co-driver sends them with the states it sends today, behind the same approval. Drop Check now and its states.
- **(b):** keep Check now as drawn, for a state that may have changed since the last read. Add one line under the results saying when the stored read was taken, so IT knows when a check is worth it.

The new AI use (two more facts) needs your approval either way.

## Smaller changes

1. **Name clash: Is Claude helping?** Section 64 already uses that name for claims. Section 78 moved it to its own page, "How Claude did on claims" (/settings/claude/results). Call this one "How Co-driver did", on its own page beside it with the same pattern and link. Its subtitle "Counts only; what was asked is never kept" sits above a table of kept notes. Say instead "Counts and the notes people left; questions and answers are never kept."
2. **Settings layout.** CoDriver2SettingsScreen is drawn as the old stacked page with Save at the bottom. Section 78 (built) has the list on the left and one save bar. Redraw it in section 78's layout, in its Claude group.
3. **Kind names.** The screens say Device, Sign-in and Other. The workspace says "Computer or phone", "Sign-in or password" and "Something else" (KIND_LABEL). Use the workspace's words in the sheet and on CoDriver2GuidesScreen.
4. **Stopped mid-answer needs its own outcome.** Today STOPPED gives the question back. A stopped answer that showed some parts counts, so co_driver_uses needs an outcome such as PARTIAL, and claude_usage must count it as used, not failed. Add it to the migration list.
5. **How an older API is noticed.** The States screen says "the web asks the API what it can do", but the sheet never says how. Add that GET co-driver answers `can: { stream, reasons, guides, checks, drafts }`, and the web offers only those. Streaming also needs the BFF to pass this route's response through as it comes, under the same 90-second limit. Note it under "During the deploy".
6. **CoDriver2StreamScreen:** "Writing step 3…" shows while Where to look is already a placeholder. Show the placeholder only for the part being written. The sentence "each part and each step shows once it is complete" explains the design to the reviewer, so it belongs in the note, not in the chat.
7. **CoDriver2NotUsefulScreen:** "Earlier, on H-0019" sits inside a conversation about H-0021, and a conversation stays with one ticket. Drop it, or show it as the same conversation's earlier answer.
8. **Save as a guide** keeps marks such as [the person] for IT to edit, which is right. Show one in the screen's example, and refuse "Mark checked" while a mark is left, so a guide never goes out with a placeholder in it.

## Checked and fine
- Every new part has its own switch, off to start. Slices 1 to 3 send nothing new to Anthropic.
- Reasons and notes are never sent to Claude, and notes are checked for passwords.
- Ticks and Copy are kept only in the tab.
- Save as a guide stays Not checked, and Replace or Add below is asked first.
- The phone screens at 390px: ticks, Copy steps and Send to IT fit with no sideways scrolling. Badges and steps wrap cleanly at 1366.
- The migration is additive, and the rollback refuses once anything new exists.

## Changes to make before approval
1. I-1: drafts never claim an action IT's own words don't show; IT's messages and notes go with them; general wording in groups; a new example.
2. I-2: the effort test by setting and period; asked again shown on its own.
3. I-3: no guide means no Claude call, with Send to IT; one reply path, written the same in both places; part 8 last, behind 5 checked staff guides.
4. I-4: your choice of (a) or (b).
5. Smaller changes 1 to 8.

## Judgement calls for you
1. **Live checks (I-4):** (a) store 2-step and last sign-in with the directory read *(recommended: simpler, no button)*, or (b) keep Check now.
2. **Staff with no matching guide (I-3.1):** (a) no Claude call, "IT hasn't written a guide yet" and Send to IT *(recommended)*, or (b) a general answer, labelled as not from IT.
3. **Part 8's timing (I-3.3):** (a) last, after a month of slices 1 to 5 and 5 staff guides *(recommended)*, or (b) in this round.
4. **The Careful test (I-2):** (a) 2 weeks each *(recommended: easy to read)*, or (b) alternate question by question (fairer, slower to read).
