## Testing section 81, slice 4 on staging (2-step and the last sign-in, stored with the directory read)

**Deployed:** dev at `<commit after merge>`. Staging deploys the API (Render) and the web (Vercel) from dev on its own. The API runs one migration on start (DirectoryFacts1793830000000).
**Before you start:** staging's Google Workspace connected (Settings › Google Workspace), Co-driver on. Use one help request from a test person whose company email is in staging's Google domain.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | IT specialist | Before any new read: open the help request, ask Co-driver "What might be wrong?", then What Claude read | "Accounts of the person who asked: Google Active" (or Suspended) with no 2-step yet | Computer |
| 2 | Administrator | Settings › Google Workspace › Read Google now | The read finishes | Computer |
| 3 | IT specialist | Ask again on the same request, then What Claude read | "Google Active · 2-step on (or off) · last sign-in <date, time> (read <today, time>)"; never the email address | Computer |
| 4 | IT specialist | In Google Admin, compare the person's 2-step and last sign-in | They match what Co-driver read | Computer |
| 5 | IT specialist | Accounts register › Compared with Google | Each row shows "2-step on" or "2-step off" and "signed in" with a time | Computer |
| 6 | IT specialist | The same page on a phone | The rows read the same | Phone |

**Edge cases**
- [ ] A test user who never signed in shows "never signed in" in What Claude read.
- [ ] Turning a test user's 2-step off in Google shows "2-step off" only after the next read (there is no live check).
- [ ] An MC connected with its own Google (Saur) shows the facts for its people after its next read.

**Not on staging:** nothing; every step can be tested there.

**Send back:** the step number and what you saw, one line each.
