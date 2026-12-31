## Section 104: A setup link for new staff accounts

**Status:** drawn Dec 31, 2026, for approval. Nothing is built.

**Why:** the user asked on Dec 31, 2026: "can we make staff account creation with sharing link?" Today the workspace makes a first password, the administrator sees it and sends it, and whoever uses it first can change it. With a link the administrator never sees the password. Whoever opens the link first can choose it, so it still has to be sent privately.

Screens: Design System section 104 (SetupLink*Screen, source docs/setup-links/pages115.cjs).

### How it works
1. An administrator adds the person as today: name, email, role, team, ticks. **The administrator and the server decide the role, never the link.**
2. The workspace shows one personal link, once, to copy and send.
3. The person opens it, sees whose account it is, and chooses a password.
4. The sign-in goes on as today: two-step verification when required (MfaSetupScreen), then the offer to link Google (GoogleSetupOfferScreen), then their first page.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrators, the emergency one too | whether each link is not used yet, expired or used, and until when | add an account with a link, New link |
| IT specialists | nothing in Staff accounts, as today. Their window says an administrator makes the next link | slice 4: a link in place of the password when they create or turn on a team lead's sign-in |
| Whoever has the link | the name and email it is for | choose the password, once |
| Everyone else, the GM and View only included | nothing | nothing (403, as today) |

### States
| State | In Staff accounts | What moves it on |
|---|---|---|
| Not used yet | "Link not used yet", and until when | used, expired, replaced, or ended by a change |
| Expired | "Link expired", and since when | New link |
| No link (a change to the account ended it), and no password | "No link" | New link |
| Used, or a password was made since | no badge; Edit says when a link was used | final. A lost password is Reset password |

New link is in Edit, one place, on a computer and on a phone. For someone who has signed in before, the same states say "Reset link" and "No password" (SetupLinkResetStatesScreen), and a new one is "New reset link for Taylor Brooks".

- **While a link waits,** the account has no password and is marked as needing one (`mustChangePassword` true, also the safe value for an older API). Only using the link, or a password an administrator makes, ends that. "No link" shows only while there is no password.
- **Sign in with Google can't get past a reset:** while the account has no password it answers "Use the link you were sent first", with no session, and never opens the change-password page (which asks for a password that doesn't exist).
- **How long:** 3 days, to the minute. An administrator's account: 24 hours. **(default, confirm)**
- **One link at a time.** A new one ends the old one at once. Sent to the wrong person: make a new link and don't send it yet. Not starting after all: turn the account off. So there is no separate Cancel link.
- **New link on an expired or missing link makes it at once.** While one still works it asks first (SetupLinkNewScreen). An administrator's account always asks for the code.
- **Anything that signs a person out also ends their link:** a change of email, role or status, Secure account, Sign out everywhere, Reset two-step verification, or a password made for them. So a link can never outlive a change to the account. Edit says so before saving, and offers New link only when nothing in it is unsaved. After such a save a message stays on the page, with New link (not when the account was turned off). Changing a name or a tick doesn't end it.
- **Opening the page uses nothing up.** The secret is after the # in the address, which browsers and Telegram's link preview never send. The page shows who it is for; only Save password uses the link. A password that is too short, or two that don't match, are said on the field and use nothing up.
- **Added as Inactive:** the account is made without a link, and the form says so. Turn it on when they start, then make the link.
- **For keyboard and screen reader:** "Checking your link…" is a status line, and each answer moves the focus to its title. Fields work as today's password change: the error on the field, the button off with "Saving…", and the email in a hidden field for password managers. After the link window closes, the focus goes to that person's Edit.

