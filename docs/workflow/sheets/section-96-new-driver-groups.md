## Section 96: New driver groups wait for a person

**Status:** designed Dec 25, 2026, reviewed by the panel, then **archived by the user the same day: not approved, not to be built unless the user brings it back.** Reviewed again on Dec 28 at the user's request (docs/reviews/section-96-new-driver-groups-design.md); that review's 17 fixes are written in below. Nothing is built. It changes section 50's approved rule that a group named like a driver group turns on by itself.

**Why:** anyone on Telegram can add the bot to a group and name it "Truck 415 · Sam Stage". Today that group turns on by itself: its messages can become claim reports with files, alert the claims manager, use Claude reads, and the bot pins its how-to there (finding SEC-1 of the Dec 24 review). What that exposes today is listed in the review report.

Screens: Design System section 96 (NewGroup*Screen, source docs/new-driver-groups/pages107.cjs).

### What changes
| | Today | New |
|---|---|---|
| A new group named like a driver group | on at once, "not confirmed" | off and **waiting** |
| Its messages | reports, files, Claude reads | dropped, as in any group that is off |
| The bot's buttons there | work in any group, on or off | closed once a group stops being on (see Kept, and never kept) |
| Who turns it on | nobody | the claims manager, the GM or an administrator, with **Turn on** |
| Where they see it | an alert on Groups and keywords | **Driver groups to check**, the first card there; the From Telegram count in the menu; a line on From Telegram; the GM's home; a Telegram message (slice 2) |
| The bot in the group | pins its message at once | quiet, except an answer to /claim or #claim, at most once in 10 minutes for each group |
| The setting "Turn on new driver groups by themselves" | a switch | gone. Only the name pattern stays: a waiting group does no harm, so there is nothing to switch off |
| Today's words on the page | the alert "N new driver groups to confirm", the row's "from the group name, not confirmed" and its button Confirm | gone. The one word is **checked** |

**The cost:** a real driver's claim report sent before someone turns the group on isn't saved, and the driver gets no accident first steps or photo lists there. The bot says nothing was saved, and the driver sends it again.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Insurance and claims manager, GM, administrators | groups to check | turn on, leave off, keep on, turn off, edit |
| Everyone else, IT, Safety, dispatch managers and View only included | nothing | nothing (403, as today) |

### States
Four names, each worked out in one place in the API. The page never works one out itself: the list sends each group's state and what its name says.
- **Waiting** means three things at once: the waiting mark is set, the group is off, and the bot is in it.
- **On, not checked:** the group is on and no person confirmed it. It turned itself on before this change.
- **To check** is waiting plus on, not checked. The card, the menu count, the line on From Telegram and the GM's row count this. The Telegram message (slice 2) counts waiting groups only.
- **Checked:** a person's decision is in effect. The group is on with a confirmer, or it is off and a person left it off or turned it off after it was last confirmed. Who and when is kept for both, so a group left off never waits again.
- **Nobody decided:** every other group that is off. That includes groups that were off, or were turned off, before this ships, and an earlier group that another group continues.

Every decision clears the waiting mark. The bot's answer in the group doesn't use these names: it goes to any group that is off and named like a driver group (see Messages and alerts).

| What happens | Result |
|---|---|
| Turn on / Keep on | on, checked |
| Leave off / Turn off | off, checked. It moves to the list below, and Edit can turn it on any time, so it doesn't ask first. It saves only who and when. A driver, Safety link, truck and MC that no person entered are cleared |
| Edit saved, on | on, checked |
| Edit saved, off, for a group no person ever turned on | off, checked. Only who and when is kept; the driver, truck and MC in the window aren't saved |
| It is the earlier group (section 65) | see the window below. Never a button on the row. Edit asks the same question, with the same warning, for any group that looks like an earlier one, also when its name doesn't look like a driver group |
| "Not the same group?" pressed later | this group is off and waiting again. The earlier group stays off, and nobody decided about it. It never turns on by this. It waits only by the bot's-return rule below, and its row says which group continued it |
| The bot is removed | not in the card or the counts |
| The bot is added back | a waiting group waits again. **A group that was on but never checked now waits too**, instead of coming back on. So does a group nobody decided about, if its name looks like a driver group; an earlier group that another group continues is one of these, and both rows then say so |
| A group is renamed | the name never turns a group on or off. A waiting group shows what its new name says. A group nobody decided about starts waiting when its new name looks like a driver group |
| A waiting group's new name no longer fits | it keeps waiting. The row says "The name doesn't look like a driver group now", and the fields are empty |
| The name pattern is changed | it never starts or ends waiting. Groups show what the new pattern reads from their names |
| Telegram gives the group a new id, and only the old id has a record | nothing changes |
| Telegram gives the group a new id, and both ids have a record | a person's decision beats waiting, and the later decision wins. With no decision, one that is on, not checked stays on, not checked. Otherwise it waits only if either record was waiting, and keeps the earlier time; if neither was, it stays off and nobody decided |
| Groups that are off when this ships | stay off and don't start waiting. Nobody decided about them, so one waits later if it is renamed to a driver group's name, or the bot is added back and its name fits |

