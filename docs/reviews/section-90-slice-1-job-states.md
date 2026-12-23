# Review: section 90 slice 1 (System health: each job's state)

Dec 22–23, 2026. Range 8aa9b175..82538f3a on `claude/funny-chandrasekhar-a855d5`; fixes a54ce3f2. Reviewers: engineer, architect, database, tests, UX, accessibility, wording, then the judge. Security and privacy weren't run: no route, sign-in, Claude or personal-data change.

**Verdict: ready to merge after the 7 Should fix items. No Blockers.** All seven are fixed, and the engineer and tests reviewers checked the fixes: nothing new to fix.

## Should fix (fixed)
1. **"Neither email nor the Telegram bot isn't set up"** (wording, tests). Now "…is set up", with whole sentences in the tests.
2. **A Monday run stopped by an error said "Didn't finish" after 3 hours** (engineer), hiding the real code and advising nothing. It stays Failing with its own code.
3. **See background jobs lost the focus** (accessibility). The link now points at the card's title. Measured in Edge 0.8 seconds after a click, and when the page opens at #background-jobs: the title has the focus, below the top bar.
4. **An MC's line linked the emergency administrator to a 404** (engineer). They see the setting's name without a link.
5. **Nothing tested that an unfinished run leaves the last finish alone** (tests), the rule that makes a hung job Late.
6. **Leases, a refused Telegram read and a run still going weren't checked** (tests).
7. **An MC's new key clearing its old failure wasn't tested** (tests).

## Later
Fixed at once: one rule for why an MC's reads are paused (GoogleSources.pausedReason), Applicant updates' own interval, a demo job with a link, two more tests, two wordings, Try again 44px on phones.
Open: the web repeats per job what JOB_RULES says it needs; an unrelated save in Google settings hides a real failure until the next read (the sheet allows it); the emergency administrator's line isn't tested over HTTP.

## Dropped
- The phone list has the badge at the top right instead of the approved stacked rows: it reads better, kept on purpose.
- Show more's line stays above the opened rows: the approved pattern.
- Moving mondayRun into the retention module: a placement preference.

## For whoever merges second
`claude/laughing-dijkstra-81f558` (section 87 slice 2) has migration 1793920000000. This one is 1793930000000. If section 90 reaches dev first, that branch must renumber above it.

## Staging test list
**Deployed:** dev after this merge; it needs the API (Render) and the web (Vercel). Give it 20 minutes first, so every job has run once.
**Before you start:** note the switches you change, and put them back.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Open Admin › System health | Jobs that need a look first, or "No job needs a look". The rest open with one line at the bottom | Computer |
| 2 | Administrator | Open the rest of the jobs | A last finished time and a state for each. Nothing says Late unless it really stopped. Google: moving leavers' Drive files is Off | Computer |
| 3 | Administrator | Settings › RingCentral: turn the checks off, then open System health | Reading RingCentral is Off, "Turned off in Settings › RingCentral", and the link opens it. The banner doesn't call it a problem | Computer |
| 4 | Administrator | Turn the checks on again, then open System health | Working, not Late | Computer |
| 5 | Administrator | Settings › Google Workspace, the connected MC: turn its checks off, look, turn them on | Its own line says Off with a link to that MC, then Working | Computer |
| 6 | Administrator | Keeping records, with deleting turned off | The job says Off, with a link to Keeping records | Computer |
| 7 | Administrator | If the banner is amber because of a job: See background jobs | It goes to the Background jobs card | Phone |
| 8 | Administrator | Scroll the page, open and close each list | No sideways scroll; the state sits beside the job's name | Phone |
| 9 | IT specialist | Open /system-health | "You can't open this page" | Computer |

**Edge cases from the rules sheet**
- [ ] An evening after 7 PM Eastern: Google and RingCentral don't become Late overnight.
- [ ] After a deploy: nothing becomes Late.

**Not on staging:** a job that hangs, a lost setting, a Monday run cut off and a restart while Late: checked by the API tests. The Needs you row is slice 2.
