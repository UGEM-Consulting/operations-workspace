# Review: Section 81 slice 6 (Co-driver for staff, "Ask IT how")

**Range:** 7433f4c..c7a0bb5 on claude/co-driver-81-slice-6. **Sheet:** part 8 of docs/workflow/sheets/section-81-co-driver-part-2.md (approved Dec 17); built early with its switch off on the user's word, Dec 19.
**Reviewers:** engineer, architect, database, security, privacy, tests, UX, accessibility, wording; then the judge. Screenshots of the staff panel (empty, answered, no guide, sent), IT guides › For staff and Settings › Claude, at 1920, 1366 and 390, with 0px sideways overflow.

## Verdict
Ready to merge after the Should fix items. There are no Blockers: the switch is off, and nothing found harms data, security or the law.

## Should fix (all fixed in "Section 81 slice 6: fixes from the review")
1. **limit-accounting.** Stop never reached the API, so a stopped question counted. The controller now aborts Claude when the request closes, as IT's does, and the BFF passes the abort on for this route. A test checks that a stopped question gives its use back.
2. **privacy-masking.** Staff questions were masked without the extension and own-value rules. They now use maskStepText: the asker's own sign-in email and their IT setup's extension, numbers and emails as whole values, and any extension after "ext". Tests cover ext, a phone, @username and their own email.
3. **ai-output-trust.** Send to IT saved text from the browser as a Co-driver note, which Draft a reply would then read as IT's. It is now kept as the asker's own second message, "From my Co-driver chat: …", and the web's prefix test is gone.
4. **ai-output-trust.** Guides were masked with no put-back, so answers could show [email] or [name]. IT's checked staff guides now go as written; only the question and the conversation are masked, as the sheet says.
5. **missing-state.** Editing or removing a checked guide could turn Co-driver for staff off for everyone, and Send to IT was then refused.
   - Send to IT now checks only the switch.
   - The guide dialog warns before a save or removal that would drop the checked count below 5.
   - Removing a staff guide asks first: "Delete this guide for staff? It can’t be brought back."
6. **missing-state.** CODRIVER was missing from Reports › IT's sources, the IT tasks filter and its labels. It is now in all of them.
7. **missing-state.** The "No Telegram: call or email them" banner gave no contact. It now shows the asker's work email (GET it/help/:id `staffEmail`). The demo has request H-0031 from Co-driver for staff.
8. **wording.** Refusals told staff to "Send it to IT" with no button. Send to IT now shows on every refused turn except a password refusal. The 503 and month-limit words match the panel.
9. **wording.** The check toast claimed answers "now". It is now "Guide checked: Co-driver for staff can answer from it."
10. **scope-value.** Staff Not useful notes were kept but shown nowhere. Staff now tap one of three reasons only; the API refuses a note and any other reason.
11. **demo-gap.** The demo's "Asked with no guide" used topics the API can't return. It now uses the API's topics.
12. **accessibility.** At 390px the selected For staff tab was off screen. The tabs have short labels (Steps, Help, Staff).
13. **accessibility.** Focus was lost in the staff panel.
    - Opening it focuses the question box, Close returns focus to the button, and Escape closes it.
    - The box is refocused after an answer.
    - Send to IT and Stop move focus to the sent line or the box.
    - On phones the page behind is inert.

## Later (in the log)
- refusal-order (fixed too): a question no guide covers is now paced, and the 503 comes after the no-guide answer.
- duplicated-rule: "who may use it" and "is open" are written in two places (claude.ts staffCoDriverShown, co-driver-staff.ts allow/on). STAFF_TOPICS is a third word list beside suggestKind and GUIDE_WORDS.
- scope-value: a third copy of the floating panel, a fifth copy of answerHours/dueAt, and a worth check one month after the switch is first turned on.
- test-gap: a simultaneous same-title create, and the other rollback conditions.
- wording: the bot's private-chat message asks "What's it about?" for a question already written; "Who asked" says "Staff, connected Telegram" on a request from someone without Telegram; Send answers telegram: true while the bot is off.

## Dropped
- tests-2 (View only and the emergency administrator): the route-roles snapshot covers View only, and the emergency administrator is an administrator.
- The first-answer measures on quiet requests: "I answered them directly" already sets the first answer.
- The alert's "in Telegram": that is an alert route's label, not the alert text.
- A history answer over 6,000 characters: the panel doesn't send more than its own answers.
- "Supports" on the approved Settings card: supports have no sign-in role; the card's word is the user's to decide.

## Fix check (pass 2)
The reviewers who raised a Should fix checked only their findings against 2c0482f; the judge confirmed every one fixed, or fixed differently and right. **For the user:** staff guides now go to Claude as IT wrote them (only the question and the conversation are masked), as the sheet says; the AGENTS.md AI line says so.

Three new Should fix items were found in the fixes and fixed without another pass:
1. **demo-gap.** The demo showed a phone number in the "No Telegram" banner that the API never sends. The banner shows the work email only.
2. **accessibility.** A failed Send to IT dropped focus: the button now stays focusable while sending (aria-disabled).
3. **accessibility.** On the first open focus was lost while the panel loaded: the box is focused once it is ready.

Left for later: a test of own values from a linked IT setup; a test of the CODRIVER source filter and report row (a repeat type: proposed as a check); the demo report rows for KEYWORD and CODRIVER; the guide warning shown while the switch is already off; "Noted for How Co-driver did" in the staff panel; the OFF refusal offering Send to IT that is also off; focus after Remove's confirm and Try again; every 400 treated as a password.