When a group starts waiting, its saved driver, Safety link, truck, MC and learned language are cleared. Its reports stay.

### On the page
- **Driver groups to check** is the first card, newest first, 10 at a time with Show all. Without any, the card isn't there.
- Each row: the group's name, when the bot was added, its reports if it has any, the driver, truck and MC its name says, its state ("Off, waiting" or "On, not checked"), and what doesn't fit:
  - "No driver in Safety has this name" (approved or cleared, exactly that name);
  - "2 drivers in Safety have this name";
  - "Sam Stage already has a group that is on" or "Truck 415 already has a group that is on";
  - "Another group to check has this name", on both rows;
  - "Looks like the earlier group · left Dec 8", only when a person had checked that earlier group.
  - With nothing to say: "A driver in Safety has this name". It never says the group is theirs.
- These are worked out when the page opens. They never stop anyone.
- The row's only button is **Check**. It opens the group's window:
  - **The warning is always there,** hints or not: a group's name doesn't prove whose group it is; ask the driver's dispatcher; if they don't know it either, leave it off. With "Another group to check has this name", it adds: ask the dispatcher when they added the bot.
  - The fields are filled in from the name. The driver is today's picker. With exactly one driver of that name in Safety, that driver is picked ("Linked to Safety"). With two or more, nobody is picked and the picker opens on the name. The truck stays the one in the group's name; a line says so when Safety's unit for the driver differs.
  - When it looks like an earlier group, the window asks "Is this the earlier group?" and one answer is needed to turn it on. Keep on needs the answer too.
    - Yes: the earlier group's driver, truck and MC show as plain words under the question ("From the earlier group: …. Change them later with Edit."), the fields are hidden, and its reports move here.
    - No: it is a new group, and the fields come from its name.
  - A waiting group has **Turn on** and **Leave off**. One already on has **Keep on** and **Turn off**. Cancel decides nothing: the group keeps waiting.
  - Leave off and Turn off check no fields and save none.
  - Enter in a field doesn't press Turn on or Keep on.
- **Edit shows the same warning and hints** whenever it would turn on a group that no person has turned on: a left-off group, a group nobody decided about, a group the bot left. It opens with its box unticked and the button Save.
- A left-off group's row and its window say "Left off by Dana Brooks · Dec 22".
- A group in the list below that looks like an earlier one keeps its line "Looks like the earlier group · left Dec 8", without buttons. Its Edit asks the question.
- **A report from a group nobody turned on** (From Telegram, and New claim from it): it shows the group's name and "nobody has checked this group", never "Robin Cole's group". New claim fills in no driver, truck or MC from it, and no "Looks like" claim is suggested from the name. The same holds for reports that stay after their group starts waiting.
- **After a decision,** the result shows as a line above the cards that stays until the next decision or until the page is left. It is announced to screen readers, and it is never the short pop-up message other saves use, because it can carry an instruction (tell the driver).
- **Focus:** the window opens on its title, and the warning is announced with it (it is part of what the window is described by). After a decision, focus goes to the next group's Check; after the bottom row, to the row above; after the last one, to "Groups the bot is in".
- **Where a refusal shows:**
  - "Enter the driver." on the Driver field, with focus there;
  - "Choose whether this is the earlier group." under the question, with focus on its first answer;
  - both 409s at the top of the window, announced.
- On phones the card is a list, with full-width buttons at least 44px high. Each row's line reads "From the name: Sam Stage · Truck 415 · Stage Freight".

