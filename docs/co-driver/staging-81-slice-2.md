## Testing section 81, slice 2 on staging (guides for each kind of help request, and Save as a guide)

**Deployed:** dev at `<commit after merge>`. Staging deploys the API (Render) and the web (Vercel) from dev on its own. The API runs one migration on start (HelpGuides1793810000000).
**Before you start:** Settings › Claude › Co-driver on, with the Claude key connected (sign in as Administrator). You need one open help request about RingCentral and one about a load board, sent by a test staff member in the staging Telegram test group. Use fictional names only.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | IT specialist | IT tasks › IT guides | Two tabs: Checklist steps (as before) and Help requests, with six kinds: Email, RingCentral, Load board, Computer or phone, Sign-in or password, Something else, each "No guide" | Computer |
| 2 | IT specialist | Help requests › RingCentral › Write: type two lines, Save, then Mark as checked | "Guide saved, not checked yet", then Checked; no Draft with Claude button in this dialog | Computer |
| 3 | IT specialist | Open the RingCentral request, open Co-driver, ask "What might be wrong?", then What Claude read | "Our checked guide “Help requests · RingCentral”: …" comes before any other guide | Computer |
| 4 | IT specialist | Open the load board request, ask Co-driver "What might be wrong?", then Save as a guide under the answer | A dialog over the ticket, titled "Save as a guide: Load board", with the answer's steps numbered; Save, not checked | Computer |
| 5 | IT specialist | IT guides › Help requests › Load board | The saved steps, "Drafted by Claude · not checked". If they have [the person] in them, a warning says to replace it, and Mark as checked isn't offered until you do | Computer |
| 6 | IT specialist | Ask again on the load board request and Save as a guide once more | "The guide already has N lines": Add these below (the default) or Replace; the guide changes as picked | Computer |
| 7 | IT specialist | A setup's checklist step (RingCentral) in Co-driver: ask, then Save as a guide | Saved as the Setup › RingCentral step's guide, not checked; it shows on checklists only after Mark as checked | Computer |
| 8 | GM | IT tasks › IT guides › Help requests | Reads the guides; no Write or Mark as checked | Phone |

**Edge cases**
- [ ] A setup's RingCentral step checklist never shows the Help requests · RingCentral guide (only its own step's guide).
- [ ] An unchecked kind's guide is never in What Claude read.
- [ ] Save as a guide isn't offered on an answer with no steps, on IT tasks › Help (patterns), or with no page.
- [ ] Removal's email step: Save as a guide asks which manager's choice (Archive, Suspend, Delete).
- [ ] Adding below a long guide past 4,000 characters → the box says to shorten it or replace instead, and Save is off.

**Not on staging:** nothing; every step can be tested there.

**Send back:** the step number and what you saw, one line each.
