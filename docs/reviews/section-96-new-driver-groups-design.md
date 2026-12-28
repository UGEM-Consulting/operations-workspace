# Section 96, New driver groups wait for a person: design review (Dec 25, 2026)

Rules sheet: docs/workflow/sheets/section-96-new-driver-groups.md. Screens: Design System section 96 (8 NewGroup*Screen; source docs/new-driver-groups/pages107.cjs). Nothing is built.

## Pass 1
- **Reviewers:** UX, accessibility, wording, architect, privacy, security and database. 54 findings with repeats.
- **No Blockers.** 17 Should fix and 6 Later after the judge joined the repeats.
- **The main changes that came from it:**
  - One card, Driver groups to check, for waiting groups and those that turned themselves on.
  - One window, whose warning always shows: a matching name doesn’t prove whose group it is.
  - The earlier group is a question in that window, never a one-click button on the row.
  - The setting goes away; only the name pattern stays.
  - The security fix is slice 1 on its own, and the Telegram message is slice 2.

## Pass 2: the judge read the revised sheet and screens
- **No Blockers.** 8 Should fix, all written into the sheet and the screens on Dec 25. The judge said no third pass is needed.
  1. Not the same group? never turns the earlier group on.
  2. The older web opens a waiting group with its box unticked, because the API answers what the name says.
  3. Edit asks the earlier group question too, and Yes locks that group’s driver, truck and MC.
  4. With pinning off, the window and the message after it both say the bot posts nothing.
  5. Rules for a group’s new id, the bot coming back, and a name that no longer fits.
  6. Linking a claim to Safety skips groups nobody checked.
  7. Rolling back refuses while any group waits or was left off by a person.
  8. A group that was on and now waits counts as new for the Telegram message.
- The author’s changes for these 8 were checked by the author against the sheet and new pictures, not by another reviewer.

## Left for the user
1. Groups already on stay on until someone checks them. The hole stays open for those groups until then.
2. The switch goes away.
3. The claims manager also gets a Telegram message, at most one an hour.
4. Not included: leaving many groups off at once, and showing whether a person the workspace knows added the bot. The second would be the best evidence for the person who decides.
5. The Russian answer needs a check by someone who writes Russian before slice 1 ships.

## Fresh review, Dec 28, 2026 (the user asked for the archived section to be reviewed again)

Nothing is built and the section is still archived. Screens and sheet as revised: `docs/new-driver-groups/pages107.cjs`, `docs/workflow/sheets/section-96-new-driver-groups.md`.

### Pass 1
- **Reviewers:** UX, accessibility, wording, architect, privacy, security and database, each told what Dec 25 settled, to check the 8 pass-2 fixes no second reviewer had checked, and to check the archive's reason against today's code. Then the judge.
- **Screens:** 24 screenshots, each screen at 1920, 1366 and 390px in a real frame. No sideways scroll on any page.
- **No Blockers for the design.** Nothing in Telegram alone turns a waiting group on. 17 Should fix after the judge joined the repeats, all written into the sheet and the screens on Dec 28. 7 Later.
- **The 8 fixes of Dec 25:** 1 and 7 held. 2 held only while the name fits. 3 existed in words only. 4 said three different things. 5 had holes. 6 was half there. 8's list was incomplete.

### What changed in the design
1. **The older page can't turn a waiting group on with one click.** The new API refuses the old Continue it, and answers "one driver" for a waiting group so the old window opens unticked. The switch is unticked before the API is deployed.
2. **Edit shows the same warning** whenever it would turn on a group no person has turned on, and a left-off group says who left it off and when.
3. **Leave off and Turn off save only who and when.** A stranger's chosen name never becomes a saved driver. Link everywhere takes only groups a person turned on.
4. **The bot's buttons close** when a group stops being on. A tap answers "This question has closed."
5. **Reports from a group nobody turned on** say "nobody has checked this group" and fill in no driver.
6. **Two groups with the same name** both say so. The earlier-group question shows only when a person had checked that earlier group.
7. **"Nobody decided" now has one meaning,** and the rows for a new id, a changed pattern and "Not the same group?" each have one result.
8. **Two counts, named:** to check (waiting plus on, not checked) for the card, menu, line and GM's row; waiting only for the Telegram message. Groups to check are their own number, apart from reports.
9. **Drawn:** the window after Yes, a refusal, two drivers with the name, two groups with the name, Edit on a left-off group, the line after each decision.
10. **A rename never refuses Leave off or Turn off.**
11. **The hourly message has a mechanism:** at once when nothing was queued in the last hour, otherwise by the hourly reminders run, under one lock.
12. **Refusals, focus and the line after a decision** are placed and announced; the warning is read out with the window's title.
13. **The driver is today's picker,** not a one-option list.
14. **Words:** "Off, waiting"; "claim reports" throughout; one sentence for pinning off; what Leave off and Cancel each do; "A group's name doesn't prove whose group it is".
15. **The bot answers /claim in an off group at most once in 10 minutes.**
16. **Slice 1 is split:** 1a (2 days) closes the hole, 1b (3 days) is the card and the window. The old "2 days" was about a week of work.

One judge's fix was changed: the judge put the Telegram message on the hourly run only. The sheet keeps "at once" for the first message, as the user saw it on Dec 25, and uses the hourly run for the rest.

