## Section 104: A sign-up link for new staff

**Status:** approved by the user Dec 31, 2026, with all five defaults. Slice 1a is built and reviewed on its branch (docs/reviews/section-104-slice-1a.md); not on dev yet.

**Why:** the user asked on Dec 31, 2026: "can we make staff account creation with sharing link?", and then: "the point of adding this feature was not to ask for their info and just share link", with "one link per person". The first drawing (a personal link for an account the administrator fills in) is replaced by this one; it is in git at 71e1ef49.

Screens: Design System section 104 (SignUpLink*Screen, source docs/sign-up-links/pages115.cjs).

### How it works
1. An administrator presses Share sign-up link, chooses the role and copies a message with the link. **No name or email is asked.**
2. The person opens it, types their name and work email, and chooses their own password.
3. The page shows them **a short code**, which they send to whoever gave them the link. They have no account yet and can't sign in.
4. The administrator presses Review in Staff accounts, types the code, checks or corrects the details, and approves or declines. Approving makes the account.
5. The workspace shows a message to send them. They sign in with their own password, and set up two-step verification when it is required. Google can be connected later, in Account security.

The button Add staff member becomes **Add by hand**, and its window is titled Add a staff member by hand.

### Who can see and do what
| Role | Can do |
|---|---|
| Administrators, the emergency one too | share a link, cancel it, review any sign-up, whoever shared the link |
| Whoever has the link | see the role it is for, and send one sign-up |
| Everyone else, IT, the GM and View only included | nothing (403), as for Staff accounts today |

**Roles a link can be for:** Dispatch manager, Safety Director, Safety lead, Safety Manager, Insurance and claims manager, Recovery manager.

