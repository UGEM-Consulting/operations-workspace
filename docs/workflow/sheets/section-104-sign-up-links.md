## Section 104: A sign-up link for new staff

**Status:** drawn again Dec 31, 2026, for approval. Nothing is built.

**Why:** the user asked on Dec 31, 2026: "can we make staff account creation with sharing link?", and then: "the point of adding this feature was not to ask for their info and just share link", with "one link per person". The first drawing (a personal link for an account the administrator fills in) is replaced by this one; it is in git at 71e1ef49.

Screens: Design System section 104 (SignUpLink*Screen, source docs/sign-up-links/pages115.cjs).

### How it works
1. An administrator presses Share sign-up link, chooses the role and copies a message with the link. **No name or email is asked.**
2. The person opens it, types their name and work email, and chooses their own password.
3. They wait in Staff accounts as a sign-up. **They have no account yet and can't sign in.**
4. An administrator presses Review, checks or corrects the details, and approves or declines. Approving makes the account.
5. The workspace shows a message to send them. Their first sign-in goes on as today: two-step verification when required, then the Google offer.

### Who can see and do what
| Role | Can do |
|---|---|
| Administrators, the emergency one too | share a link, cancel it, review any sign-up, whoever shared the link |
| Whoever has the link | see the role it is for, and send one sign-up |
| Everyone else, IT, the GM and View only included | nothing (403), as for Staff accounts today |

**Roles a link can be for:** every role except these, which are still added with Add by hand:
- System administrator and General manager: too much access to start from a link.
- Team lead: their account comes from their dispatcher record, and IT makes it.
- View only: what they may see has to be chosen first.

The role can be changed in Review, to another role a link can be for. Also views and the load recovery tick are chosen there too, as in Add by hand.

### States
| State | In Staff accounts | What moves it on |
|---|---|---|
| Link not used yet | the role, your note, who made it and until when, with Cancel link | a sign-up, the end date, Cancel link |
| Waiting for approval | name, email, role and since when, with Review | Approve, Decline, or 14 days |
| Approved | an ordinary account | final |
| Declined, cancelled, expired | gone from the list | final. Share a new link |

- **How long:** a link works for 7 days, as an applicant's invitation does **(default, confirm)**. It opens nothing by itself.
- **One link, one sign-up.** A sent sign-up can't be changed by the person; the administrator corrects a typing mistake in Review.
- **The Sign-ups card** is above the list, only while there is something in it: waiting ones first, oldest first.
- **A note is optional:** "Who is it for?", seen by administrators only, to tell links apart.
- **Opening the page uses nothing up.** The secret is after the # in the address, which browsers and Telegram's link preview never send.

### Approving is the safety check
The link proves only that someone had it. A person who got it by mistake could type somebody else's name and email with their own password. So:
- Review says: "Approve only if you know this person sent it. Ask them if you're not sure."
- Someone who opens a link that was already used is told so, and to tell their administrator if it wasn't them. A forwarded link is found out before anyone is approved.
- Review warns when the email looks personal (gmail.com and similar) or was corrected by the administrator.
- An email that already has an account can't be approved. The person is never told that on their page.

### The link itself
- 32 random bytes, written as 64 letters and digits as invitations are. Only its SHA-256 hash is stored. The address is the first WEB_ORIGIN, /sign-up. The page takes the secret out of the address bar at once, asks search engines to stay away and sends no referrer.
- **Two public POST routes,** open and send, with the secret only in the JSON body, never in a path or a query. Each has its reviewed reason and its own exact line in the web's allowlist; the Origin, CSRF and server-secret checks stay. The other routes are System administrator only.
- **Sending** takes no session and gives none. One transaction locks the link's row, checks it is unused and unexpired, saves the details and the password's Argon2id hash and marks it used. Two people pressing Send together: one succeeds. The link is checked before the slow password hashing.
- **Approving** is one transaction under the user-administration lock: lock the sign-up, check it still waits, make the account through the same code as Add by hand (`UsersService.create`), remove the sign-up's details. The password is the person's own, so no change is asked at the first sign-in.
- **Limits:** opening and sending count toward the sign-in limit, 100 from one address in 15 minutes, and 10 sends for one link in 15 minutes.

