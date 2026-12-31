# Section 105 slice 1a review: a connection that ends cuts its chat off

Dec 31, 2026. Change: 637bae58. Sheet: docs/workflow/sheets/section-105-connect-telegram.md.

**Reviewers:** four, two or three roles each: engineer and database; architect and tests; security and privacy; UX, accessibility and wording. No Blocker, 5 Should fix, 5 Later. Security, privacy and accessibility found nothing to fix.

## Should fix, all fixed
1. **Requests IT forwarded itself changed for no reason.** When the forwarder's Telegram went, they left Waiting for them and the note said the asker had disconnected. Now one IT forwarded only loses the chat, and any other says that the forwarder changed Telegram.
2. **Start pressed while another check was reading could be lost** when a new link was asked for. The new link now waits for that check, as Check now does.
3. Nothing tested that moment. A test now holds the read.
4. **The bot said a replaced link "has expired or was already used".** It now says a newer one may have replaced it, and to use the newest.
5. **The hint under Open Telegram contradicted itself.** Now: "Getting a new link cancels this one."

## Later
- Fixed anyway, because they were small: a test that a link is made when Telegram can't be read, a check of the note's words after Secure account, and "has no Telegram connected" on a Co-driver request from someone who changed Telegram.
- Left: a request made in the same moment as a disconnect can keep the old chat (milliseconds, as before this slice).
- Left: a chat disconnected before this release isn't corrected. Its open requests keep answering there until they close.

## For slice 1b
- Whether Disconnect asks first when there are open requests. The approved screen has a plain Disconnect button.
- The bot's answers for a chat that moved, and for a role with no alerts.
