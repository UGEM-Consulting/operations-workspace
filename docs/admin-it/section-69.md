
## 69. IT help requests from Telegram — drawn Dec 9, 2026, revised after review Dec 9, decisions made Dec 9 (the suggested defaults), waiting for approval to build

Asked for by the user on Dec 9: add the bot to groups so anyone who needs help can open a ticket. The bot already receives every message in its groups (privacy mode is off for claims, section 50, and that setting covers every group); help requests keep only messages addressed to the bot, and everything else is dropped before anything is saved, as claims intake does.

**1. Asking** (TgHelpAskScreen)
1. In a group with help turned on, /it with what's wrong opens a ticket (H-0012) and the bot asks what it's about (Email, RingCentral, Load board, Computer or phone, Sign-in or password, Something else). The command is the user's decision (/it or /ticket; /help is suggested by Telegram in every chat and reaches every bot). Where other bots are in the group, only /it@ugem_workspace_bot counts.
2. /it alone: the bot asks "What's wrong? Reply to this message…" with Telegram's reply prompt, so the answer is a reply the bot reads. In a private chat, after a kind is picked, the next message counts as the ticket. Anything that isn't a reply to the bot is never read.
3. Replies to the bot's ticket message add text, screenshots or PDFs. Every message is checked with the password-or-code and SSN checks used elsewhere. Only a clear password is deleted from the group: the word password, пароль or сыр сөз next to something that looks like one (a code or SSN pattern too). Weaker words such as code or код (common in "код ошибки", "error code") only hide the text on the ticket. The text of anything hidden is never stored, only a note that it was. Where the bot can't delete, it never points at the message in the group: it tells the sender privately if they have started a chat with the bot, and tells IT on the ticket, so IT can ask them or a group admin.
4. In a claims group with help on, /it always wins: it never becomes a possible claim.

**2. Answers** (TgHelpReplyScreen)
1. Department groups (Dispatch managers, Safety): IT's answer is posted in the group as a reply to the ticket, signed "IT" (not the IT person's name).
2. Team groups (decided Dec 9): team groups get announcements only today, and everyone there sees IT's answers. Suggested: the bot posts only the ticket number and its status in the group, and IT's answers go to the person privately. The bot can only write to someone who started a chat with it, so the group message has Open a private chat with the bot: a one-time start link stored only as a hash, like the Telegram connect links, that works only for the asker's Telegram account (anyone else who presses it is told it isn't theirs). Until they press it the answer waits on the ticket.
3. Fixed and Still broken, and reopening, only for the person who asked and IT; anyone else gets a short notice. A ticket Waiting for them with no answer for 3 business days closes by itself and the bot says so; a reply within 3 business days of closing opens it again.
4. Private chats (decided Dec 9): only for people the workspace knows (staff who connected Telegram, or people IT linked); anyone else is told to ask their manager and nothing is kept. At most 5 tickets per person per hour.

