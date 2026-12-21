# Review: Section 81 slice 5 (Draft a reply in the asker's language)

Panel run Dec 18, 2026 (`/review-code`) on c19c11a..181bbb7. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording; then the judge. Screenshots from the live demo at 1920, 1366 and 390 (panel drafted, the Answer box with a draft, the offer when the box had IT's words, Settings); 0px sideways overflow at 390 on all.

**Verdict:** ready to merge after the Should fix items. No Blockers. All ten Should fix items are fixed in "Section 81 slice 5: fixes from the review".

## Should fix (fixed)
1. **ai-output-trust.** A mark with no number ([the person]) could reach the Answer box. The prompt now addresses the person as "you" and never writes an unnumbered mark. A draft still holding any mark is refused.
2. **privacy-scope.** In a group, a value only IT's internal notes held came back in clear. A group draft using such a mark is now refused.
3. **ai-output-trust / wording.** The pages promised what only the prompt asked. A group draft naming account details (suspended, 2-step, sign-in…) that the person didn't write is now refused. The page and Settings now say "Co-driver is asked to…; check it before you send".
4. **refusal-order.** The pace limit was taken before the refusals. It is now taken only after every refusal passed, just before the use is reserved.
5. **late-response.** A rewrite overwrote edits, or landed after Send. Send, Wait and Note are disabled while rewriting, and a rewrite that lands after the box changed is offered (Add below, Replace, Keep mine) instead.
6. **missing-state / duplicated-rule.** Draft a reply was offered where it always refused. GET co-driver's ticket now sends `replyable`, from one SQL rule (`ANSWERS_ARE_NOTES_SQL` in help-words.ts) shared with help.ts and co-driver/reply.
7. **accessibility.** Focus was lost, and the panel said "in the reply box" when the draft was only offered.
   - The ticket page now reports placed or offered, and the panel says which (or "open the ticket").
   - After Add below, Replace, Keep mine, Discard and Rewrite, the Answer box is scrolled into view and focused.
   - The offer is `role="status"`; rewrites and discards are announced.
   - The draft line is in the box's aria-describedby.
   - On phones the panel closes after a draft lands.
   - The new buttons are 40px tall on phones.
8. **design-mismatch.** Add below and Replace are outline buttons and Keep mine is a ghost button, so Send stays the only main button.
9. **wording.** "The Answer box" everywhere.
10. **test-gap.** New tests cover:
    - masking edge cases: lower case, @username, a Cyrillic declined name, real values in the answer;
    - Russian chosen from the last message, and the language sent to Claude;
    - each draft refusal (leftover mark, password, note-only detail, account words), recorded as REFUSED;
    - refusals before anything counts (password, no message from them, too long, the day's limit);
    - `replyable`;
    - Settings › Reply drafts (stored, kept by an older page, IT 403, only drafted ones counted).

## Later (in the log)
- duplicated-rule: shared pace() and reserve() for questions and drafts.
- role-scope: the API doesn't check that the answer is the caller's own on that ticket.
- limit-accounting: How Co-driver did still counts drafts. The "gives the month back" comment is now corrected: a failure counts as failed, as a failed question does.
- missing-state: Add below past 2,000 characters answers 400 on Send.
- scope-value: the sheet's `kind` REPLY_DRAFT was built as the boolean `replyDraft`; decide before STAFF.
- migration-rollback: 1793850000000 clashes with origin/claude/dispatch-group-slice-1. Whichever merges second renumbers.
- accessibility: size="sm" throughout the panel on phones.
- wording: "by the workspace" (done); the failure message now says the Answer box is as you left it (done).

## Dropped
- ux-4: the answer's action row follows slices 1–4 on purpose, rather than the screen's More menu. Note it on p92.
- database-2: the web sends `replies` only when the API sent it.
- "Kyrgyz (Cyrillic)": that is the prompt's language name, and it is right.
- TEAM treated as a group: the sheet says team groups stay general.
- A draft useId accepted by note() or useful(): that is the caller's own ticket use, so it is harmless.
- lang on the textarea, and the cost shown only in the title: the same as existing patterns.

## Fix check (pass 2)
The fixes in f5f6eeb were checked by the privacy, accessibility, UX, wording, engineer and tests reviewers and the judge. All ten Should fix items held. Four new Should fix items were found in the fixes and fixed:
1. **privacy-scope.** The note-only check matched a value inside a longer one (12 inside 2012). It now matches whole words only.
2. **ai-output-trust.** The account-words refusal refused the general wording the prompt asks for. It is now a list of account details (suspended, 2-step or two-factor, verification, last sign-in, and the Russian words). "Blocked" and "sign in again" pass, and tests cover both.
3. **wording.** The draft mark said "kept general". It now says "group: asked to stay general".
4. **accessibility.** The Answer box lost its hint for screen readers when there was no draft. The hint is always described now.

Later items fixed too: a rewrite into a box IT emptied is placed; the demo doesn't offer Draft a reply on NONE tickets; when a draft is only offered, focus moves to Add below.
Left for later: the web's demo repeats the notes rule; the draft pace limit isn't asserted in a test.
