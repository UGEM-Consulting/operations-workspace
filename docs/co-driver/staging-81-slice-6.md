## Testing section 81, slice 6 on staging (Co-driver for staff, "Ask IT how")

**Deployed:** dev at `<commit after merge>`. Staging deploys the API (Render) and the web (Vercel) from dev on its own. The API runs one migration on start (StaffCoDriver1793870000000).
**Before you start:** the Claude key connected. Co-driver for staff stays off until you turn it on in step 4, and on production it stays off until a month of slices 1–5 has passed (your decision of Dec 19). Use the staging Dispatch manager and Safety staff test accounts; link Telegram for one of them only. Write the guides as fictional company how-tos, no names or numbers. Each answered question costs one staff question; a question with no guide costs nothing.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Settings › Claude | A "Co-driver for staff" card, off, "Write at least 5 guides for staff first: 0 of 5 checked", the switch off and disabled | Computer |
| 2 | IT specialist | IT guides › For staff: add 5 guides (for example Reset my Google password, RingCentral on my phone, Sign in to DAT, Set up email on my phone, Connect Telegram to the workspace), Mark each as checked | Five guides, each Checked; no Draft with Claude for them | Computer |
| 3 | IT specialist | Add a sixth guide with the word [the person] in it, Mark as checked | Refused: "Replace [the person] first…" | Computer |
| 4 | Administrator | Settings › Claude › Co-driver for staff: turn on, Save | Saved; the card says 5 of 5 | Computer |
| 5 | Dispatch manager | Any page | A Co-driver button, subtitle "Ask IT how · Claude"; no page chip, no screenshot button | Computer |
| 6 | Dispatch manager | Ask "how do I reset my email password?" | An answer that starts "From IT's guide “Reset my Google password”" with its steps as IT wrote them, in English; "Answered from 1 guide for staff"; no cost | Computer |
| 7 | Dispatch manager | Ask "как настроить RingCentral на новом телефоне?" | The RingCentral guide, in Russian | Computer |
| 8 | Dispatch manager | Ask "where is the fuel card policy?" | "IT hasn't written a guide for this yet", "Nothing was sent to Claude and it didn't count"; today's count doesn't go up | Computer |
| 9 | IT specialist | IT guides › For staff | "Asked with no guide this month": Something else, once (never the question) | Computer |
| 10 | Dispatch manager (Telegram not linked) | On the answer from step 6, Send to IT | "Sent to IT as H-… at …. IT will call or email you." Pressing it again shows the same request | Computer |
| 11 | IT specialist | Open that request | The question as their message, then "From my Co-driver chat: …" as their second message, "No Telegram: call or email them" with their work email, due as any request | Computer |
| 12 | Safety staff (Telegram linked) | Ask anything, Send to IT | "IT will answer you in Telegram." The help bot's ticket message arrives in their private chat; IT's reply from the ticket reaches them there | Phone |
| 13 | IT, administrator, GM, claims manager | Any page | No staff Co-driver button (IT and administrators keep IT's Co-driver, the claims manager keeps claims') | Computer |
| 14 | IT specialist | Edit one staff guide (it becomes Not checked) | The Dispatch manager's button goes after a reload (4 of 5) | Computer |
| 15 | Dispatch manager | On a phone | The panel opens as a sheet; buttons are easy to tap; no sideways scroll | Phone |

**Edge cases**
- [ ] A question with a password ("my password is …") is refused and nothing is sent.
- [ ] After 10 questions in a day: "You've asked today's 10. Send it to IT instead, or ask tomorrow." with Send to IT.
- [ ] Not useful on an answer offers three reasons (Wrong, Didn't fix it, Too long) and keeps the one tapped.
- [ ] Edit one of exactly 5 checked guides: the dialog warns first that Co-driver for staff stops until 5 are checked again. Remove asks first.
- [ ] Press Stop while Co-driver is thinking: the question doesn't count.

**Not on staging:** nothing; every step can be tested there.

**Send back:** the step number and what you saw, one line each.