**Added by hand, as today:** System administrator, General manager and IT specialist (they can open or change other people's accounts), Team lead (needs a dispatcher record; IT usually makes it) and View only (what they see has to be chosen first).

- **One list in the API,** beside CLAIMS_ROLES. It is checked when a link is made and again on the final role at approval (400 otherwise), and sent to the web, which shows what it is sent. A test fails until a new role is put on one side or the other.
- Role names come from roleLabel, on /sign-up and in the messages too.
- The role can be changed in Review, to another role on the list. Also views and Can also run load recoveries are set there, never by the person, with the same words as in the staff account window.

### States
| State | In Staff accounts | What moves it on |
|---|---|---|
| Link not used yet | the role, your note, who made it and until when, with Cancel link | a sign-up, the end date, Cancel link |
| Waiting for approval | name, email, role, since when and when it is deleted, with Review | Approve, Decline, or 14 days |
| Approved | an ordinary account | final |
| Declined, cancelled, expired | gone from the list | final. Share a new link |

- **How long:** a link can be used for 7 days, as an applicant's invitation can. Once used, it keeps saying Waiting or Approved after those 7 days.
- **One link, one sign-up.** A sent sign-up can't be changed by the person; the administrator corrects a typing mistake in Review.
- **The Sign-ups card** is above the list, only while there is something in it: waiting ones first, oldest first, all shown. Links not used yet come after, 3 shown and the rest behind Show more.
- **An administrator who is turned off, changes role or is secured** (section 92): their unused links end. Sign-ups already sent still wait for another administrator.
- **A note is optional,** seen by administrators only.
- **Opening the page uses nothing up.** The secret is after the # in the address, which browsers and Telegram's link preview never send.
- **Go back** in Decline returns to Review with what was typed. Closing Review with changes asks first, as every window does.

### Approving is the safety check
The link proves only that someone had it. Someone who got it by mistake could type the right person's name and email with their own password, and the right person would honestly say "yes, I signed up". The code settles it:
- **The code** has 6 letters and digits without look-alikes; capitals and spaces don't matter, and one that isn't 6 characters is refused on the field without using a try. The sign-up page makes it and sends it with the details, so the person still has it when the answer is lost. It is kept as an Argon2id hash. It is shown on that page only, and never again.
- **Approve needs it.** The administrator gets it by phone, in person or in a chat they already use with the person, not from the email on the screen. After 5 wrong codes the sign-up can only be declined.
- **No code** (page closed, or somebody else used the link): decline, and share a new link.
- Someone who opens a link that was already used is told so, and to tell their administrator if it wasn't them.
- An email that already has an account can't be approved. The person is never told that on their page.

### The link itself
- 32 random bytes, written as 64 letters and digits as invitations are. Only its SHA-256 hash is stored. The address is the first WEB_ORIGIN, /sign-up. The page takes the secret out of the address bar at once, asks search engines to stay away and sends no referrer.
- **Two public POST routes,** sign-up/open and sign-up/send, in a controller of their own, with the secret only in the JSON body. Each has its reviewed reason and its own exact line in the web's allowlist; the Origin, CSRF and server-secret checks stay. Everything else is under users/sign-ups, System administrator only, which the emergency administrator may already use.
- **Sending** takes no session and gives none. In order: check the link without a lock, hash the password and the code, then one short transaction that locks the row, checks again that it is unused and unexpired, and saves. If it was used meanwhile, the code is compared there too: the same code is answered "sent". Two people pressing Send together: one succeeds.
- **Approve first checks the code,** before that lock. A wrong one is counted and saved by itself, as checkAdministratorCode does, so it counts even though the approval is refused, and tries at the same moment can't pass 5. Any other refusal uses no try.
- **Approving** is then one transaction inside AdministratorChanges.run: the administration lock, then the sign-up's row, checked again: still waiting, the same sign-up, tries left. **The part of UsersService.create that makes the account moves into one shared function** that takes a ready password hash and whether a password change is asked. Add by hand and Approve both use it. No change is asked here: the password is the person's own.
- Sharing, cancelling and declining take the same lock, which checks that the administrator still is one.
- **Limits of its own,** never the staff sign-in's: 100 opens and 20 sends from one address in 15 minutes, 10 sends for one link, and 60 sends a minute in all, counted only for a link that was found.

### Refused, and why
| When | What the person sees |
|---|---|
| Their sign-up waits | "Waiting for approval." Send your code; if it wasn't you or you lost the code, tell them now |
| They press Send, but the link was used meanwhile | "Someone already signed up with this link. What you just typed wasn't sent." Tell the person who gave you the link |
| It was approved | "This sign-up is approved." Sign in with the email in your administrator's message |
| Expired, cancelled, declined, unknown | "This link doesn't work any more." One answer for all, and never a name. Ask for a new one |
| Part of the link is missing, or the page was refreshed | "Open the whole link again", from the message |
| A password too short, two that don't match, a missing name or email | said on the field; nothing is used up |
| Too many tries, or the workspace is being updated or can't be reached | on opening, a page with Try again. **On sending, a line above the button, and everything typed stays.** When the answer is lost or the workspace stops answering, nobody can tell whether it arrived, so the page says "We don't know if it was sent" with Send again; details the workspace refuses bring the form back, filled in (slice 1a's review) |
| The answer was lost while sending | "We don't know if it was sent." The form gives way to what they typed, which can't be changed now. Send again sends exactly the same details and code: if they were saved, the API sees the same code and answers "sent"; if not, it saves them now; if someone else used the link, it says so |

| When | What the administrator sees |
|---|---|
| The code is wrong | 409 on the code, with the tries left |
| Another administrator approved or declined it first | 409 "Sam Reed already approved this." Reload |
| The link was used while you pressed Cancel link | 409 "Someone has just signed up with it." Reload to review |
| The email has an active account | 409, on the email: correct it or decline |
| The email has an inactive account | 409, on the email: decline, then make that account active again, with a button to it |
| The answer was lost while sharing | "We don't know if it worked." If a link was made it can't be shown again: cancel it and share a new one |
| The answer was lost while approving | "We don't know if it worked." Reload; if they are in the list, tell them they can sign in |

### Keyboard and screen readers
- When /sign-up changes to another state, focus goes to its heading. Checking your link… is a status line. A field error takes focus to its field. "It wasn't sent" is read out as an alert and focus stays on the button. After the fifth wrong code, "This sign-up can only be declined" takes focus.
- Review opens with focus on its title. What it says about the link and the code is read with it. A changed email is said as a status line under the field.
- After Approve, Decline or Cancel link, focus goes to the Sign-ups heading, or to Staff accounts when the card is gone. "Sign-up declined" and "Link cancelled" are said in a toast.
- The sign-up fields can be filled in by a phone or a password manager: given-name, family-name, username, new-password.
- Leaving asks first while the form is partly filled in, while a code isn't copied, and while an administrator's link isn't copied.

### Kept, and never kept
- **One row for each link:** the hash, role, note, who made it and when, until when. Once used: the name, email, password hash, code hash and the count of wrong codes.
- **The name, email, note, password hash and code hash are deleted when the link ends:** approved (they are the account's then), declined, cancelled, expired, or not decided in 14 days.
- **What stays for 14 days more** is the link's hash, the role, who, when and how it ended, so an old link can still say "approved" and a second administrator is told who decided. Then the row is deleted.
- **The clean-up** is a step in the hourly RetentionService.tick, beside removeUnsavedEstimates, whether deleting in Keeping records is on or off. The list and Approve check the 14 days themselves, so a late run changes nothing.
- **Security history:** Link shared, Link cancelled and Sign-up declined, under the administrator who did it, with the role only. Account created gains "from a sign-up link", with who shared it and who approved it, as account ids.
- **Never** stored, logged or sent anywhere by the workspace: the link, its secret, or the code and password other than as hashes. The help bot treats a message with a sign-up link as it treats a password: deleted where it can, never kept, with its own reply ("That was a sign-up link. Ask the administrator to cancel it and share a new one").
- **Nothing goes to Claude, Google or email.** Names of waiting sign-ups join the names hidden from Claude (knownNames, a word at a time and capitalised first, as load recovery drivers are). The Needs you row isn't part of the morning plan.
- Backup copies can hold these details for about 6 months, as for every deleted record.

### Messages and alerts
- The person's code is the notice: they send it to the administrator who gave them the link.
- **Slice 2:** administrators also see waiting sign-ups in Needs you on their home page, urgent in the last 3 days, and as a count beside Staff accounts in the menu. Both use one count, from an administrator-only route. Unused links aren't counted.
- **No Telegram message (choice 5).** It would need a new alert kind, a second migration and a quiet time for the deploy.
- **Emailing isn't authorized** and isn't here: the administrator sends the link and the approval message themselves.

### Migration and rollback
One additive table, staff_sign_ups, with a unique index on the link's hash. The rollback locks the table and refuses while it holds any row. Security history needs no migration: its kinds have no list in the database.

### During the deploy
- If slices 1a and 1b reach production in one release: an administrator turned off, given another role or secured through the older API in those minutes keeps their unused links for up to 7 days. Check the Sign-ups card after such a change, and cancel them there.
- **The API goes first.** GET /users keeps its shape, because three pages read it; sign-ups have their own route. When that route is missing (an older API) the web hides the button, the card, the Needs you row and the count. Any other failure is shown as an error, never as an empty list.
- A link opened while the API is older says "Not ready yet"; that comes only from the missing route, because the newer API gives each refusal its own reason.
- An older web shows no sign-ups. They wait until it is updated. An older API shows the new history rows as Recorded.

### Live demo
One link not used yet and two sign-ups waiting. /sign-up shows the form for a made-up role, and any code is right.

### Not included
- One link for many people, bulk approval, and emailing or texting a link.
- Checking the email with a code sent to it (choice 3).
- A link for setting a new password, or for the first password of someone added by hand: both stay as they are today.
- Showing a link or a code again. Applicants' and drivers' links, which stay as they are.

### Slices
1. **Sign up and approve,** in two parts, each through review, dev and staging on its own. 1a (3 days): the table, sharing and cancelling, /sign-up with the code, the clean-up, the help bot and masking rules; Share sign-up link stays hidden until 1b. 1b (3 days): the Sign-ups card, Review, approving and declining, history, the demo.
2. **Needs you and the count** (1 day).

Section 102 (on dev) changes the same Staff accounts window. Build after it is on main, from the newest dev.

### Decisions
1. An administrator approves each sign-up, with the person's code. **Default: yes.** Without approval, anyone the link is forwarded to gets in. Without the code, the administrator can approve a stranger who typed the right name.
2. How long a link works. **Default: 7 days.** Or 3 days.
3. The workspace also emails a code to check the email is theirs. **Default: no.** It needs your authorization, and a new person may not have their work mailbox yet.
4. Roles that are still added by hand. **Default: administrator, GM, IT specialist, team lead and View only.** IT can make other people's accounts, so a mistake there costs most.
5. A Telegram message when someone signs up. **Default: no.** The person sends you their code, and Needs you shows who waits.
