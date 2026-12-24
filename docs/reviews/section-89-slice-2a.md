# Code review: section 89 slice 2a, read-only checks for each MC's RingCentral (Dec 23, 2026)

**Change:** each connected MC's own read, Read now, checks switch, checklist lines and System health line. Sheet: docs/workflow/sheets/section-89-ringcentral-mcs.md. Reviewed at fd5628cd.

**Reviewers:** engineer, architect, database, security, privacy, tests, ux, accessibility, wording, then the judge. Pages seen in the demo at 1920, 1366 and 390px, with no sideways overflow.

**Verdict:** no Blockers. 10 Should fix, all fixed in the commit after the review, with 5 of the 7 Later items.

| # | Finding | Fix |
|---|---|---|
| 1 | One person looked up from a checklist, before any full read, didn't record whose account the row was of, so Replace with another account kept it (a merge condition of the sheet) | savePerson sets copyAccountId; emptyCopy clears it too; tested |
| 2 | By-hand reasons unclear (nobody "is known to have it") or untrue after a failed test | "we don't know which company's RingCentral to check"; "haven't passed a test" |
| 3 | Compared with RingCentral said nothing is connected while MCs are read | It says it covers only the main company's account until 2b |
| 4 | An MC whose reads fail kept a green badge and sorted last | The approved warning badge, "Couldn't read since …", above those that work; one in the demo |
| 5 | Credentials that can't be opened said Replace, when the server's key may be what changed | The pages say to put the key back first if other MCs say the same |
| 6 | Focus lost when Read now goes away; a paused switch turned off couldn't be turned back on before saving | The status line takes focus; the switch follows what is stored (the main company's too) |
| 7 | Read now refused after someone else's change left the page as it was | The page reloads and the message stays |
| 8 | Read now under its text at 1366px, 32px high on phones | A shorter description; 40px on phones |
| 9 | The version guard, the main account's test during a read, and one-person reads weren't tested | Added; without the guard the test fails |
| 10 | The order of whose account a number is in, and the refusal code kept, weren't tested | Added; fixtures use RingCentral's codes |

**Later, fixed now:** each MC is looked at again at its turn in the timer; the area doc; the small wording lines and the Overview's row with checks off; the rollback rule names slice 2a; the emergency path list, a cleared staging list on Check now, and no main account at all are tested.

**Later, left:** the checks switch repeats pausedReason's conditions; after 2b, ask the user whether to retire the main company's account.

**For the user:** with no main account, someone whose company email is at the main domain and whose number isn't recorded yet is Checked by hand, even when an MC's read has a user with that email, so Use these isn't offered. That follows the approved order.

## Pass 2 (76a5e076)
Every finding fixed; no Blockers. New, from the fixes, and fixed after it: Read now's line outlived a later save or new credentials; the Overview said checks that are off come on by themselves after a test. Also fixed: a Check now during which the connection was changed or removed said "Not in RingCentral" for someone with no number; it now says RingCentral couldn't be reached.

CI: three suites counted "today" by the database's UTC date and failed after 7 PM Eastern (google-connections and google-actions, which google.integration then followed). They now use the Eastern day; checked by running them against a UTC database session.

## Staging test list
Needs one MC connected on staging (slice 1b's list), with a test user listed, and the settings that were the "main" credentials removed first.
1. The MC's page before a passed test: Read-only checks can't be turned on. After Test connection passes, turn it on and save.
2. Read now: "Read 9:14 AM: 1 user, 1 number." Again within a minute: "Read a moment ago, at …".
3. A checklist for the listed test user: the RingCentral step names the MC ("Confirmed in …'s RingCentral") with the extension. Check now answers.
4. A setup with that user's email at the MC's Google domain and no number: Found, and Use these fills the number and extension.
5. Someone not on the list: Checked by hand, not one of the test users.
6. System health: a line for that MC's RingCentral, Working.
7. Turn the checks off and save: the checklist says the checks are off, and the page has no last read.
8. Revoke the JWT, then Read now: the page says refused, the checks are paused, and the checklist says RingCentral refused the JWT. Replace credentials, and the checks resume by themselves.
