## Section 105: Connect Telegram

**Status:** drawn Dec 31, 2026, waiting for the user's approval. Nothing is built.

**Why:** most staff alerts go by Telegram only. The user agreed on Dec 31, 2026 that connecting is strongly prompted and never a condition for working: phones get lost, Telegram has outages, the accounts are personal, and anyone can block a bot.

Screens: Design System section 105 (TgConnect*Screen, source docs/telegram-connect/pages116.cjs).

### How it works
1. At someone's **first sign-in**, after the password, two-step verification and Google, one more step offers Telegram.
2. They scan a code with their phone, or press Open Telegram, and press Start there. The page notices by itself.
3. **Later** goes on to the workspace. Someone whose role gets alerts then sees a reminder on their home page until they connect.
4. Administrators see in Staff accounts who can't be reached.
5. Urgent alerts also go to a group, so they never wait for one person.

### Who can see and do what
| Role | The step | The reminder on their home page |
|---|---|---|
| System administrator, GM, Dispatch manager, IT specialist, Safety Director, Safety Manager, Insurance and claims manager, Recovery manager | yes, with Later | until they connect |
| Team lead, Safety lead | yes, with Skip for now, while private help requests to IT are on | never, because they get no alerts |
| The same two, when they can also run load recoveries | yes, with Later | until they connect |
| View only, the emergency administrator | no | no |
| Applicants and drivers | unchanged: Telegram stays their choice | no |

- **One rule in the API:** alertsFor already lists what each person gets. A list with something in it means the reminder shows. The web keeps no list of roles.
- **Staff accounts** shows Telegram to administrators only, as the page is today.

### States
| State | What it means | What moves it on |
|---|---|---|
| Not connected | no chat | Start in Telegram, with their link |
| Connected | the bot can write to them | Disconnect or /stop: Not connected. Blocking the bot: Blocked |
| Blocked | they blocked the bot, or that Telegram account was closed | Unblocking, or connecting again: Connected |

- **How we know it is blocked:** Telegram tells the bot at once when someone blocks or unblocks it, and refuses a message to them. Either sets it. Connecting again, unblocking, or a message that arrives clears it.
- **Blocked counts as not reachable everywhere** a rule asks if someone is on Telegram: who gets IT's alerts, Cover when IT is away, the email instead of a Safety reminder, and the two rules under Urgent alerts. One shared condition, beside IT_ALERT_RECIPIENTS_SQL.

### The step
- **First sign-in** means that the account had no last sign-in when this one finished. So it also works for a sign-up link (section 104), where the person chose their own password. A password reset later doesn't show it again.
- The answer to the sign-in, and to the Google step, says `telegramStep`. An older web ignores it and goes on as today. The page is /login/connect-telegram.
- **The page makes one link as it opens,** and shows it as a code to scan (made by the API, as the two-step code is) and as Open Telegram. On a phone there is only the button.
- **It asks every 5 seconds** if they are connected, only while the page is in view and until the link ends. Check now reads the bot's messages at once, as Check connection does today, with the same limit.
- **When connected** it shows the Telegram username, or that the account has none, with Use another account. Anyone who scans the code gets the alerts, so the person checks that it is theirs.
- **The same parts** are used in the step, in the window from the home page, and in Account security.
- **Closing the page** loses nothing: they are signed in already.

### The reminder
- At the top of the page they land on after signing in, under its title. One place in the workspace's layout draws it, not each page.
- It says what they would hear about, in their role's words, and has one button. It can't be closed. It goes when they connect.
- Blocked: "The bot can't message you", with Connect again. The same link also unblocks the bot.
- It isn't shown while Telegram isn't set up, or when the connection can't be read.

### Staff accounts
- A Telegram column: Connected, Not connected, Blocked, or No alerts for a role that gets none and isn't connected. An inactive account shows a dash.
- An alert above the list says how many active people miss their alerts, with Show them. A Telegram filter does the same.
- It never shows a Telegram username, number or chat.
- The workspace can't message these people for the administrator. They see the reminder; the administrator can also ask them.

### Urgent alerts
| Urgent alert | Group |
|---|---|
| Remove access now | IT |
| Urgent help request | IT |
| The emergency administrator signed in, an administrator account changed | IT, and administrators as today (choice 2) |
| Accident reported | Safety |
| Insurance asks Safety to record an accident | Safety, and people as today |
| New load recovery | Load recovery |
| Claim report from Telegram, claim date close, footage to save | Claims, a new group, and people as today (choice 1) |

