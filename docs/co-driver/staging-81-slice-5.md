## Testing section 81, slice 5 on staging (Draft a reply in the asker's language)

**Deployed:** dev at `<commit after merge>`. Staging deploys the API (Render) and the web (Vercel) from dev on its own. The API runs one migration on start (CoDriverReplies1793850000000).
**Before you start:** Co-driver on, with the Claude key connected. Use an open help request from the staging Telegram test group, written in Russian by a test staff member. Fictional names only. Each draft and rewrite costs one Co-driver question.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Settings › Claude › Co-driver | "Reply drafts" off, with what it sends | Computer |
| 2 | IT specialist | Open the request, ask Co-driver "What might be wrong?" | An answer, and no Draft a reply under it (still off) | Computer |
| 3 | Administrator | Turn Reply drafts on, Save | Saved | Computer |
| 4 | IT specialist | Reload the request, ask again, then Draft a reply under the answer | The reply box fills in Russian, marked "Draft from the Co-driver · Russian, the language of their last message · group: kept general · not sent"; the panel says "Draft a reply: in the reply box" | Computer |
| 5 | IT specialist | Read the draft | It says IT is checking (nothing was done yet), names no suspended, 2-step or sign-in detail, and has no [name 1]-style marks left | Computer |
| 6 | IT specialist | Write an IT note "Unlocked RingCentral", then Draft a reply again | Now it may say it was unlocked | Computer |
| 7 | IT specialist | Type your own words in the box, then Draft a reply | "Co-driver drafted a reply": Add below, Replace, Keep mine; each does what it says | Computer |
| 8 | IT specialist | On a draft: Rewrite in Kyrgyz, then Rewrite in English | The box changes language each time; the day's count goes up by one each | Computer |
| 9 | IT specialist | Edit one word | The "Draft from the Co-driver" mark and the Rewrite buttons go away | Computer |
| 10 | IT specialist | Send | The test member gets the message in Telegram as any reply | Phone |
| 11 | Administrator | Settings › Claude | Reply drafts shows this month's drafts | Computer |

**Edge cases**
- [ ] A closed request: no Draft a reply.
- [ ] A request IT added by hand, forwarded or found by a word (answers are notes): no reply to draft.
- [ ] A private chat with the bot: no "group: kept general"; it may be a little more specific.
- [ ] Discard draft empties the box.

**Not on staging:** nothing; every step can be tested there.

**Send back:** the step number and what you saw, one line each.
