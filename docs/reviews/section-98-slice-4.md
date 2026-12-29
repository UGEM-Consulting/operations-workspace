# Section 98 slice 4, Load recovery: review

Dec 29, 2026. Range ce550eab..6e1f16e2 (reporting, the pages of Dispatch, team leads and Safety, the menu item and its number, the group's messages). Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** All eight are fixed in the commit “Section 98 slice 4: fixes from the review”; the second still needs the user's word.

## Should fix (all fixed)
1. **Nobody could be given the Recovery manager role on the page** (engineer): Staff accounts' own list left it out. Added, with a web test that the list has every role the API has.
2. **The deploy rule and the staging list disagreed** (architect, database, engineer): the sheet forbids slices 1b and 4 in one deploy, and the branch holds both. The sheet, area doc and staging list now say: in one deploy, give nobody the role and link no group until the older API has stopped, so there is no message for it to send blank. **This changes an approved rule: the user confirms it before the merge.**
3. **The limit of 20 reports an hour wasn't built** (six reviewers). Counted per person in the report's own transaction, so a refused report uses none up.
4. **A team lead with no team or dispatcher got a form that can't be sent** (ux, wording). The report page says whom to call instead, and the list says they lead no team (`noTeam`).
5. **The recovery manager's bare name read as the driver found** (wording). “Recovery manager: Riley Stone”, on every list.
6. **The readers' driver card was untrue once the load ended** (wording, engineer). “Nobody had the load at the end”, and the first driver's card has the titles the recovery manager's page uses.
7. **The privacy test didn't fix the list's fields or Safety's page** (tests). Exact lists for all five roles, and a claim number that is really there.
8. **An older stop showed a later stop's reason to Safety** (privacy, engineer). Only the newest one shows a reason.

## Later
Fixed with the rest: the three Safety roles named (`SAFETY_READERS`); a test from a report to the linked group's row; one “same load” rule (`sameLoadSql`); who sees a note names the GM and administrators; the note's hint says to call about a phone number; a refused note leaves no note; readers' list no longer says “who pays for what” (the approved screen has it; they never see it).

Open: a reporter can't correct the phone or exact place after sending.

## Dropped
- “In an emergency, call them” names nobody: the sheet's exact words; names or numbers would be a new decision.
- “Sent to the Load recovery group in Telegram” with no group linked: approved words, and the place does leave the workspace.

## Pass 2 (Dec 29)
Eight reviewers read 6e1f16e2..d9354129: every finding fixed, nothing broken, no new Blocker or Should fix. Two Later items added with the next commit: the “no dispatchers” page names itself at the top, and the deploy note says a load reported before the role is given alerts nobody.
