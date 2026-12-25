# Testing the review's fixes 1–3 on staging

**Deployed:** dev after this branch is merged; it needs both the API (Render) and the web (Vercel). No migration.
**Before you start:** Settings › Claude with Co-driver on. A fictional driver in Safety with an unusual name, for example Temirlan Osmonbek. Your own test account with an authenticator app and an unused recovery code.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Open System health and look at "Clearing leftover files", after its first run (up to 6 hours after the deploy) | It isn't Failing | Computer |
| 2 | Your test account | Sign out, sign in, and use a recovery code instead of the app's code | You are signed in | Computer |
| 3 | Your test account | Sign out and try the same recovery code again | The usual refusal for a wrong code | Computer |
| 4 | IT specialist | On a help ticket or with no ticket, ask Co-driver: "What does Temirlan Osmonbek need for a new SIM? His ext 204 is dead" and open **What Claude read** | [name] and [number] in place of the name and 204. The rest of the question is readable | Computer |
| 5 | IT specialist | Ask again in Russian with the name in Cyrillic and an ending: "Темирлану нужна сим-карта" | [name], not Темирлану | Computer |
| 6 | IT specialist | Read the note under the question box on a ticket and on a checklist step | It says the names the workspace knows are hidden, and that others can still be sent | Phone |
| 7 | Administrator | Open Settings › Claude | No row says a person's name is never sent where a message's own words are sent | Computer |

**If step 1 says "Stopped: too many files have no record":** this is the new protection working. Delete nothing. Read the counts by folder in the API's log on Render and send them back before anything goes to main.

**Not on staging:** a wrong or empty database (never point staging at another one), and a lost or changed two-step key. Both are covered by automated tests on a throwaway database.

**Send back:** the step number and what you saw, one line each.
