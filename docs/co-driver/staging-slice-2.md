## Testing section 76, slice 2 (the Co-driver chat) on staging

**Deployed:** dev at the merge of `claude/ai-assistant-design-83ee79`. Deploy the API (Render) first, then the web (Vercel): an older API sends no coDriver in auth/me, so the web simply shows no button until the API is up.
**Before you start:** staging needs its Claude key. Have one open help request about RingCentral or email (from the staging Telegram test bot, or added by hand on IT tasks › Help), with a message that mentions someone by name.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | IT specialist | Any page | No Co-driver button (Co-driver is off to start) | Computer |
| 2 | Administrator | Settings › Claude › Co-driver: turn Co-driver on, Save | The card says the button shows while on; this month 0 of 300 | Computer |
| 3 | IT specialist | Reload any page | A "Co-driver" button bottom-right with the steering-wheel icon; the page's own buttons at the very bottom are not covered | Computer |
| 4 | IT specialist | Open the help request from Before you start, then the Co-driver button | "Reading H-00xx · RingCentral" chip, the greeting with your name, three suggestions, "0 of 40 today" | Computer |
| 5 | IT specialist | Press What might be wrong? | Thinking, then: what might be wrong (Most likely / Possible / Unlikely), steps, "Check who it is first" if a step unlocks or resets, where to look, similar tickets if any; "1 of 40 today" | Computer |
| 6 | IT specialist | What Claude read on that answer | The ticket as roles ("The person who asked", "IT note"), names as [the person] / [name], emails and long numbers masked, no group title, no password message | Computer |
| 7 | IT specialist | Save as a note on H-00xx, cut it to two lines, Save note | "Saved as a note"; on the ticket: "From the Co-driver, checked by <you>"; nothing posted in Telegram | Computer |
| 8 | IT specialist | Press ✓ (Useful) on the answer; as administrator open Settings › Claude | "Marked this month: 1 useful · 0 not useful", 1 of 300 questions | Computer |
| 9 | IT specialist | Go to another page (Dashboard), open Co-driver | The same conversation, still about H-00xx | Computer |
| 10 | IT specialist | Open a different help request with the chat open | "Another ticket" with Ask about H-00yy; pressing it starts a new conversation reading H-00yy | Computer |
| 11 | IT specialist | New conversation on the Dashboard; ask "How do I archive someone's Google account?" | No chip; an answer (from a checked guide if one exists); no Save as a note | Phone |
| 12 | IT specialist | On a phone, open a ticket | A round button above the page; the chat opens full screen, × closes it | Phone |
| 13 | GM, Dispatch manager | Any page | No Co-driver button | Phone |

**Edge cases from the rules sheet**
- [ ] Type a question with a password in it ("my password: Xy7!pq9Lm") → "This looks like a password. Remove it first; nothing was sent."
- [ ] Ask a long question and press Stop while it's thinking → "Stopped. If Claude hadn't answered yet, this question doesn't count."; today's count doesn't go up
- [ ] Press × on the chip, ask → "Not reading H-00xx"; What Claude read shows no ticket lines
- [ ] Close the ticket (Mark done) with the chat open, ask again → the chip says Closed, the chat still answers
- [ ] Administrator sets "Each person, each day" to 1 → IT's second question: "You've asked today's 1. It resets at midnight US Eastern."; the box is off
- [ ] Administrator sets the monthly limit to the number used → "This month's … Co-driver questions are used…"; the box stays off
- [ ] Sign out and in again → the chat is empty (the conversation went with the sign-in)
- [ ] Administrator turns Co-driver off → the button is gone after a reload; an open chat answers "Co-driver is off."

**Not on staging:** the 10-question limit, 20 questions in 15 minutes, Claude failing or answering in the wrong shape, the ticket changing while Claude answers, masking of every known name, Save as a note only from your own answer, and the rollback refusals are covered by apps/api/test/co-driver.integration.spec.ts and co-driver.spec.ts in CI.