### Refused, and why
| When | Answer |
|---|---|
| Someone else changed the group while the window was open | 409: "This group changed since you opened it. Reload the page and try again." |
| The group was renamed while the window was open | the same 409 for Turn on, Keep on and Yes. **Leave off and Turn off are never refused for a rename,** so whoever owns the group can't block them by renaming it |
| Turn on for a driver's group without a driver | 400: "Enter the driver.", as today |
| Turn on, Keep on or Edit's save without answering the earlier group question | 400: "Choose whether this is the earlier group." |
| Yes, but the earlier group can't be continued any more | 409, with today's words |
| The older page's one-click "Continue it" (see During the deploy) | 409: "This group changed since you opened it. Reload the page and try again.", always |

If the bot left while the window was open, the decision is still saved and holds if the bot returns, as Edit does today for groups the bot left.

### Kept, and never kept
- **Kept:** the group's Telegram id and name, as for every group; since when it waits; who decided and when.
- **Only shown, not saved, until Turn on:** the driver, truck and MC read from the name. So a waiting group is never treated as that driver's, and its name is never used to hide words from Claude.
- **Groups already on that nobody checked** have a saved driver name. **Linking a claim to Safety "everywhere", and its count, take only groups a person turned on.** If such a group starts waiting, or gets Leave off or Turn off, its saved driver, Safety link, truck and MC are cleared; its reports stay. A Safety link made on one before this ships is ignored by the Accident alert until a person turns the group on.
- **Not kept while waiting:** nothing new. No messages, senders, photos, files or the driver's language. Nothing is read for claims, and nothing goes to Claude for claims. Reports saved earlier stay.
- **When a group stops being on** (it starts waiting, Leave off, Turn off): its open questions close and forget the photos they held, the kind buttons on its reports close, a tap there answers "This question has closed." and changes nothing, and the bot edits none of its messages there.
- **Who added the bot isn't kept or shown** (see Not included).

### Messages and alerts
- **In the group,** as a reply to /claim or #claim, in English and Russian since the driver's language isn't known: "This group isn't turned on for claims yet, so nothing was saved. Ask your dispatcher to tell the claims team. When the group is on, send it again with the photos."
  - The same answer in any group that is off and named like a driver group; other groups that are off keep today's.
  - At most once in 10 minutes for each group, so nobody can make the bot answer without end.
  - The Russian needs a check by someone who writes it, as in section 66.
- **When turned on:** the pinned message is posted, as today. When pinning is off nothing is posted. The window says so before Turn on, and the line after it says so again, both with the same words: "tell the driver the group is on and to send again anything sent before".
- **Slice 2, to the claims manager, or the GM while there is none** (Telegram only, the same people as for a new report):
  - One group: "A new driver group is waiting. 1 Telegram group named like a driver group is waiting to be turned on for claims. Claim reports sent there aren't saved until then."
  - More: "Driver groups are waiting. 3 Telegram groups named like driver groups are waiting to be turned on for claims. Claim reports sent there aren't saved until then."
  - Button: Open Groups and keywords. It never repeats a group's name, since a stranger chose it.
  - At once, when nothing was queued for that person in the last hour. Otherwise the insurance reminders' timed run (hourly) sends it, if a group still waits. Both go through one step that holds that run's lock, so two never go out together.
  - A group counts as new whenever its waiting mark is set after the last message queued for that person, sent or not. A message that failed is tried again only by the outbox's own tries, so a person who can't be reached isn't queued for again and again.
  - The count is read when it is sent. Skipped when nothing waits any more or the person is no longer the one to tell.

### Migration and rollback
- **Slice 1:** three empty columns on the claims groups: waiting since, and who left it off and when. No rule in the database ties them to on or off, because the older API turns groups on without knowing them. Rolling back refuses while any group waits, also one the bot has left, or was left off by a person: their decisions would be lost, and those groups could wait again later. So once people have used it, a fault is fixed with a new version, not by rolling back.
- **Slice 2:** one new alert kind, CLAIM_GROUP_WAITING, about the newest waiting group. Rolling back refuses while any such alert exists, as for earlier kinds.

