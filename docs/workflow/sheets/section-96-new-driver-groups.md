## Section 96: New driver groups wait for a person

**Status:** designed Dec 25, 2026, for approval. Nothing is built. It changes section 50's approved rule that a group named like a driver group turns on by itself.

**Why:** anyone on Telegram can add the bot to a group and name it "Truck 415 · Sam Stage". Today that group turns on by itself: its messages can become claim reports with files, alert the claims manager, use Claude reads, and the bot pins its how-to there (finding SEC-1 of the Dec 24 review).

Screens: Design System section 96 (NewGroup*Screen, source docs/new-driver-groups/pages107.cjs).

### What changes
| | Today | New |
|---|---|---|
| A new group named like a driver group | on at once, "not confirmed" | off, in **New groups waiting**, with the driver, truck and MC from its name filled in |
| Its messages | reports, files, Claude reads | dropped, as in any group that is off |
| Who turns it on | nobody | the claims manager, the GM or an administrator, with **Turn on** |
| How they know | an alert on Groups and keywords | a Telegram message, the From Telegram count in the menu, and a line on From Telegram |
| The bot in the group | pins the how-to at once | silent, except one answer to /claim or #claim. The how-to is posted when the group is turned on |

**The cost:** a real driver's claim sent before someone turns the group on isn't saved. The bot says so, and they send it again. That is why the claims manager is told at once.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Insurance and claims manager, GM, administrators | groups waiting | turn on, leave off, edit, as for every group today |
| Everyone else, IT, Safety, dispatch managers and View only included | nothing | nothing (403, as today) |

### States
- **Waiting:** a new group whose name matches the pattern, while the setting is on. Kept as its own mark, so a group someone left off is never waiting.
- **On:** someone pressed Turn on. It records who and when, as Confirm does today.
- **Off:** someone pressed Leave off, or the name doesn't match. It moves to the list below, where Edit can turn it on any time. Leave off can be undone that way, so it doesn't ask first.
- The bot is removed while the group waits: it goes to Groups the bot left. Added back, it waits again.
- Telegram gives the group a new id: it keeps waiting under the new one.
- **Looks like the earlier group** (section 65) shows on a waiting group too. Continue it takes over the earlier group's settings and ends the wait; Not the same leaves it waiting.
- **Groups already on by themselves and never confirmed stay on** (default, confirm). They keep today's alert and Confirm button, with new words: check each, and turn off any you don't know.

### On the page
- **New groups waiting** is the first card on Groups and keywords, newest first, 10 at a time with Show all. Without any, the card isn't there.
- Each row shows the group's name, when the bot was added, the driver, truck and MC from the name, and what doesn't fit, worked out when the page opens:
  - "No driver with this name in Safety", when no approved or cleared driver has exactly that name;
  - "Truck 415 already has a group that is on".
- These are hints. They never stop anyone, and a group without one can still be a stranger's: the window says so.
- **Check** opens today's group window, already filled in, with **Turn on** and **Leave off**.
- **The setting** becomes "Watch for new driver groups". Off: such a group is listed as off with the others and nobody is told. Whoever has it off now keeps it off.

### Refused, and why
| When | Answer |
|---|---|
| Someone else turned the group on or off meanwhile | 409: "This group changed since you opened it. Reload the page and try again." |
| Turn on for a driver's group without a driver | 400: "Enter the driver.", as today |
| The bot left the group while the window was open | 409: "The bot isn't in this group any more. Reload the page." |
| /claim or #claim while waiting | nothing saved; the bot answers (below) |

### Kept, and never kept
- **Kept:** the group's Telegram id and name, as for every group, and since when it has waited.
- **Not kept while waiting:** messages, senders, photos, files and the driver's language. Nothing goes to Claude.
- **Who added the bot isn't kept or shown** (see Not included).

### Messages and alerts
- **To the claims manager, or the GM while there is none** (Telegram only, the same people as for a new report): "New driver groups are waiting. 2 Telegram groups with a driver's name are waiting to be turned on for claims. Claims sent there aren't saved until then." Button: Open Groups and keywords.
  - It never repeats the group's name, since a stranger chose it.
  - The first goes at once. After that at most one an hour, and only when a group arrived since the last one, so nobody can flood it.
  - Skipped at send time when nothing waits any more or the person is no longer the one to tell.
  - Without Telegram connected, the count in the menu and the line on From Telegram still show it.
- **In the group,** as a reply to /claim or #claim, in English and Russian, since the driver's language isn't known: "This group isn't turned on for claims yet, so nothing was saved. Ask your dispatcher to tell the claims manager, then send it again." The Russian needs a check by someone who writes it, as in section 66.
- **When turned on:** the pinned how-to is posted, as today.

### Migration and rollback
- **Slice 1:** one empty column on the claims groups, since when a group has waited. No existing group starts waiting. Rolling back drops it: the groups stay off and in the list, so nothing is lost and it doesn't refuse.
- **Slice 2:** one new alert kind. Rolling back refuses while any such alert exists, as for earlier kinds.

### During the deploy
- **API first,** at a quiet time, as for every change to how the bot reads.
- **Older API still running:** it can turn a new group on by itself in those minutes. It then shows as on and not confirmed.
- **Older web, new API:** a waiting group shows as Off with Edit, which can turn it on.
- **New web, older API:** it sends no waiting groups, so the page shows as today.
- **Slice 2:** an older API can claim an alert kind it doesn't know only after it has waited 10 minutes.

### Live demo
Three waiting groups: one that fits, one with no driver in Safety, and one for a truck that already has a group. One older group on and not confirmed.

### Not included
- Showing who added the bot. It would help, but it means keeping a Telegram name of someone who may be a stranger.
- Saving what is sent while a group waits, to bring it in later.
- The bot leaving a group that was left off: remove it in Telegram.
- Reminders while a group keeps waiting; the count stays in the menu.
- Department and team groups, which IT links with a code and never turned on by themselves.

### Slices
1. **Groups wait** (1–2 days): the waiting mark, the card, the window, the setting's words, the bot's answer, the menu count, the line on From Telegram, the demo.
2. **The Telegram message** (1 day). Both slices go to production together, so no group waits there unnoticed.

### Defaults to confirm
1. **Groups that turned themselves on before this stay on** until someone checks them (default, confirm). The other way is to make them all wait, which would drop real drivers' claims until each is checked.
2. **The claims manager is told on Telegram, at most once an hour** (default, confirm). The other way is the menu count only.
3. **While a group waits, the bot answers only /claim and #claim** (default, confirm). The other way is full silence, but then a driver could think a claim was sent.

Until this is built, the claims manager can untick "Turn on new driver groups by themselves" on Groups and keywords. New groups then stay off, but nobody is told about them, and groups already on stay on.
