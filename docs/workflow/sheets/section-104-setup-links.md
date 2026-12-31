## Section 104: A setup link for new staff accounts

**Status:** drawn Dec 31, 2026, for approval. Nothing is built.

**Why:** the user asked on Dec 31, 2026: "can we make staff account creation with sharing link?" Today the workspace makes a first password, the administrator sees it and sends it, and whoever uses it first can change it. With a link nobody but the person ever knows their password.

Screens: Design System section 104 (SetupLink*Screen, source docs/setup-links/pages115.cjs).

### How it works
1. An administrator adds the person as today: name, email, role, team, ticks. **The administrator and the server decide the role, never the link.**
2. The workspace shows one personal link, once, to copy and send.
3. The person opens it, sees whose account it is, and chooses a password.
4. The sign-in goes on as today: two-step verification when required (MfaSetupScreen), then the offer to link Google (GoogleSetupOfferScreen), then their first page.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrators, the emergency one too | whether each link is not used yet, expired or used, and until when | add an account with a link, New link, Cancel link |
| IT specialists | nothing in Staff accounts, as today | slice 3: a link in place of the password when they create or turn on a team lead's sign-in |
| Whoever has the link | the name and email it is for | choose the password, once |
| Everyone else, the GM and View only included | nothing | nothing (403, as today) |

### States
| State | In Staff accounts | What moves it on |
|---|---|---|
| Not used yet | "Link not used yet", and until when | used, expired, cancelled or replaced |
| Expired | "Link expired", with New link on the row | New link |
| No link (cancelled, or ended by a change) | "No link", with New link on the row (on a phone, in Edit) | New link |
| Used | no badge; Edit says when it was used | final. A lost password is Reset password |

- **How long:** 3 days, to the minute. An administrator's account: 24 hours. **(default, confirm)**
- **One link at a time.** A new one ends the old one.
- **Anything that signs a person out also ends their link:** a change of email, role or status, Secure account, Sign out everywhere, Reset two-step verification, or a password made for them. So a link can never outlive a change to the account. Edit says so before saving. Changing a name or a tick doesn't end it.
- **Opening the page uses nothing up.** The secret is after the # in the address, which browsers and Telegram's link preview never send. The page shows who it is for; only Save password uses the link.

### The link itself
- 32 random bytes. Only its SHA-256 hash is stored. The address is the first WEB_ORIGIN, /login/set-up, as with invitations. The page takes the secret out of the address bar at once, asks search engines to stay away and sends no referrer.
- **Used once, for certain:** one transaction locks the person, checks the account is on, marks the link used only if it is still unused, unexpired and made for the account as it is now, and saves the password. Two people pressing Save together: one succeeds.
- **Limits:** opening and saving count toward the same limit as sign-ins, 100 from one address in 15 minutes, and 10 saves for one link in 15 minutes. The link is checked before the slow password hashing. Using it also clears the person's wrong-password limits, as a new password does today.

### Administrators' accounts
Included, with stricter rules **(default, confirm)**: 24 hours; the acting administrator's own authenticator code to make a link, New link too; the same Telegram message to administrators as for any change to an administrator (section 92). The new administrator must set up an authenticator before they get in, as today. Making an existing account an administrator ends any link it has. Cancel link asks no code and sends no message: it only takes access away.

### Where a password an administrator makes stays
| Action | After this section |
|---|---|
| Add staff member | link |
| Reset password (slice 2) | link, called a reset link. The old password stops at once and they are signed out everywhere, as today |
| IT creates or turns on a team lead's sign-in (slice 3) | link. If it expires, an administrator makes the new one |
| Secure account, Reset two-step verification | **a password, by phone or in person, as today:** their email or Telegram may be in someone else's hands, and a link can't be read out |

### Refused, and why
| When | What the person sees |
|---|---|
| The link was used | "This link was already used." If you chose the password, sign in. If you didn't, tell your administrator now |
| Expired, cancelled, replaced, unknown, or the account is off | "This link doesn't work any more." One answer for all of them, and never a name |
| Part of the link is missing, or the page was refreshed | "Open the whole link again", from the message. It still works |
| This browser is signed in as someone | "You're signed in as Morgan Ellis." Sign out and continue, or Back to the workspace. Nothing is signed out by opening |
| Too many tries | "Too many tries. Try again in 15 minutes. Your link still works." |
| The answer was lost while saving | "We don't know if it was saved." Try to sign in with the new password; if it is refused, open the link again |

| When | What the administrator sees |
|---|---|
| New link or Cancel link, but the person has just used it | 409 "Casey has already chosen a password. Nothing was changed." Reload |
| Another administrator made a link or a password in the last 10 minutes, not used yet | 409, as for passwords today: "Sam Reed made a link at 4:31 PM. Ask Sam for it. If you go on, that link stops working." Make it anyway |
| The account is off | no New link; the API answers 409 "This account is off." |
| The answer was lost | "We don't know if it worked." Reload; if a link was made it can't be shown again, so make a new one |

### Kept, and never kept
- **One row for each person:** the hash, new or reset, when made, by whom, until when, when used or ended. The next link replaces it.
- **Security history** (Admin › Security) gains Setup link made, Setup link cancelled and Password chosen with a link; a reset says reset link. A link ended by a change is told by that change's own row.
- **Never** stored, logged, put in the history or sent anywhere by the workspace: the link, its secret or a password. An uncopied link asks before you leave, as a password does today.

### Messages and alerts
None new. The administrator sends the link themselves, and The window gives them the words to send, with Copy message and Copy link only. **Emailing it from the workspace isn't authorized.** It is a choice below, not a default.

### Migration and rollback
One additive table, staff_setup_links. No column changes: an account can already have no password, and sign-in refuses it exactly as a wrong password. The rollback refuses while any link still works, or anyone who was sent one has no password yet.

### During the deploy
- **The API goes first.** No quiet time is needed.
- A newer web with an older API: the accounts it reads say nothing about links, so Add staff member makes a password as today. A link opened then says "Not ready yet. Your link still works. Try again in a few minutes."
- An older web with the newer API: it doesn't ask for a link, so it still gets a password.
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
- Emailing or texting the link, and the shared sign-up link.
- Showing a link again, a reminder before it expires, choosing how long one lasts, and links for several people at once.
- Applicants' and drivers' links, which stay as they are.

### Slices
1. New accounts by link for everyone but administrators, who still get a password until slice 2: the table, the page, Add staff member, the states, New link and Cancel link (3 days).
2. Administrators' accounts, and Reset password by link (2 days).
3. IT's team lead sign-ins (1 day).

Section 102 (its ticks are on dev) changes the same Staff accounts window. Section 103 leaves Staff accounts out. Build after 102 is on main, from the newest dev.

### Decisions
1. How long a link lasts. **Default: 3 days, and 24 hours for an administrator.** Or 7 days, as for invitations: easier, but this link has no emailed code behind it.
2. The link replaces the first password. **Default: yes.** Keeping both keeps the weaker way.
3. Reset password uses a link too. **Default: yes, slice 2.**
4. Administrators' accounts. **Default: a link with the stricter rules.** Or leave them out: they keep a password you send.
5. IT's team lead sign-ins. **Default: yes, slice 3.**
6. The workspace emails the link to the person's work email. **Default: no.** It needs your authorization, and a new person often can't open that mailbox yet.