### The link itself
- 32 random bytes, written as 64 letters and digits (0–9, a–f) as invitations are. Only its SHA-256 hash is stored, and it is cleared when a change ends the link. A used link's hash stays until the next link replaces it: it opens nothing, and lets the page say "already used", which is how someone learns that another person used their link. The address is the first WEB_ORIGIN, /login/set-up, as with invitations. The page takes the secret out of the address bar at once, asks search engines to stay away and sends no referrer.
- **How it is sent to the API:** two public POST routes, open and save, with the secret only in the JSON body, never in a path or a query. Each has its reviewed reason and its own exact line in the web's allowlist; the Origin, CSRF and server-secret checks stay. Making a link is a System administrator route under users.
- **Used once, for certain:** one transaction locks the person and then the link, checks the account is on, marks the link used only if it is still unused, unexpired and made for the account as it is now, saves the password, ends every session (as every new password does) and writes the history row. New link locks in the same order. Two people pressing Save together: one succeeds.
- **Never over someone's sign-in:** saving is refused, with the link unused, when the browser is signed in as anyone. Otherwise any half-finished sign-in is dropped and a new session starts.
- **Limits:** opening and saving count toward the same limit as sign-ins, 100 from one address in 15 minutes, and 10 saves for one link in 15 minutes. The link is checked before the slow password hashing. Using it also clears the person's wrong-password limits, as a new password does today.

### Administrators' accounts
Included, with stricter rules **(default, confirm)**: 24 hours; the acting administrator's own authenticator code to make a link, New link too; the same Telegram message to administrators as for any change to an administrator (section 92), and one more when the link is used, because whoever opens it also sets up the authenticator. The new administrator must set up an authenticator before they get in, as today. Making an existing account an administrator ends any link it has. Nobody makes a link for their own account: "Use Account security."

### Where a password an administrator makes stays
| Action | After this section |
|---|---|
| Add staff member | link |
| Reset password (slice 3) | link, called a reset link. The old password stops at once and they are signed out everywhere, as today |
| IT creates or turns on a team lead's sign-in (slice 4) | link. If it expires, an administrator makes the new one |
| Secure account, Reset two-step verification | **a password, by phone or in person, as today:** their email or Telegram may be in someone else's hands, and a link can't be read out |

### Refused, and why
| When | What the person sees |
|---|---|
| The link was used | "This link was already used." If you chose the password, sign in. If you didn't, tell your administrator now |
| Expired, replaced, ended by a change, unknown, or the account is off | "This link doesn't work any more." One answer for all of them, and never a name |
| Part of the link is missing, or the page was refreshed | "Open the whole link again", from the message. It still works |
| This browser is signed in as someone | "You're signed in as Morgan Ellis." Sign out and continue, or Back to the workspace. Nothing is signed out by opening |
| Too many tries | "Too many tries. Try again in 15 minutes. Your link still works." |
| The workspace is being updated or can't be reached | "Not ready yet. Your link still works. Try again in a few minutes." |
| The answer was lost while saving | "We don't know if it was saved." Try to sign in with the new password; if it is refused, open the link again |

| When | What the administrator sees |
|---|---|
| New link, but the person has just used it | 409 "Casey has already chosen a password. Nothing was changed." Reload |
| Another administrator made a link or a password in the last 10 minutes, not used yet | 409, from the one check passwords use today, now for both and both ways, saying which was made: "Sam Reed made a link at 4:31 PM. Ask Sam for it. If you go on, that link stops working." Make it anyway |
| The person already has a password they chose | New link isn't offered; Reset password is |
| The account is off | no New link; the API answers 409 "This account is off." |
| The answer was lost | "We don't know if it worked." Reload; if a link was made it can't be shown again, so make a new one |

### Kept, and never kept
- **One row for each person:** the hash, new or reset, when made, by whom, until when, when used or ended. The next link replaces it; the dates stay as long as the account (docs/areas/admin.md, Keeping records).
- **Security history** (Admin › Security) gains Setup link made and Password chosen with a link; a reset says reset link. For a link that was used, By says "Whoever had the link": the workspace can't know who opened it. A link ended by a change is told by that change's own row.
- **Never** stored, logged, put in the history or sent anywhere by the workspace: the link, its secret or a password. An uncopied link asks before you leave, as a password does today. If someone forwards the message to the help bot, it is treated like a password: deleted there and never kept (`secretIn`, slice 1), and masked before anything reaches Claude.

