# Code review: section 89 slice 2b, Compared with RingCentral per account (Dec 23, 2026)

**Change:** Compared with RingCentral reads every account whose checks are on, with an account picker, In two accounts, marks per account and Read all now. Sheet: docs/workflow/sheets/section-89-ringcentral-mcs.md. Reviewed at 086d5656.

**Reviewers:** engineer, architect, database, security, tests, ux, accessibility, wording, then the judge. Pages seen in the demo at 1920, 1366 and 390px, with no sideways overflow.

**Verdict:** no Blockers. 9 Should fix, all fixed in the commit after the review, with 5 of the 8 Later items.

| # | Finding | Fix |
|---|---|---|
| 1 | The emergency administrator got an MC's user through an In two accounts row | Their rows are the main company's own, taken before the merge; an unlisted account reads "Another account"; tested with a number both hold |
| 2 | An MC's failed read gave the main company's advice (the server's settings) | readFailed picks the MC's words in all three places; tested per code |
| 3 | A read's result showed under another account chosen meanwhile | The line and the button name the account being read when there are several |
| 4 | A number held only at a typed company was called missing from the person's own MC | Their own email counts only for a number recorded as their own; tested |
| 5 | The checklist alert hid its link to the comparison for an MC | Shown for every account |
| 6 | "Connected, with its checks off" was said of untested or refused MCs | "Checks off: …" |
| 7 | Matching rules unclear, and untrue for a leaver in two accounts | Rewritten |
| 8 | Read now for the main company gave no counts and no name | It answers them as an MC's does |
| 9 | The same number marked in two accounts, a leaver enabled in one, Needs you's sum and the company line rule weren't tested | Added |

**Later, fixed now:** the compare matches an open account by email too, as a checklist does; the `account` input and the all-checks-off refusal are tested; the sheet says when 1a to 2b may go to production together; Record as closed counts a number only after a full read; the docs' company line rule.

**Later, left:** a second set of words for why an account is paused, and the alert's title names no account; the chosen account isn't in the URL (nor on Compared with Google); focus when a refused read removes the Read button.

**Dropped:** Not checked rows name an MC to the emergency administrator (the name comes from our own records, not RingCentral); the "we don't know which company's" words for a main company email (true while no main account is set up).

## Pass 2 (721e1381)
Engineer, architect, security, tests, ux, accessibility and wording: every finding fixed, no Blocker or Should fix left. Three Later items, fixed after it: a refused Read now reloads the page it says is the latest; the counts of a read that ran, and the main company's checks on before its first full read, are tested.

## Staging test list
Needs one MC connected on staging with its checks on (slices 1b and 2a's lists). A second MC is needed for steps 5 and 6.
1. Accounts register › Compared with RingCentral: the MC's test user's number is Matching, with "Last read". The staging note about test users shows.
2. Record another extension for that person: the row becomes Extension differs. Put it back.
3. A number of the test user nobody has recorded: Number not recorded or Nobody here. Mark it as known with a reason: it moves to Marked as known. Not known any more brings it back.
4. Read now: "Read 1 user, 1 number." Again within a minute: "Read a moment ago". The marks stay.
5. With two MCs: All lists both with their last reads, the picker shows each one's count, and Read all now names both.
6. With two MCs: press Read for one and choose the other before it answers. The line names the one that was read.
7. A checklist whose RingCentral step differs: the red alert's link opens the comparison.
8. Turn that MC's checks off: it leaves the picker, shows under "Checks off", and its numbers are Not checked with its name. Its marks are gone when they are turned on again.