Three rules, in alertTargets and the group sender, where the choice is made today:
1. **An urgent alert always goes to its group,** when one is linked. An administrator can choose Group only or Group and people, not People only.
2. **An alert for people when none of them can be reached goes to its group instead.** Only alerts that name nobody. The daily Safety reminders name drivers, so they never do.
3. **An urgent message the group didn't get goes to its people,** as Load recovery's does today.

- With no group linked, an urgent alert goes to people, and Admin › Telegram says which groups are missing.
- **The Claims group** only gets messages, as the Load recovery group does. Nothing written there is read or kept, IT help and keyword reading are off, and it can't take claim reports. The COI and policy reminders go there too, though they aren't urgent.

### Refused, and why
| When | What the person sees |
|---|---|
| The link is over 30 minutes old | "This code has ended", with Get a new code |
| More than 10 links in an hour | "Too many new codes. Try again in an hour." Later still works |
| The workspace can't be reached | "We can't check right now", with Try again. Later still works |
| Telegram isn't set up | the step and the reminder aren't shown |
| Their Telegram was connected to another workspace account | it moves here, as today. The bot says "Your other workspace account no longer gets alerts here." |

**Nothing is ever refused for not having Telegram.** No page, button or sign-in asks if someone is connected.

### Keyboard and screen readers
- The step's title takes the focus. The code has a text that says what it does, and Open Telegram does the same without a camera.
- "Waiting for you to press Start" is a status line, said once and not every 5 seconds. When connected, the focus goes to the new title.
- The window from the home page gives the focus back to the page's title once the reminder is gone.
- Every state in Staff accounts is a word, not only a colour.

### Kept, and never kept
- **New:** when the chat was found blocked (`staff_telegram_links."blockedAt"`). It is cleared when they can be reached, and goes with the connection.
- **As today:** the chat's number, the username if there is one, and when it was connected.
- **Never:** a phone number, a contact list, or anything they write to other people. Telegram gives a bot none of these unless the person sends them.
- The step says so, and says that administrators see only whether someone is connected. The Safety roles and the GM also read that Safety reminders name drivers, so they keep their phone locked.
- Telegram is a personal account, so the step never asks anyone to make one.

### Messages and alerts
- The bot's answer to Start stays: "Connected. You will get UGEM Workspace alerts here. Send /stop to turn them off."
- The new group lines name nobody: "2 claim reports from Telegram.", "1 claim date is close.", "Save the footage for 1 new claim.", "Insurance asks Safety to record 1 accident.", "The emergency administrator signed in.", "An administrator account was changed."
- No email, and no message to anyone who hasn't connected: Telegram doesn't let a bot write first.

### Migration and rollback
- **Slice 2:** `staff_telegram_links."blockedAt"`, empty for everyone. The rollback refuses while any is set.
- **Slice 4:** the new group purpose CLAIMS in the checks of telegram_groups and telegram_group_link_codes, with IT help refused for it. The rollback refuses while such a group or code exists.
- Slices 1 and 3 need none.

### During the deploy
- **Slice 1:** any order. An older API sends no `telegramStep`. An older web ignores it. The reminder uses what GET staff/telegram sends today.
- **Slice 2:** the API first. Without the new field, Staff accounts hides the column.
- **Slices 3 and 4:** an older API would post a group line it has no words for, so deploy at a quiet time, as for every new group alert.

### Live demo
A dispatch manager who isn't connected, a claims manager who blocked the bot, everyone else connected. The code is a drawing and Connect always works.

### Not included
- Making Telegram a condition for anything, or asking for a phone number.
- Emailing staff about alerts, or a message from the bot to someone who never pressed Start.
- Existing staff aren't taken through the step: the reminder on their home page does it (choice 3).
- One Telegram account for two workspace accounts.
- Choosing alerts, quiet hours and buttons in alerts (docs/telegram-connect/ideas.md).
- The GM's own page: the GM sees Admin › Telegram, not Staff accounts, as today.

### Slices
1. **The step, the window and the reminder** (2 to 3 days). No migration.
2. **Blocked, and Staff accounts** (2 days).
3. **Urgent alerts always reach a group** (2 days): the three rules, and Insurance's ask, the emergency account and administrator changes in their groups.
4. **The Claims group** (1 to 2 days).

Section 104 changes the first sign-in and Staff accounts too. Build slices 1 and 2 after it, from the newest dev.

### Decisions
1. Urgent claims alerts: **a Claims group (default),** or no new group, with the GM told whenever no claims manager can be reached.
2. The emergency account's sign-in and administrator changes: **IT's group too (default),** or administrators only, as decided in sections 67 and 92.
3. Staff who already have an account: **only the reminder (default),** or the step once at their next sign-in as well.
4. Team leads and Safety leads: **the step once and no reminder (default),** or no step.
