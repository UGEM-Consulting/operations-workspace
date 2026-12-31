# What more can we get from Telegram?

Dec 31, 2026. An answer for the user. Nothing here is approved or built. All names are made up. Limits were checked in Telegram's official Bot API documentation (version 10.5).

## What Telegram already does

| Department | Today |
|---|---|
| Dispatch | A manager hears that an application waits for review, or that a team lead asks for a load board seat. Announcements go to team groups and can be taken back for 48 hours. |
| IT | Setups, removals, leave, seats, accounts and team lead sign-ins waiting. Overdue removals each business morning, and to the GM after a full day. Help requests by /it, a tag, a forward or a private message, with answers sent back. |
| Safety | Accidents, truck groups to change, daily reminders (60, 30, 7 days and the day) and the Monday summary. |
| Insurance | Claim reports from groups, claim dates close, footage to save, COIs and policies about to end. |
| Load recovery | A new recovery, and how its load ended, in the recovery group. |
| Onboarding | The group with the GM: sent for review, approved, set up, leaving, last day, access removed. |
| Administrators | The emergency account signed in, or an administrator account changed. |
| Applicants and drivers | Decisions and document reminders, if they choose Telegram. |

## New ideas, best first

| # | Idea | Who it helps | When | Size |
|---|---|---|---|---|
| 1 | Tell people when their own account changes | everyone | now | 2 days |
| 2 | An "I'll take it" button on an alert | IT, Load recovery | now | 3 days |
| 3 | Pass on an urgent alert nobody took | IT, Safety, Load recovery, GM | after 2 | 2 days |
| 4 | Tell people the answer to what they asked for | team leads, dispatch managers | now | 1 to 2 days |
| 5 | A personal morning summary, with what is due today | managers, IT, claims | later | 2 to 3 days |
| 6 | Non-urgent alerts without a sound at night | everyone | later | 1 day |

### 1. Your own account
- **Example:** Avery's password is reset. Avery gets: "Your UGEM Workspace password was reset at 2:14 PM. If you didn't expect that, tell IT now."
- **For:** a password or two-step reset, a role change, Google linked, Telegram moved to another chat, a sign-in from a browser not used before.
- **Needs:** new alert kinds, and a way to know a browser again. Start without the new browser alert, because it is the hardest part and can be noisy.
- **Can't do:** Telegram can't tell us if the message was read. If the thief also has the phone, they see it too.
- **By hand:** the person still has to tell IT, who secures the account.
- **Privacy:** no address, no place and no code in the message.

### 2. "I'll take it"
- **Example:** two IT people get "Urgent help request". Robin presses I'll take it. The message changes to "Robin has it", and the ticket shows Started.
- **Needs:** the API checks each press again: whose Telegram it is, whether their account is active, their role now, and whether somebody already took it.
- **Can't do:** an ordinary button can't ask for a PIN or a fingerprint. So whoever holds an unlocked phone can press it.
- **So only this:** taking or starting work, which anyone can undo. Never approving, amounts, passwords, access, closing or deleting, and nothing that shows personal details.
- **Privacy:** in a group, others see who took it. The recovery group is not read today, so buttons there need your approval.

### 3. Nobody took it
- **Example:** an urgent request has no taker after 15 minutes. The group hears once more. After 30 minutes the GM hears.
- **Needs:** idea 2, because "taken" must be known first. Hours for each department, so nobody is woken for something that can wait.
- **Can't do:** Telegram can't ring like a phone call, get past Do Not Disturb or say who saw it. A real emergency still needs a phone call.
- **Privacy:** nothing new is sent. The GM gets the same words.

### 4. The answer to what you asked for
- **Example:** a team lead asks for a load board seat. When it is ready they hear: "The load board seat you asked for is ready."
- **Why:** team leads and Safety leads get no alerts at all today, so they have to go and look.
- **Needs:** one new alert kind for each answer. It names nobody.
- **By hand:** nothing.

### 5. Morning summary
- **Example:** 8 AM: "Today: 3 applications waiting, the oldest 3 days. 2 IT tasks due." One message with a button to the workspace.
- **Why later:** Safety and overdue removals already have a morning message. Too many mornings get ignored. If it is built, it should replace single reminders, not be added to them.
- **Includes** reminders before something is overdue. Safety, claims and insurance have those already. What is missing is IT tasks due today and applications waiting for days.
- **Privacy:** counts only.

### 6. Quiet at night
- **Example:** a seat request at 11 PM arrives without a sound. An accident still makes one.
- **Can't do:** Telegram has no quiet hours for bots. It only lets a message arrive without a sound. The workspace has to know each person's hours, and staff may be in different time zones.
- **By hand today:** anyone can mute the bot's chat in Telegram for some hours, but that mutes urgent alerts too.

## Not worth it

| Idea | Why not |
|---|---|
| Choosing which alerts you get | People turn off the one that matters, and then nobody knows it went nowhere. Administrators already choose people or group for most alerts. |
| Asking the bot for a status | Opening the workspace takes as many taps. The bot would show work data to anyone holding an unlocked phone, and every new page would need its own command. |
| Approving or deciding from Telegram | An unlocked phone would be enough to approve. |
| Signing in to the workspace with Telegram | A personal Telegram account would become a key to company data. |
| "Seen by" for announcements | Bots get no read receipts. A Got it button would only show who pressed it, and most dispatchers have no account to match. |

## What to remember
- A bot can write to someone only after they press Start. Anyone can block it.
- Telegram keeps messages on its own servers. That is why alerts carry few details and link to the workspace. Only Safety's daily reminders name drivers.
- Telegram can be down, so the workspace itself always shows the same work.

**Suggested:** the connect step first (section 105), because every idea above only helps people who are connected. Then 1 and 4, then 2 and 3 together.

Sources: https://core.telegram.org/bots/api, https://core.telegram.org/bots/faq, https://core.telegram.org/bots/features