**2b. Russian and Kyrgyz** (TgHelpLanguagesScreen, HelpTicketTranslatedScreen; the user's request Dec 9)
1. People may write their ticket in English, Russian or Kyrgyz, in Cyrillic or Latin letters. The bot, its buttons and IT's answers are always in English, the language dispatchers work in. Only the command itself (/it) is Latin, as Telegram requires.
2. The bot reads the words itself, with no Claude: fixed word lists in the three languages (почта, пароль, кирүү, иштебей, сыр сөз, RingCentral, DAT…) suggest what the ticket is about by marking that button; the person still taps to confirm. The ticket shows the language it was written in.
3. The password-or-code check knows the words in all three languages (пароль, код, сыр сөз, сырсөз), as well as the SSN check.
4. Optional, needs the user's written approval like sections 61 and 66: an English line under each Russian or Kyrgyz ticket message for IT, translated by Claude from the masked text (a message hidden as a password is never sent). It counts under the IT and admin limit on Settings › Claude with its own switch, not the claims translations limit. Without it, IT reads the original.

**2c. When someone mentions IT: acting on the context** (TgHelpMentionScreen; the user's request Dec 9)
1. Only an explicit @mention of an IT person (by the Telegram account they connected in Account security; IT people as section 67 defines them), in a group with help turned on, is read. A reply to an IT person's message doesn't count: people answer IT all day, often just "thanks". This widens the "only messages to the bot" promise to messages that @mention IT, in groups with help on; nothing else is read, and mentions in groups with help off aren't read.
2. The bot sorts it into one of three:
   - **Needs help** (something is broken or blocked: "@morgan_it email won't open", "RingCentral не работает"): an urgent ticket marked Mentioned, due within 1 business hour, first in IT tasks' Help view and section 67's Needs you, and a personal Telegram alert with the ticket link (Telegram already tells you about the mention; the alert adds the link and that it was judged urgent). The bot replies in English: "IT has been notified (H-0018)."
   - **A question or request for IT that isn't urgent** ("@morgan_it can you add Riley to DAT next week?"): an ordinary ticket with the usual target, no instant alert. The bot replies "Got it, H-0019."
   - **Nothing for IT** ("@morgan_it thanks!", "ok 👍", a greeting, IT mentioned while talking about something else): nothing is kept and the bot says nothing.
3. How it decides, in English, Russian and Kyrgyz: fixed rules first, with no Claude (thanks and short acknowledgements such as спасибо, рахмат, ok, 👍 are Nothing; problem words from the help word lists are Needs help). Anything the rules can't decide goes to Claude (approved by the user Dec 9: masked text only, never the sender, group or other messages; counted under the IT and admin limit on Settings › Claude, with its own switch), which answers Needs help, Request or Nothing. Without Claude, or if it doesn't answer, an unclear mention becomes an ordinary ticket.
4. Outside business hours (Monday to Friday, 8 AM to 6 PM Eastern) a mention still opens its ticket, but the alert waits until 8 AM and comes as one morning message with the others.
5. A wrong guess is easy to fix: on the ticket, IT can mark it Urgent or Not urgent, or Close as nothing for IT. The ticket says how it was sorted (Rules or Claude).
6. Building note: an @mention usually arrives as text (@morgan_it), not as an account. The bot keeps each IT person's current username from their own messages and their connected Telegram account, so a mention still matches after they change it.
7. One ticket per conversation: more mentions from the same person in the same group within 30 minutes join the open ticket. A mention by another IT person, or by the bot, opens nothing. The kept message goes through the password, code and SSN checks.

**3. IT's list** (HelpRequestsScreen): one list for one person, the Help view in IT tasks (no separate page), also counted in the sidebar and section 67's Needs you: Open, Waiting for IT, Waiting for them, Done, due time. Senders are matched by Telegram account number, never by username alone; each ticket says how sure: Staff, connected Telegram; Linked by IT; Username match only (not sure); Not matched.

**4. One ticket** (HelpTicketScreen, HelpTicketPhoneScreen)
1. A ticket never leads straight to a password reset, an unlock or a two-step reset: the page says to check who it is by phone (the number on their record) or in person first.
2. The conversation with screenshots as thumbnails opening the usual photo viewer; Send (stays with IT) and Send and wait for them (asks them; closes by itself after 3 business days), or Internal note (never sent). A reply that looks like a password or code is stopped.
3. Link to an IT task joins the ticket to an existing setup, removal, account or seat request; new seats or accounts still come from the manager (Tell them to ask their manager answers and closes it). Close as not IT's.
4. On a phone: Mark done, the message with Send in Telegram or Internal note, and the screenshot.

**5. Turning it on** (HelpGroupsSettingsScreen; administrators): /it per group, where answers go per kind of group, an answer target (suggested 4 business hours, Monday to Friday 8 AM to 6 PM Eastern), private chats and the per-person limit, and the alert: a new ticket goes to IT people and IT's group (a new kind, IT_HELP_WAITING, no names); overdue tickets join the morning overdue count.

**6. Keeping and deploying**
1. Tickets and their screenshots hold personal details: suggested kept 1 year after they close, then deleted by the keeping-records job (a new rule in Keeping records, listed before it deletes anything).
2. Deploy note: an older API still running while the new one starts drops /it and button taps, as for claims; deploy at a quiet time.
3. If help is ever turned on in a driver's claims group, the pinned how-to there ("Nothing else in this chat is saved") must be reworded to mention /it.
4. Staff tickets are always answered in English (above). If drivers are allowed later, whether the bot answers them in their language, as section 66 does for claims, is a separate decision.

**Decided Dec 9 (the user chose the suggested defaults):** Claude may sort unclear mentions, from masked text only; the command is /it; no English line for IT (IT reads the originals; it can be added later with its own approval); in team groups answers go privately, with only the number and status in the group; private tickets only for people the workspace knows; help on in department and team groups, off in drivers' claims groups, not for drivers for now; tickets and screenshots kept 1 year after they close.
