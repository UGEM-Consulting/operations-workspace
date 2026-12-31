## Section 105: Connect Telegram

**Status:** approved by the user on Dec 31, 2026 as drawn, with the default for all four choices. Slice 1a is built (Dec 31); the rest is not.

**Why:** most staff alerts go by Telegram only. The user agreed on Dec 31, 2026 that connecting is strongly prompted and never a condition for working: phones get lost, Telegram has outages, the accounts are personal, and anyone can block a bot.

Screens: Design System section 105 (TgConnect*Screen, source docs/telegram-connect/pages116.cjs). Review: docs/reviews/section-105-connect-telegram-design.md.

### How it works
1. At someone's **first sign-in**, after the password, two-step verification and Google, one more step offers Telegram.
2. They scan a code with their phone, or press Open Telegram, and press Start there. The page notices by itself.
3. **Skip for now** goes on to the workspace. They then see a reminder on their home page until they connect.
4. Administrators see in Staff accounts who can't be reached.
5. Urgent alerts also go to a group, so they never wait for one person.

### Who can see and do what
| Role | The step | The reminder on their home page |
|---|---|---|
| System administrator, GM, Dispatch manager, IT specialist, Safety Director, Safety Manager, Insurance and claims manager | yes | until they connect |
| Recovery manager, and anyone who can also run load recoveries | yes | until they connect. They are only a backup while the choice is Group only and the group works, and the reminder says so. Otherwise they miss alerts like the others |
| Team lead, Safety lead | no (choice 4) | no, because they get no alerts. They can connect in Account security |
| View only, the emergency administrator | no | no |
| Applicants and drivers | unchanged: Telegram stays their choice | no |

- **One rule in the API:** alertsFor already lists what each person gets. GET staff/telegram adds what the reminder should say: nothing, missing alerts, a backup, or blocked. The web keeps no list of roles.
- **Staff accounts** shows Telegram to administrators only, as the page is today.

### States
| State | What it means | What moves it on |
|---|---|---|
| Not connected | no chat | Start in Telegram, with their link |
| Connected | the bot can write to them | Disconnect or /stop: Not connected. Blocking the bot: Blocked |
| Blocked | they blocked the bot, or that Telegram account was closed | Unblocking, or connecting again: Connected |

- **How the workspace knows:** Telegram tells the bot when someone blocks or unblocks it, and refuses a message to them. Either sets it.
- **What clears it:** only a private message to the bot, an unblock in the private chat, a private message that arrived, or a new connection. Writing in a group doesn't.
- **Blocked means `"blockedAt" >= "linkedAt"`,** so a new connection always counts, also one an older API made.
- **Late results:** a send changes the state only if the chat and its state are the same as when the send began. One helper does it, for the alert senders and the Safety reminders.

**Two kinds of question about this table, never mixed:**
- **Can they be reached?** Ignores blocked people. One shared condition beside IT_ALERT_RECIPIENTS_SQL, used by: IT's alerts, cover when IT is away, administrator alerts and Security's "administrators are told", claims alerts, accident alerts, truck groups, Load recovery's fallback, the Safety reminders, the reminder and Staff accounts.
- **Who wrote this?** Still knows blocked people. Used by help requests and claim reports. Someone who blocked the bot is still staff in a group.

A skipped alert to a blocked person says BLOCKED, and System health explains it as "They blocked the bot", not "They haven't connected".

### The step
- **First sign-in** is decided once, before the sign-in saves the new last sign-in time. A mark in the session keeps it, and it survives linking Google. So Linked and Skip for now on the Google step both ask the API for the next page.
- It works for a sign-up link too (section 104). The list at the top shows only the steps that person had.
- A password reset later doesn't show it again.
- The sign-in's answer says `telegramStep`. An older web ignores it. The page is /login/connect-telegram. Opened later, it goes to the person's home page.
- **On a computer** there is a code to scan and Open Telegram on this computer. **On a phone** only Open Telegram, and the words say link, not code. CSS chooses, never a width check after loading, so a phone never flashes the computer's version.
- **A link is made only when the step or the window opens.** It works once, for 30 minutes. A new one cancels that person's unused ones. The API reads the bot's messages first, so a reload just after Start doesn't lose the connection.
- **It asks every 5 seconds** if they can be reached, only while the page is in view, and at once when it comes back into view. Check now reads the bot's messages at once, with today's limit.
- **When connected** it shows the Telegram username, or that the account has none, and says: "Your own Telegram should now say Connected. If it doesn't, press Use another account." The first scan wins, so the person has to check.
- **Closing the page** loses nothing: they are signed in already.

