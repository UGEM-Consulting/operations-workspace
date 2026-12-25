## Section 96: New driver groups wait for a person

**Status:** designed Dec 25, 2026, reviewed by the panel (docs/reviews/section-96-new-driver-groups-design.md), then **archived by the user the same day: not approved, not to be built unless the user brings it back.** Nothing is built. It changes section 50's approved rule that a group named like a driver group turns on by itself.

**Why:** anyone on Telegram can add the bot to a group and name it "Truck 415 · Sam Stage". Today that group turns on by itself: its messages can become claim reports with files, alert the claims manager, use Claude reads, and the bot pins its how-to there (finding SEC-1 of the Dec 24 review).

Screens: Design System section 96 (NewGroup*Screen, source docs/new-driver-groups/pages107.cjs).

### What changes
| | Today | New |
|---|---|---|
| A new group named like a driver group | on at once, "not confirmed" | off and **waiting** |
| Its messages | reports, files, Claude reads | dropped, as in any group that is off |
| Who turns it on | nobody | the claims manager, the GM or an administrator, with **Turn on** |
| Where they see it | an alert on Groups and keywords | **Driver groups to check**, the first card there; the From Telegram count in the menu; a line on From Telegram; the GM's home; a Telegram message (slice 2) |
| The bot in the group | pins its message at once | quiet, except an answer to /claim or #claim |
| The setting "Turn on new driver groups by themselves" | a switch | gone. Only the name pattern stays: a waiting group does no harm, so there is nothing to switch off |

**The cost:** a real driver's claim sent before someone turns the group on isn't saved. The bot says so, and the driver sends it again.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Insurance and claims manager, GM, administrators | groups to check | turn on, leave off, keep on, turn off, edit |
| Everyone else, IT, Safety, dispatch managers and View only included | nothing | nothing (403, as today) |

### States
- **Waiting** means three things at once: the waiting mark is set, the group is off, and the bot is in it. The card, the counts, the line, the bot's answer and the Telegram message all use this one rule.
- **On, not checked:** a group that turned itself on before this change and nobody confirmed.
- **Checked:** a person decided, on or off. Who and when is kept for both, so a group left off never waits again.

| What happens | Result |
|---|---|
| Turn on / Keep on | on, checked |
| Leave off / Turn off | off, checked. It moves to the list below, and Edit can turn it on any time, so it doesn't ask first |
| Edit saved, on or off | checked |
| It is the earlier group (section 65) | see the window below. Never a button on the row. Edit asks the same question, with the same warning, for any group that looks like an earlier one, also when its name doesn't look like a driver group |
| "Not the same group?" pressed later | this group is off and waiting again. The earlier group stays off with no decision, and waits if the bot is in it or is added back. This never turns a group on |
| The bot is removed | not in the card or the counts |
| The bot is added back | a waiting group waits again. **A group that was on but never checked now waits too**, instead of coming back on. So does one that is off and nobody decided about, if its name looks like a driver group |
| A group is renamed | the name never turns a group on or off. A waiting group shows what its new name says. A group nobody decided about starts waiting when its new name looks like a driver group |
| A waiting group's new name, or a changed name pattern, no longer fits | it keeps waiting. The row says "The name doesn't look like a driver group now", and the fields are empty |
| Telegram gives the group a new id | if both ids have a record, a person's decision beats waiting, and the later decision wins. With no decision, one that is on, not checked stays on, not checked, even if the new id was already waiting. Otherwise it waits |
| Groups that are off when this ships | stay off and don't start waiting |

### On the page
- **Driver groups to check** is the first card, newest first, 10 at a time with Show all. Without any, the card isn't there.
- Each row: the group's name, when the bot was added, the driver, truck and MC its name says, whether it is waiting or already on, and what doesn't fit:
  - "No driver with this name in Safety" (approved or cleared, exactly that name);
  - "Sam Stage already has a group that is on" or "Truck 415 already has a group that is on";
  - "Looks like the earlier group · left Dec 8".
  - With nothing to say: "A driver in Safety has this name". It never says the group is theirs.
- These are worked out when the page opens. They never stop anyone.
- The row's only button is **Check**. It opens the group's window:
  - **The warning is always there,** hints or not: a matching name doesn't prove whose group it is; ask the driver's dispatcher; if they don't know it either, leave it off.
  - The fields are filled in from the name. With exactly one driver of that name in Safety, that driver is chosen.
  - When it looks like an earlier group, the window asks "Is this the earlier group?" and one answer is needed to turn it on. Keep on needs the answer too. Yes: the fields are filled in from that group and locked, and its reports move here. No: it is a new group, and the fields come from its name.
  - A waiting group has **Turn on** and **Leave off**. One already on has **Keep on** and **Turn off**.
  - Leave off and Turn off check no fields and save none.
- Edit on a group that is off opens with its box unticked and the button Save.
- **Focus:** the window opens on its title, so the warning is read next. After a decision, focus goes to the next group's Check, or to "Groups the bot is in" after the last one. A refusal shows in the window.
- On phones the card is a list, with full-width buttons at least 44px high.

### Refused, and why
| When | Answer |
|---|---|
| Someone else changed the group, or it was renamed, while the window was open | 409: "This group changed since you opened it. Reload the page and try again." |
| Turn on for a driver's group without a driver | 400: "Enter the driver.", as today |
| Turn on or Keep on without answering the earlier group question | 400: "Choose whether this is the earlier group." |
| Yes, but the earlier group can't be continued any more | 409, with today's words |