### Messages and alerts
No new kind. For an administrator's account (slice 3) the section 92 message goes out when the link is made and again when it is used. That message has one text and names nobody, so the text is widened: "An administrator account in UGEM Workspace was just added, changed or set up with a link. If you didn't expect that, check Security now." Security's history has the name. Everything else is told by the administrator, who sends the link themselves. The window gives them the words to send, with Copy message and Copy link only. The words give the end time in US Eastern time, because the reader may be elsewhere. **Emailing it from the workspace isn't authorized.** It is a choice below, not a default.

### Migration and rollback
One additive table, staff_setup_links. No column changes: an account can already have no password, and sign-in refuses it exactly as a wrong password. The rollback refuses while any account that is on was sent a link and has no password. Dropping used rows loses nothing: the history keeps when each was used.

### During the deploy
- **The API goes first.** No quiet time is needed.
- A newer web with an older API: the accounts it reads say nothing about links, so Add staff member makes a password as today. A link opened then says "Not ready yet. Your link still works. Try again in a few minutes."
- An older web with the newer API: it doesn't ask for a link, so it still gets a password. Once slice 3's web is in production, Add and Reset stop accepting a password.
- "Not ready yet" shows for an older API's missing route and when the workspace can't be reached, never for a link that ended: the newer API gives each refusal its own reason.
- An older API doesn't know the table, but every change that signs someone out raises their account's version. The link holds that version, so it stops working all the same.
- First passwords already sent keep working.

### Live demo
Staff accounts gets one person in each state. New link shows a made-up link, and /login/set-up shows the page for a made-up person.

### One shared sign-up link instead?
People would type their own details, and an administrator would approve each.

| | A personal link (this design) | One shared link |
|---|---|---|
| If it is forwarded or leaks | one account, once, for 3 days | anyone can ask for an account, until it is changed |
| Who decides the role and email | the administrator, before | a stranger types them; the administrator must catch a wrong one |
| Work for the administrator | one form | checking who each request is really from |
| What it adds | one table and one page | a public form, a waiting list, spam limits, and strangers' details to keep and delete |

The personal link is safer because access is decided before anything is sent. The shared link only saves typing a name and an email.

### Not included
- Cancel link, and a reminder on the dashboard for an expired link: later, if they are missed.
- Emailing or texting the link, and the shared sign-up link.
- Showing a link again, a reminder to the person before it expires, choosing how long one lasts, and links for several people at once.
- Applicants' and drivers' links, which stay as they are.

### Slices
1. **The link and its page** (2 days): the table, making and using a link in the API, /login/set-up and its refusals, the help bot rule. Nothing offers a link yet.
2. **New accounts** (2 days): Add staff member, the states, New link, the history and the demo, for everyone but administrators. They still get a password: someone made an administrator while their link waits shows Reset password in place of New link, and the API refuses a link for them.
3. **Administrators' accounts, and Reset password by link** (2 days).
4. **IT's team lead sign-ins** (1 day), only if you ask for it. Its screens are drawn (SetupLinkLeadScreen, SetupLinkLeadReadyScreen).

Section 102 (its ticks are on dev) changes the same Staff accounts window. Section 103 leaves Staff accounts out. Build after 102 is on main, from the newest dev.

### Decisions
1. How long a link lasts. **Default: 3 days, and 24 hours for an administrator.** Or 7 days, as for invitations: easier, but this link has no emailed code behind it.
2. The link replaces the first password. **Default: yes.** Keeping both keeps the weaker way.
3. Reset password uses a link too. **Default: yes, slice 3.**
4. Administrators' accounts. **Default: a link with the stricter rules, and a Telegram message when it is made and when it is used.** Or leave them out: they keep a password you send.
5. IT's team lead sign-ins. **Default: later.** An expired link would need an administrator, not IT, so a password stays simpler there until the rest has been used. Or build it as slice 4.
6. The workspace emails the link to the person's work email. **Default: no.** It needs your authorization, and a new person often can't open that mailbox yet.