### A connected chat is more than alerts
It also counts as that person when it asks IT for help, and an IT specialist's chat can work on requests. So **Disconnect, /stop, Use another account and connecting a different chat** also stop IT's answers to the old chat, the same way Secure account does (section 92). Their open requests stay with IT, and the note on the ticket says that they changed their Telegram.

An unlocked phone still can't sign in, approve, or open a record: every link in an alert needs a workspace sign-in.

### The reminder
- **Above the page's title,** on the page they land on after signing in. The workspace's frame draws it, so no page has its own.
- It says what they would hear about, in their role's words, and only alerts that reach people today. The step uses the same words. The Safety roles read that document reminders come by email until they connect.
- It can't be closed. It goes when they connect.
- Blocked: "The bot can't message you", with Connect again. That window explains how to unblock, and waits until the bot can reach them.
- It isn't shown while Telegram isn't set up, or when the connection can't be read.
- Expiring documents' own Telegram prompt is replaced by the same words and opens the same window.

### The window, and Account security
- Connect Telegram opens the same parts in a window. Once connected it stays open until they press Done, so they check the account first.
- Account security uses the same words: Connected, Not connected, Blocked. Its button opens the same window. Check now replaces Check connection.
- A role with no alerts reads what connecting is for: "send /it and what's wrong to the bot. IT, administrators and the GM can read it. Never send a password." Once connected: "You can ask IT for help from this Telegram account", never that alerts come there.

### Staff accounts
- A Telegram column: Connected, Not connected, Blocked, or No alerts for a role that gets none and isn't connected. An inactive account shows a dash.
- An alert above the list says how many active people miss their alerts. Someone who is only a backup isn't counted.
- **Show them** sets Active and the Telegram filter, and clears the search and the role, so the list matches the number. The role filter stays.
- It never shows a Telegram username, number or chat.
- The bot can't message these people. They see the reminder, and the administrator can ask them.

### Urgent alerts
| Urgent alert | Group |
|---|---|
| Remove access now | IT |
| Urgent help request | IT |
| The emergency administrator signed in, an administrator account changed | IT, and always every administrator (choice 2) |
| Accident reported | Safety |
| Insurance asks Safety to record an accident | Safety |
| New load recovery | Load recovery |
| Claim report from Telegram, claim date close, footage to save | Claims, a new group (choice 1) |

1. **An urgent alert always goes to its group,** when one is linked. The administrator's choice only decides if people get it too.
   - Today's rows and saved choices stay. Some rows hold urgent and ordinary alerts, so the row says which part is urgent. A saved People only acts as Group and people for the urgent part.
   - Administrator alerts are always Group and people. Nobody can switch the people off.
2. **An alert for people goes to its group when none of them can be reached.** Checked when it is queued, and again when the last person's message fails for good.
   - Only for kinds on a list that have a group line without names. Never: the daily Safety reminders (they name drivers), the password notice (it names a group), and Removals a full day overdue (IT gets its own line).
3. **An alert the group didn't get goes to its people,** each with that alert's own rule for who. Unlinking a group counts too. Load recovery does this today. Not for Safety's weekly summary, which has its own list of people, or for the onboarding updates, which have no people to go to.

- **Once each way:** an alert moves from people to the group at most once, and from the group to people at most once. It keeps its first time, and a lock stops two failures from moving it twice.
- **Before sending,** both senders ask if it is still needed, so a group isn't asked for something already done.
- **Claims alerts go to the GM too** while no claims manager can be reached. Today it is only while there is no claims manager.
- Admin › Telegram names the groups that urgent alerts still need.

**The Claims group** (choice 1) only gets messages, as the Load recovery group does. Nothing written there is read or kept, IT help and keyword reading are off, and it can't take claim reports. One shared check covers both groups in every place. Its lines are counts, never a claim number or a company.

### Refused, and why
| When | What the person sees |
|---|---|
| The link is over 30 minutes old | "The code expired" (on a phone, "The link expired"), with Get a new code |
| More than 10 links in an hour | "Too many new codes. Try again in an hour." Skip for now still works |
| The workspace can't be reached | "Couldn't check right now", with Try again. Skip for now still works |
| Telegram isn't set up | the step and the reminder aren't shown |
| Their Telegram was connected to another workspace account | it moves here, as today. The bot says "Your other workspace account no longer gets alerts here." |

**Nothing is ever refused for not having Telegram.** No page, button or sign-in asks if someone is connected.