### During the deploy
- **Before deploying the API:** untick "Turn on new driver groups by themselves". The older API follows the switch and the new one ignores it, so no group turns itself on while both run.
- **API first,** at a quiet time, for both slices.
- **Older API still running** (it is also the one reading Telegram until it stops). Four things it still does its old way:
  - A group nobody decided about, renamed to a driver group's name, doesn't start waiting.
  - A group that was on and never checked comes back on when the bot is added back.
  - Its "Not the same group?" turns the earlier group on again, and leaves this one off without the waiting mark.
  - If it turns a waiting group on, the mark stays but the group is on, so it isn't shown as waiting.
- **Older web, new API,** until the web is deployed and open tabs are reloaded:
  - A waiting group shows as Off with Edit. The old window ticks its box by itself when nothing is saved about the group. So for every waiting or left-off group with nothing saved, the new API answers "one driver" as what the group is for, with what the name says in the fields it already has. Nothing is saved, and the old window opens with its box unticked. This holds also when the name gives no driver: ticking and saving is then refused with "Enter the driver."
  - The old one-click Continue it is refused with a 409 that says to reload.
  - The old Edit, ticked and saved by a person, still turns a waiting group on without the new warning. An Edit save for a group that looks like an earlier one is refused without the answer.
- **New web, older API:** it sends no waiting groups, so the page shows as today. When someone saves the name pattern it sends the old switch's value back unchanged, because the older API needs it.
- **The old switch:** the new API still accepts it and ignores it, and leaves its saved value alone for the older API.
- **The menu count:** groups to check are sent as their own number, never inside the reports count, so the older web's GM home doesn't show them as "Reports from Telegram waiting".
- **After the older API has stopped:** look once through the groups that are off, and through groups turned on that day, for anything the four cases above left.
- **Slice 2:** an older API that takes an alert left for 10 minutes would send it with a wrong text and link, so this needs a quiet time too.

### Live demo
Groups to check: one that fits, one with no driver in Safety, one that looks like an earlier group, one that turned itself on, and two with the same name. In the list below: one a person left off.

### Not included
- Showing who added the bot. A later step could say "added by Lee Marsh" for people the workspace knows and "someone the workspace doesn't know" otherwise, without keeping a stranger's name.
- Saving what is sent while a group waits, or marking that someone tried /claim there.
- Leaving many groups off at once, in case someone floods the list with groups. Nothing they send is saved, and the message is still at most one an hour.
- The bot leaving a group that was left off: remove it in Telegram.
- Deleting old records of groups that were never turned on: for Keeping records, later.
- Department and team groups, which IT links with a code.
- A message in the group when the bot is added. The bot stays quiet in a group nobody checked; dispatch is told at release that a new truck group now needs the claims team to turn it on.

### Slices
The Dec 28 review found slice 1 was about a week of work, not 2 days, so it is split. Each goes to production on its own.
1. **1a, the bot never turns a group on** (2 days). It closes the hole.
   - The waiting mark and the columns; a new group, the bot's return, a new id and "Not the same group?" never turn a group on.
   - The bot's answer and its 10-minute limit; taps closed in groups that aren't on.
   - Link everywhere takes only groups a person turned on.
   - Leave off and Turn off; the older page's Continue it refused.
   - On the page: today's alert reworded, a Check button that opens today's window with its box unticked, the warning and Leave off; the switch gone.
2. **1b, the card and the window** (3 days). Driver groups to check with its hints, the earlier group question in the window and in Edit, the counts and the line on From Telegram, the GM's row, reports from groups nobody turned on, the phone list, the demo.
3. **2, the Telegram message** (1 day).

### Defaults to confirm
1. **Groups that turned themselves on before this stay on until someone checks them** (default, confirm). They are in the same card and counts. The hole stays open for those groups until then, so check them on the first day. Their reports say "nobody has checked this group" until then. The other way is to make them all wait, which would refuse real drivers' claim reports until each is checked.
2. **The switch goes away** (default, confirm). The other way is to keep it, and then nobody is told about new groups while it is off.
3. **The claims manager also gets a Telegram message, at most one an hour** (default, confirm). The other way is only the counts in the workspace, and no slice 2. Then nobody is told about a new group, and it stays off until someone opens the workspace.
4. **Slice 1 is split in two** (default, confirm), so the hole closes after 2 days of work. The other way is one slice of about a week.

Until this is built, the claims manager can untick "Turn on new driver groups by themselves" on Groups and keywords. New groups then stay off, and nobody is told about them. The review report lists what else to do meanwhile.
