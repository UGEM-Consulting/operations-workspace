
## 69. IT help requests from Telegram — drawn Dec 9, 2026, revised after review Dec 9, waiting for approval

Asked for by the user on Dec 9: add the bot to groups so anyone who needs help can open a ticket. The bot already receives every message in its groups (privacy mode is off for claims, section 50, and that setting covers every group); help requests keep only messages addressed to the bot, and everything else is dropped before anything is saved, as claims intake does.

**1. Asking** (TgHelpAskScreen)
1. In a group with help turned on, /it with what's wrong opens a ticket (H-0012) and the bot asks what it's about (Email, RingCentral, Load board, Computer or phone, Sign-in or password, Something else). The command is the user's decision (/it or /ticket; /help is suggested by Telegram in every chat and reaches every bot). Where other bots are in the group, only /it@ugem_workspace_bot counts.
2. /it alone: the bot asks "What's wrong? Reply to this message…" with Telegram's reply prompt, so the answer is a reply the bot reads. In a private chat, after a kind is picked, the next message counts as the ticket. Anything that isn't a reply to the bot is never read.
3. Replies to the bot's ticket message add text, screenshots or PDFs. Every message is checked with the password-or-code and SSN checks used elsewhere; one that looks like either is hidden on the ticket and the bot tells them not to send passwords in Telegram and to change it.
4. In a claims group with help on, /it always wins: it never becomes a possible claim.

**2. Answers** (TgHelpReplyScreen)
1. Department groups (Dispatch managers, Safety): IT's answer is posted in the group as a reply to the ticket, signed "IT" (not the IT person's name).
2. Team groups (the user's decision): team groups get announcements only today, and everyone there sees IT's answers. Suggested: the bot posts only the ticket number and its status in the group, and IT's answers go to the person privately. The bot can only write to someone who started a chat with it, so the group message has Open a private chat with the bot (a start link for the ticket); until they press it the answer waits on the ticket.
3. Fixed and Still broken, and reopening, only for the person who asked and IT; anyone else gets a short notice. A ticket Waiting for them with no answer for 3 business days closes by itself and the bot says so; a reply within 3 days of closing opens it again.
4. Private chats (the user's decision): suggested only for people the workspace knows (staff who connected Telegram, or people IT linked); anyone else is told to ask their manager and nothing is kept. At most 5 tickets per person per hour.

**2b. Russian and Kyrgyz** (TgHelpLanguagesScreen, HelpTicketTranslatedScreen; the user's request Dec 9)
1. People may write their ticket in English, Russian or Kyrgyz, in Cyrillic or Latin letters. The bot, its buttons and IT's answers are always in English, the language dispatchers work in. Only the command itself (/it) is Latin, as Telegram requires.
2. The bot reads the words itself, with no Claude: fixed word lists in the three languages (почта, пароль, кирүү, иштебей, сыр сөз, RingCentral, DAT…) suggest what the ticket is about by marking that button; the person still taps to confirm. The ticket shows the language it was written in.
3. The password-or-code check knows the words in all three languages (пароль, код, сыр сөз, сырсөз), as well as the SSN check.
4. Optional, needs the user's approval: an English line under each Russian or Kyrgyz ticket message for IT, translated by Claude from the masked text as section 66 does for claims (a message hidden as a password is never sent). It shares the claims translations limit and switch on Settings › Claude. Without it, IT reads the original.

**2c. When someone mentions IT: acting on the context** (the user's request Dec 9; no new screen)
1. In a group with help turned on, a message that @mentions an IT person (by the Telegram account they connected in Account security; IT people as section 67 defines them), or replies to one of their messages, is read to see what it needs. Nothing else in the group is read; mentions in groups with help off aren't read.
2. The bot sorts it into one of three:
   - **Needs help** (something is broken or blocked: "@Morgan email won't open", "RingCentral не работает"): an urgent ticket marked Mentioned, due within 1 business hour, first in Help requests and section 67's Needs you, and a personal Telegram alert to IT at once. The bot replies in English: "IT has been notified (H-0018)."
   - **A question or request for IT that isn't urgent** ("@Morgan can you add Riley to DAT next week?"): an ordinary ticket with the usual target, no instant alert. The bot replies "Got it, H-0019."
   - **Nothing for IT** ("@Morgan thanks!", "ok 👍", a greeting, IT mentioned while talking about something else): nothing is kept and the bot says nothing.
3. How it decides, in English, Russian and Kyrgyz:
   - First, fixed rules with no Claude: thanks and short acknowledgements (thanks, спасибо, рахмат, ok, 👍) are Nothing; problem words from the help word lists (not working, не работает, иштебей, locked, пароль, can't sign in…) are Needs help.
   - Anything the rules can't decide goes to Claude (approved by the user Dec 9: masked text only, as section 61, never the sender, group or other messages; counted in the IT and admin limit on Settings › Claude, with its own switch there), which answers Needs help, Request or Nothing.
   - Without Claude, or if Claude doesn't answer, an unclear mention becomes an ordinary ticket, so nothing is lost.
4. A wrong guess is easy to fix: on the ticket, IT can mark it Urgent or Not urgent, or Close as nothing for IT. The ticket says how it was sorted (Rules or Claude).
5. One ticket per conversation: more mentions from the same person in the same group within 30 minutes join the open ticket. A mention by another IT person, or by the bot, opens nothing. The kept message goes through the password, code and SSN checks.

**3. IT's list** (HelpRequestsScreen): Help requests (and a Help view in IT tasks, the sidebar count and section 67's home): Open, Waiting for IT, Waiting for them, Done, due time. Senders are matched by Telegram account number, never by username alone; each ticket says how sure: Staff, connected Telegram; Linked by IT; Username match only (not sure); Not matched.

**4. One ticket** (HelpTicketScreen, HelpTicketPhoneScreen)
1. A ticket never leads straight to a password reset, an unlock or a two-step reset: the page says to check who it is by phone (the number on their record) or in person first.
2. The conversation with screenshots as thumbnails opening the usual photo viewer; Send (stays with IT) and Send and wait for them (asks them; closes by itself after 3 business days), or Internal note (never sent). A reply that looks like a password or code is stopped.
3. Link to an IT task joins the ticket to an existing setup, removal, account or seat request; new seats or accounts still come from the manager (Tell them to ask their manager answers and closes it). Close as not IT's.
4. On a phone: Mark done, the message with Send in Telegram or Internal note, and the screenshot.

**5. Turning it on** (HelpGroupsSettingsScreen; administrators): /it per group, where answers go per kind of group, an answer target (suggested 4 business hours, Monday to Friday 8 AM to 6 PM Eastern), private chats and the per-person limit, and the alert: a new ticket goes to IT people and IT's group (a new kind, IT_HELP_WAITING, no names); overdue tickets join the morning overdue count.

**6. Keeping and deploying**
1. Tickets and their screenshots hold personal details: suggested kept 1 year after they close, then deleted by the keeping-records job (a new rule in Keeping records, listed before it deletes anything).
2. Deploy note: an older API still running while the new one starts drops /it and button taps, as for claims; deploy at a quiet time.
3. Staff tickets are always answered in English (above). If drivers are allowed later, whether the bot answers them in their language, as section 66 does for claims, is a separate decision.

**Decided Dec 9:** Claude may sort unclear mentions, from masked text only. **Decisions for the user:** the command name; the optional English line for IT (Claude); where answers go in team groups; who may open private tickets; which groups (suggested: department and team groups on, drivers' claims groups off) and whether drivers may use it later; the 1-year keeping rule.