### Pass 2: each reviewer checked the fixes to its own findings
- **No Blockers.** Of the 17 fixes, 12 held and 5 were half done. The reviewers found 13 gaps the fixes had left, all written into the sheet and the screens on Dec 28 (no third pass, by the panel's rule).
- **The gaps closed:**
  1. A save that turns a group off or leaves it off, Edit's included, is never refused for a rename.
  2. An earlier group that is back while another group continues it waits whatever its name, and both rows say so in words that don't point at the wrong group.
  3. Slice 1a carries Edit's warning, the answers for the older page, and what a look-alike group does until 1b brings the question.
  4. Edit with the earlier group question is drawn, before and after Yes: the tick box stays, and reports move only when it is saved ticked.
  5. The From Telegram number is reports waiting plus groups to check, from two numbers the API sends.
  6. A row for Edit saved off on a group a person had turned on, so it never waits and keeps its driver.
  7. The one-hour test holds for the hourly run and for restarts too, not only for the first message.
  8. Groups added while the switch is unticked are named as a fifth older-API case, and someone looks through them after the release.
  9. An old tab's Confirm on an unticked box changes nothing, so a waiting group keeps waiting.
  10. A report says "nobody has checked this group" only while that is true; after a person left the group off it says who and when.
  11. The 409 shows under the window's title, in view on a phone.
  12. Leave off and Turn off also clear the learned language and the Telegram account it was counted from.
  13. The 10-minute limit on the bot's answer is held in memory; nothing about it is saved.
- **Security tried again** to turn a group on from Telegram alone, or with the older page or API during a release, and found no way beyond the cases the sheet names.
- The privacy reviewer checked the next part sentence by sentence against the code; it is corrected below.

### The open hole today, while the section stays archived
Checked in the code on dev 55e9ba39, and again by the privacy reviewer in pass 2. This is finding SEC-1, accepted on Dec 25.
- **The archive's reason is true for what the bot posts by itself:** fixed words, that group's own report numbers, and the claims manager's own words.
- **Three things it leaves out:**
  1. **A claim number can reach a group nobody confirmed.** When a claims person saves New claim or Add to a claim on that group's report, the bot's status line there becomes "Claim C-… opened" or "Added to claim C-…" (`claim-bot.ts:53-55`), while the status line setting is on, which is the default. Only the number goes out, but "Added to claim" also tells the group that a claim already existed for the driver or truck in its name. With the status line off the group still learns the report was taken.
  2. **The claims manager's own words** go to every group that turns itself on: the pinned message while pinning is on (the default), and the accident steps and photo lists after someone there taps what happened. Any name or phone number written in them goes too, in the English, Russian and Kyrgyz boxes.
  3. **After Continue it,** the continuing group can add its own messages and photos to the earlier group's open reports, and learns which are open. Continue it also copies the earlier group's Safety link and who confirmed it.
- **What comes in unchecked:** a stranger's text and photos, with their Telegram name, @username and account id, saved as a report under a real driver's name (`claim-intake.ts:119-126, 666-711`); alerts to the claims manager, and to Safety on a tap of Accident; Claude reads and translations that spend the month's limit; the real Safety driver attached to that group by the Link button on a claim (`claims.ts:399-400`); more than 200 fake reports pushing real ones off the list.
- **The switch is on by default** (`1793450000000-ClaimReports.ts:15`). Whether production's is ticked wasn't read.
- **Without a build, the claims manager can:**
  1. Untick "Turn on new driver groups by themselves". New real groups then need Edit, and nobody is told about them.
  2. Confirm or turn off every group marked "from the group name, not confirmed". To turn one off, open Confirm, choose "Something else", untick and save: turned off as "One driver" it keeps the stranger's chosen name. The bot's buttons already in that group still work for up to 24 hours.
  3. Press Continue it only after the dispatcher confirms.
  4. From Telegram doesn't mark reports from unconfirmed groups, so check the group on Groups and keywords before New claim or Add. On a claim, don't press Link while it says "Also links their Telegram group" and a group of that name is unconfirmed: there is no separate button, the one Link does both.
  5. Read the pinned message, accident steps and photo lists, in each language, for names and phone numbers.
- With the switch unticked three doors stay: an unconfirmed group that is already on stays on when the bot is re-added; a same-named group still gets a one-click Continue it; Edit on a group with nothing saved opens with its box ticked.

### Left for the user
1. **Bring section 96 back, or keep it archived?** Recommended: bring back slice 1a at least (2 days), since the hole is wider than "no data goes out" covered.
2. **Split slice 1** (in the sheet as default 4). Recommended. The architect puts 1a nearer 3 days than 2.
3. **Keep section 65's earlier-group handling, or drop it?** Keep: about a third of the rules stay. Drop: a returning group simply waits, and its old reports stay with the old record. The judge recommends dropping it, as rare and the riskiest path. The sheet keeps it until the user decides.
4. **Show the driver's dispatcher in the window** when exactly one Safety driver matches, so "ask the driver's dispatcher" can be done. Recommended; not drawn yet.
5. **Slice 2, the Telegram message.** Recommended to keep: without it nobody is told about a new group.
6. **A bot line when it is added to a group.** Recommended no; dispatch is told at release.
7. The three defaults of Dec 25 and the Russian check stand as before.
8. **Only production can answer:** is the switch ticked, how many groups are on and never confirmed, how many new driver groups a month, and what the three text boxes say.