If the bot left while the window was open, the decision is still saved and holds if the bot returns, as Edit does today for groups the bot left.

### Kept, and never kept
- **Kept:** the group's Telegram id and name, as for every group; since when it waits; who decided and when.
- **Only shown, not saved, until Turn on:** the driver, truck and MC read from the name. So a waiting group is never treated as that driver's, and its name is never used to hide words from Claude.
- **Groups already on that nobody checked** have a saved driver name. Linking a claim to Safety skips them until someone checks them. If one starts waiting, its saved driver, Safety link, truck and MC are cleared; its reports stay.
- **Not kept while waiting:** messages, senders, photos, files and the driver's language. Nothing is read for claims, and nothing goes to Claude for claims.
- **Who added the bot isn't kept or shown** (see Not included).

### Messages and alerts
- **In the group,** as a reply to /claim or #claim, in English and Russian since the driver's language isn't known: "This group isn't turned on for claims yet, so nothing was saved. Ask your dispatcher to tell the claims team. When the group is on, send it again with the photos." The same answer in any group that is off and named like a driver group; other groups that are off keep today's. The Russian needs a check by someone who writes it, as in section 66.
- **When turned on:** the pinned message is posted, as today. When pinning is off nothing is posted. The window says so before Turn on, and the message after it says so again: tell the driver the group is on and to send the claim again.
- **Slice 2, to the claims manager, or the GM while there is none** (Telegram only, the same people as for a new report): "A new driver group is waiting. 1 Telegram group named like a driver group is waiting to be turned on for claims. Claims sent there aren't saved until then." Button: Open Groups and keywords.
  - It never repeats the group's name, since a stranger chose it.
  - At once, then at most one an hour for each person. A group that arrives within the hour is told when the hour is up, by a timed check, if it still waits. The count is read when it is sent.
  - A group counts as new when it starts waiting: added, renamed, or back after being on and unchecked. One that was already waiting when the bot left doesn't count again. A message that failed doesn't count as the last one.
  - Skipped when nothing waits any more or the person is no longer the one to tell.

### Migration and rollback
- **Slice 1:** three empty columns on the claims groups: waiting since, and who left it off and when. Rolling back refuses while any group waits, also one the bot has left, or was left off by a person: their decisions would be lost, and those groups could wait again later. So once people have used it, a fault is fixed with a new version, not by rolling back.
- **Slice 2:** one new alert kind, CLAIM_GROUP_WAITING, about the newest waiting group. Rolling back refuses while any such alert exists, as for earlier kinds.

### During the deploy
- **API first,** at a quiet time, for both slices.
- **Older API still running:** it can turn a new group on by itself in those minutes. It then shows as on, not checked. If it turns a waiting group on, the mark stays but the group is on, so it isn't shown as waiting.
- **Older web, new API:** a waiting group shows as Off with Edit. The old window ticks its box by itself when nothing is saved about the group. So for a waiting or left-off group with nothing saved, the new API answers what the name says in the fields it already has (what the group is for, driver, truck, MC). Nothing is saved, and the old window opens filled in with its box unticked. The new Edit is filled in the same way. The old one-click Continue it still works in those minutes, and records who pressed it and when.
- **New web, older API:** it sends no waiting groups, so the page shows as today. When someone saves the name pattern it sends the old switch's value back unchanged, because the older API needs it.
- **The old switch:** the new API still accepts it and ignores it, and leaves its saved value alone for the older API.
- **Slice 2:** an older API that takes an alert left for 10 minutes would send it with a wrong text and link, so this needs a quiet time too.

### Live demo
Groups to check: one that fits, one with no driver in Safety, one that looks like an earlier group, and one that turned itself on.

### Not included
- Showing who added the bot. A later step could say "added by Lee Marsh" for people the workspace knows and "someone the workspace doesn't know" otherwise, without keeping a stranger's name.
- Saving what is sent while a group waits, or marking that someone tried /claim there.
- Leaving many groups off at once, in case someone floods the list with groups. Nothing they send is saved, and the message is still at most one an hour.
- The bot leaving a group that was left off: remove it in Telegram.
- Deleting old records of groups that were never turned on: for Keeping records, later.
- Department and team groups, which IT links with a code.

### Slices
1. **Groups wait** (2 days): the waiting mark, the card, the window, the bot's answer, the counts and the line, the demo. It goes to production on its own, since it closes the hole.
2. **The Telegram message** (1 day), next.

### Defaults to confirm
1. **Groups that turned themselves on before this stay on until someone checks them** (default, confirm). They are in the same card and counts. The hole stays open for those groups until then, so check them on the first day. The other way is to make them all wait, which would refuse real drivers' claims until each is checked.
2. **The switch goes away** (default, confirm). The other way is to keep it, and then nobody is told about new groups while it is off.
3. **The claims manager also gets a Telegram message, at most one an hour** (default, confirm). The other way is only the counts in the workspace, and no slice 2.

Until this is built, the claims manager can untick "Turn on new driver groups by themselves" on Groups and keywords. New groups then stay off, and nobody is told about them. When slice 1 ships, look once through the groups that are off for real drivers' groups added in between.