### Refused, and why
| When | What the person sees |
|---|---|
| Their sign-up waits | "Waiting for approval." If you didn't send it, tell your administrator now |
| It was approved | "You're approved." Go to sign in. If you didn't sign up, tell your administrator now |
| Expired, cancelled, declined, unknown | "This link doesn't work any more." One answer for all, and never a name. Ask for a new one |
| Part of the link is missing, or the page was refreshed | "Open the whole link again", from the message |
| A password too short, two that don't match, a missing name or email | said on the field; nothing is used up |
| Too many tries | "Try again in 15 minutes. Your link still works." |
| The workspace is being updated or can't be reached | "Not ready yet. Your link still works. Try again in a few minutes." |
| The answer was lost while sending | "We don't know if it was sent." Open the link again: it says if your sign-up is waiting |

| When | What the administrator sees |
|---|---|
| Another administrator approved or declined it first | 409 "Sam Reed already approved this." Reload |
| The link was used while you pressed Cancel link | 409 "Someone has just signed up with it." Reload to review |
| The email has an account | 409, on the email field: "Taylor Brooks already has an account with this email." Correct it or decline |
| The answer was lost while sharing | "We don't know if it worked." If a link was made it can't be shown again: cancel it and share a new one |
| The answer was lost while approving | "We don't know if it worked." Reload to see |

### Kept, and never kept
- **One row for each link:** the hash, role, note, who made it and when, until when, and once used the name, email and password hash.
- **Name, email, note and password hash are deleted** when the sign-up is approved (they are the account's then), declined, or not decided in 14 days. The daily clean-up does the last one. A finished row (role, who, when, how it ended) is deleted after 90 days.
- **Security history:** Account created gains "from a sign-up link", with who shared it and who approved it. A link or a declined sign-up has no account, so it has no row there.
- **Never** stored, logged or sent anywhere by the workspace: the link, its secret or a password. An uncopied link asks before you leave, as a password does today.
- Nothing goes to Claude, Google or email.

### Messages and alerts
- **Slice 1:** administrators see waiting sign-ups in Needs you on their home page, and as a count beside Staff accounts in the menu.
- **Slice 2:** a Telegram message to the administrator who shared the link, or to every everyday administrator when that person is off: "Someone signed up with your link. Review it in Staff accounts." It names nobody.
- **Emailing isn't authorized** and isn't here: the administrator sends the link and the approval message themselves.

### Migration and rollback
- **Slice 1:** one additive table, staff_sign_ups. The rollback refuses while a sign-up waits. Links that aren't used yet stop working.
- **Slice 2:** a new alert kind, STAFF_SIGN_UP, in the deliveries' check. Its rollback refuses while such an alert exists.

### During the deploy
- **The API goes first.** A newer web with an older API gets no sign-ups in its answer and hides the button and the card. A link opened then says "Not ready yet"; that comes only from the older API's missing route, because the newer API gives each refusal its own reason.
- An older web shows no sign-ups. They wait until it is updated.
- **Slice 2 needs a quiet time:** an older API could send the new alert as a blank message.

### Live demo
One link not used yet and two sign-ups waiting, one with a personal email. /sign-up shows the form for a made-up role.

### Not included
- One link for many people, bulk approval, and emailing or texting a link.
- Checking the email with a code (choice 3).
- A link for setting a new password, or for the first password of someone added by hand: both stay as they are today.
- Showing a link again. Applicants' and drivers' links, which stay as they are.

### Slices
1. **Sign up and approve** (3 days): the table, /sign-up, Share sign-up link, the Sign-ups card, Review, Needs you and the count, the demo.
2. **The Telegram message** (1 day).

Section 102 (on dev) changes the same Staff accounts window. Build after it is on main, from the newest dev.

### Decisions
1. An administrator approves each sign-up. **Default: yes.** Without it, anyone the link is forwarded to gets in.
2. How long a link works. **Default: 7 days.** Or 3 days.
3. The workspace emails a code to check that the email is really theirs. **Default: no.** It needs your authorization, and a new person may not have their work mailbox yet. Approving does this check instead.
4. Which roles a link can't be for. **Default: administrator, GM, team lead and View only.**
5. A Telegram message when someone signs up. **Default: yes, slice 2.**
