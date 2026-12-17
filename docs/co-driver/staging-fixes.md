# Testing the Co-driver fixes (Dec 17) on staging

The four changes after the outside review of section 76: the question always goes, Cyrillic spellings of names are masked, similar tickets are ranked by their words, and the real cost is recorded. No migration and no new screens. Details: docs/areas/it.md, "Fixes after the outside review (Dec 17)".

**Deployed:** dev at `<commit after merge>`; it needs the API deployed (Render) and the web (Vercel). Staging deploys itself from dev.
**Before you start:** Settings › Claude › Co-driver on, with the Claude key connected (sign in as Administrator). In the staging Telegram test group, as a test staff member, make these fictional requests (any made-up names, never real people):
- A: a RingCentral request, "my rc app says too many attempts", that IT closes with "Unlocked it in Admin." (closed, older);
- B: a RingCentral request about something else, "need a new headset for the desk phone", closed after A (newer);
- C: an open RingCentral request whose message names a staff member who has a workspace account, written in Cyrillic with an ending (for a staff member "Azamat Testov": "Азамату не приходит код, rc too many attempts"), plus one long message (paste about 4,000 characters of any text, six or seven times).

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | IT specialist | Open request C, open Co-driver with its chip kept, ask "What might be wrong?" | An answer. Open What Claude read: it ends with "Question: What might be wrong?"; the Cyrillic name shows as [name] (or [the person] if it is the asker), never "Азамату" | Computer |
| 2 | IT specialist | In What Claude read for step 1, look at Similar closed tickets | A (too many attempts) is listed before B (headset), though B was closed later | Computer |
| 3 | IT specialist | Ask 4 or 5 more questions in the same conversation, then one more | Each answer still shows; once the conversation is long, What Claude read starts its earlier part with "[N earlier questions and their answers left out]", the Read line says "not the N earliest questions of this conversation (too long)", and the last line is always your newest question | Computer |
| 4 | IT specialist | Under an answer, look at "Read … · about $…" | A figure that differs from question to question (the real cost), usually a few cents | Computer |
| 5 | Administrator | Settings › Claude, Co-driver card, This month | The cost is the sum of the questions asked, not exactly the number of questions × $0.05 | Computer |
| 6 | IT specialist | IT tasks › Help, Co-driver, "Any patterns this week?" | Patterns linked to real H-numbers; What Claude read's first line says how many requests were sent | Computer |
| 7 | IT specialist | On a setup with notes on a step, Draft the note | The draft comes back with names put back; the "about $…" figure is the real cost | Phone |
| 8 | IT specialist | IT and admin home, Write my plan | A plan as before, with "about $…" as the real cost | Phone |

**Edge cases**
- [ ] A staff name stored in Latin letters, written in Cyrillic in lower case ("азамат не может войти") → [name] in What Claude read.
- [ ] An everyday word that is also a name, in lower case ("бакыт", "вера в …") → left as written; written capitalised as a name ("Бакыт ждёт") → [name].
- [ ] The Kyrgyz word "ал" (he) → never masked, even with a staff member named Al; "Добрый день" stays even with a staff member named Den.
- [ ] A staff member stored as "Gulnara …": "у Гульнары нет почты" → "у [name] нет почты"; a name in brackets ("[Азамат] пишет") → "[[name]] пишет".
- [ ] Latin-written Kyrgyz ("Azamatka jazdym") → "[name] jazdym".
- [ ] Nothing in What Claude read is cut in the middle of a line, and the question is never missing.

**Not on staging:** a question whose always-sent parts alone pass 30,000 characters (refused with "This is too long for Co-driver to read…") can't be made from the chat, whose question is at most 2,000 characters; the unit tests cover it (apps/api/test/co-driver-budget.spec.ts). A call with no usage from the API (the estimate is kept) is covered by the integration test only.

**Send back:** the step number and what you saw, one line each.
