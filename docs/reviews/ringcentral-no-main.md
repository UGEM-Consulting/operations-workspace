# Code review: the main company's RingCentral taken out (Dec 24, 2026)

**Change:** only MCs have RingCentral (the user, Dec 23 and 24), so section 85's main account left the code: its four server settings, its routes, its card, its place on every page and its line in System health. No migration. Sheet: docs/workflow/sheets/section-89-ringcentral-mcs.md. Range 3f9d6549..5e1f43aa.

**Reviewers:** engineer, architect, security, database, tests, ux, accessibility, wording, then the judge. Privacy was left out: nothing new is sent or kept. Pages seen in the demo at 1920, 1366 and 390px, with no sideways overflow.

**Verdict:** no Blockers. 2 Should fix, both fixed in the commit after the review, with 6 of the 7 Later items. MC connections work as before (engineer, security and database each checked the reads, locks and refusals).

| # | Finding | Fix |
|---|---|---|
| 1 | A main-domain person whose number is on another main-domain user showed as Matching: only the main account's comparison caught it, and the test fixture held a state the service refuses | The rule holds at the MC's domain or the main one, both emails at the same one; tested with no MC Google connection at the main domain |
| 2 | System health's advice for a refused sign-in began with the main account's steps | It says to open the MC's connection and use Replace credentials |

**Later, fixed now:** the deploy note says an older web's Settings › RingCentral is a 404 until the new web is live; the emergency administrator is told MCs' accounts aren't shown to them, not that none is read; the area doc's records no longer describe removed parts; the web no longer requires the compare's old single-account fields; the old-settings and account-refusal tests check what they say; the screens' source has a dated note. Also two leftover sentences in Settings, and an account sent with no name reads "Another account" instead of failing the page (both dropped by the judge, harmless).

**Later, left:** a migration that drops rc_settings and makes "connectionId" NOT NULL, once this is on main and no older API can run. The API's old single-account fields in the compare's answer go in the same release.

**Pass 2 (tests, wording; 883d741f):** both Should fix confirmed fixed, nothing broken. One new Later, fixed: the Settings › RingCentral line said the MC connects its account, when an administrator does.