### Keyboard and screen readers
- The step's title takes the focus. The code has a text that says what it does, and Open Telegram does the same without a camera.
- "Waiting for you to press Start" is a status line, said once and not every 5 seconds. When connected, the focus goes to the new title.
- The answer to Check now is a status line, said again at each press. An expired code and a failure are announced.
- When the button someone is on goes away, the focus moves to what replaces it: Get a new code, then Open Telegram once there is a new one.
- Use another account puts the focus on its question. Keep it gives it back. Disconnect moves it to the step's title.
- Done gives the focus to the page's title, because the reminder is gone.
- Show them moves the focus to the Telegram filter and says "2 people miss their alerts".
- Buttons are at least 40px high on phones. Every state is a word, not only a colour.

### Kept, and never kept
- **New:** when the chat was found blocked (`staff_telegram_links."blockedAt"`). It goes with the connection.
- **As today:** the chat's number, the username if there is one, and when it was connected. Making an account inactive keeps them and stops the alerts.
- **As today, and the step now says so:** the bot keeps what someone writes to it, and messages about IT problems and claims in company groups. The staff who work on them, administrators and the GM see the person's name and Telegram username.
- **Never:** a phone number, a contact list, or private chats with other people. Telegram gives a bot none of these.
- In Staff accounts, administrators see only whether the bot can reach someone.
- The Safety roles and the GM also read that Safety reminders name drivers, so they keep their phone locked.
- Telegram is a personal account, so the step never asks anyone to make one.

### Messages and alerts
- The bot's answer to Start stays: "Connected. You will get UGEM Workspace alerts here. Send /stop to turn them off." For a role with no alerts: "You can ask IT for help here: send /it and what's wrong. Never send a password. Send /stop to disconnect."
- New group lines, which name nobody: "2 claim reports from Telegram.", "1 claim date is close.", "Save the footage for 1 new claim.", "1 COI or insurance policy is about to expire.", "Insurance asks Safety to record 1 accident.", "The emergency administrator signed in.", "An administrator account was changed."
- IT's group gets no button on the last two, because only administrators can open Security. Administrators' own messages keep it.
- No email, and no message to anyone who hasn't connected: Telegram doesn't let a bot write first.

### Migration and rollback
- **Slice 2:** `staff_telegram_links."blockedAt"`, empty for everyone. The rollback refuses while any is set.
- **Slice 4:** the new group purpose CLAIMS in the checks of telegram_groups and telegram_group_link_codes, with IT help refused for it. The rollback refuses while such a group (unlinked too), a code, a saved choice or a group message exists.
- Slices 1a, 1b, 3a and 3b need none.

### During the deploy
- **Slices 1a and 1b:** any order. An older API sends no `telegramStep`. An older web ignores it.
- **Slice 2:** the API first, at a quiet time. An older API can miss an unblock while both run; Connect again fixes it. Without the new field, Staff accounts hides the column.
- **Slices 3a, 3b and 4:** an older API posts "undefined" for a group line it has no words for, so deploy at a quiet time.
- **Slice 4:** make no Claims code and link no group until /api/health shows the new commit and the older API has stopped. The older one would read that group.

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
1. **Connecting:**
   - **1a** (1 day): disconnecting fully cuts the old chat off, and a new link cancels the older ones. Useful on its own.
   - **1b** (3 days): the step, the window, Account security, the reminder, and the bot's answers for a chat that moved and a role with no alerts.
2. **Blocked, and Staff accounts** (2 to 3 days).
3. **Urgent alerts always reach a group:**
   - **3a** (2 days): one shared function that picks who gets an alert and writes both outboxes. Claims, Insurance's ask and administrator alerts write their own rows today, so they move to it, with their group lines. Rules 1 and 3.
   - **3b** (1 day): rule 2, and the GM while no claims manager can be reached.
4. **The Claims group** (1 to 2 days).

Section 104 changes the first sign-in and Staff accounts too. Build slices 1b and 2 after it, from the newest dev.

About 10 to 13 days in all.

### Decisions
The user approved the default for each on Dec 31, 2026.

1. Urgent claims alerts: **a Claims group (default),** or no new group. Slice 3b tells the GM either way while no claims manager can be reached. Without the group, slice 4 falls away, but a claims manager who is connected and simply doesn't look is still the only one who knows.
2. The emergency account's sign-in and administrator changes: **IT's group too (default),** or administrators only, as decided in sections 67 and 92. Everyone in that Telegram group reads them, and the workspace doesn't control who is in it, so check its members first.
3. Staff who already have an account: **only the reminder (default),** or the step once at their next sign-in as well.
4. Team leads and Safety leads: **no step (default),** because they get no alerts and can ask IT with /it in their team's group, or the step once. If idea 4 is built (the answer to what you asked for), they get alerts and so the step by the same rule.
