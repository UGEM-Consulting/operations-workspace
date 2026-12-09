
## 69. IT help requests from Telegram — drawn Dec 9, 2026, waiting for approval

Asked for by the user on Dec 9: add the bot to groups so anyone who needs help can open a ticket. Today the bot reads every message only in claims groups (section 50); here it keeps only messages addressed to it.

**1. Asking** (TgHelpAskScreen)
1. In a group with help turned on, anyone writes /help with what's wrong (or /help alone and the bot asks). The bot replies with a ticket number (H-0012) and buttons for what it's about: Email, RingCentral, Load board, Computer or phone, Sign-in or password, Something else.
2. A reply to the bot's ticket message (text, screenshot or PDF) is added to the ticket; the bot answers with a 👍. The ticket message's last line shows where it is: Waiting for IT, IT is working on it, Waiting for you, Done.
3. Only /help, replies to the bot's ticket messages and its buttons are read. Everything else said in the group is never read or kept (works with Telegram's privacy mode on).

**2. IT's answer in the same chat, and private chats** (TgHelpReplyScreen)
1. IT's Reply in Telegram is posted by the bot as a reply to the ticket, where it was asked, with Fixed and Still broken buttons. Fixed closes it; a reply within 3 days opens it again.
2. Anyone can also write /help to the bot privately (a password reset, a lost phone); the ticket stays in that private chat.

**3. IT's list** (HelpRequestsScreen): Help requests (and a Help view in IT tasks, the sidebar count and the Admin and IT home of section 67): Open, Waiting for IT, Waiting for them, Done; due time; tiles for waiting, overdue, waiting for them and done this week. The sender is matched to a staff member who connected Telegram or a dispatcher whose Telegram username is recorded; unmatched senders show as the Telegram user and can be linked once.

**4. One ticket** (HelpTicketScreen, HelpTicketPhoneScreen): the conversation through the bot, Reply in Telegram or Internal note (never sent), Mark done, Change what it's about, Make it an IT task, Close as not IT's. A reply that looks like a password or code is stopped with a warning; passwords never go in Telegram.

**5. Turning it on** (HelpGroupsSettingsScreen; administrators): /help on or off per group the bot is in, an answer target (suggested 4 business hours, Monday to Friday 8 AM to 6 PM Eastern) and alerts: a new ticket goes to IT people and IT's group (a new kind, IT_HELP_WAITING, no names); overdue tickets join the morning overdue count.

**Decisions for the user:** which groups (suggested: team and department groups on, drivers' claims groups off), the answer target, and whether drivers may use it. With section 68, Claude could later suggest a first answer or a step-by-step fix for a ticket (only if that use is approved).
