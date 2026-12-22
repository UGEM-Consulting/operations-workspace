## Section 92: Stolen accounts, lost laptops and new administrators

**Status:** drawn Dec 22, 2026, for approval. Nothing is built.

**Why:** the review of Admin › Security (docs/reviews/security-page-2026-12-22.md, findings 1, 2, 3, 4 and 11) found that the page can't stop someone who is in another person's account, doesn't show password guessing, and tells nobody about a new administrator. The user asked for this design on Dec 22.

Screens: Design System section 92 (Secure*Screen).

### What changes
| Problem | Today | New |
|---|---|---|
| Someone else may be in an account | Reset password in Staff accounts; Google and Telegram stay connected | **Secure account**: one action that closes every way in |
| A lost or stolen laptop | Forget devices, which signs nobody out | **Sign out everywhere**, which also forgets the devices. It replaces Forget devices |
| A lost phone | Reset two-step leaves the old password working | Reset two-step also makes a new password, unless you untick it |
| Too many wrong passwords | Shown nowhere; Unlock says they aren't locked | Shown on the page, and Unlock clears it |
| A new or changed administrator | Nobody is told; an open browser is enough | Your authenticator code is asked first, and administrators are told on Telegram |

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator | Security | everything below, never on their own account |
| Emergency administrator | the same | the same; it exists for this |
| Everyone else, the GM and IT included | nothing new | nothing (403, as today) |

For your own account the page links to Account security. Changing your password there already signs you out everywhere else.

### Secure account
In every active person's menu, and first on a lock's alert. It always does all of this together, in one transaction:
1. makes a new password, shown once, which they replace when they sign in;
2. signs them out everywhere and forgets their devices;
3. ends a lock from wrong codes or wrong passwords, since the new password makes it pointless.

It offers three ticks. Each shows only when it applies:

| Tick | Starts | Why |
|---|---|---|
| Unlink Google | on | Google signs in without the workspace password |
| Disconnect Telegram | on | whoever connected it keeps getting the workspace's alerts |
| Reset two-step verification | off | on when they lost their phone, or didn't set it up themselves |

- **Changed in the last 7 days** lists what a thief could have left behind: Google linked, Telegram connected, two-step set up or replaced, a recovery code used, new recovery codes. Each has its time. With nothing to list it says "Nothing changed in the last 7 days."
- **It says what it can't do:** "This doesn't change their Google password. If their email may be taken too, reset it in Google first."
- **The password is given by phone or in person,** "not to their email or Telegram, which may be taken too".
- The saved signature is cleared, as with any password an administrator sets.
- Turning an account off stays in Staff accounts. The menu links there (**Open in Staff accounts**).

### Sign out everywhere
For a lost or stolen laptop. It ends every session and forgets every device. The password, Google and Telegram stay. The dialog says to use Secure account if someone may know the password. It needs no tick that you spoke to them: a stolen laptop can't wait, and all it costs them is signing in again.

### Reset two-step verification
As today, plus the tick **Also make a new password**, on. With it off, the dialog warns that anyone who knows the current password can sign in and set up their own phone. (When two-step is optional for them: can sign in with no code.) It keeps its one confirmation tick, "I checked with Casey by phone or in person".

### Locks
| What happened | On Security | On the home page |
|---|---|---|
| 6 wrong codes in 15 minutes: codes refused for up to an hour | red alert: "Someone got past Casey's password or Google sign-in, then typed wrong codes." | Needs you, as today |
| 20 wrong passwords in 15 minutes: sign-in with a password refused everywhere until the 15 minutes end | red alert | Needs you (new) |
| 10 to 19 wrong passwords in 15 minutes: the place they were typed may be refused | amber alert | no |

- **The limits themselves don't change** (10 from one address, 20 in all, per 15 minutes). One address can never reach 20, so without the amber line the most common case, someone mistyping at their own desk, would stay hidden.
- Each alert has **Secure account** and **Unlock**, and says which to use: Unlock if the tries were theirs, Secure account if not.
- **Unlock** clears both kinds for that person, the limit where they typed included. No address is shown or kept. The count of code locks stays, so the next one still lasts an hour.
- A lock that has ended leaves the page when it ends, and pressing Unlock too late says so and reloads.
- Google sign-in still works during a password lock. The alert says so when they have Google linked.
- The sign-in page answers exactly as today, for known and unknown emails alike. The history row is written after the answer, so its time gives nothing away.

### Administrators
**One rule for both parts:** creating an administrator, giving someone the role, or changing anything but the name on an administrator's account (email, role, on or off, emergency mark, password, two-step, Google, Sign out everywhere, Secure account).

1. **Your code first.** The dialog asks for the current code from your own authenticator app. Never a recovery code. It is checked last, after every other refusal, so a refused change doesn't use it up. A wrong code counts toward your own code lock.
2. **Administrators are told on Telegram,** at once: every active everyday administrator with Telegram connected, **you included**. An open browser is the risk, and today there is only one everyday administrator. The account it is about isn't told.

Unlock is left out of the rule: it changes nothing about how they sign in.

### Refused, and why
| When | Answer |
|---|---|
| Your own account | 400 "Use Account security for your own account." |
| Another administrator secured it in the last 10 minutes | 409 "Taylor Hart secured this account at 4:31 PM. Ask them for the new password, or secure it again." The button becomes **Secure again** |
| The account was turned off meanwhile | 409 "This account is off, so nobody can sign in to it. Reload." |
| What a tick would remove is gone already | not refused; it counts as done |
| Your code is wrong, or used already | 400 "That code didn't work. Enter the one your app shows now." What you chose is kept |
| Too many wrong codes of yours | 429 "Too many incorrect codes. Try again in 15 minutes." |
| No lock any more | 409 "They aren't locked out any more." The page reloads |
| You are no longer an administrator | 400, as today |

If the answer is lost (no connection), the new password may already be set. The dialog says so and offers **Secure again**.

### Kept, and never kept
- **Kept in the security history:** Account secured (with which ticks), Signed out everywhere, Many wrong passwords (at 10; at most once an hour for an account), and which lock was ended. Account created and Role changed also store the role, from and to; Turned on or off stores which. The page shows these details in words.
- **Never:** a password, a code, an IP address or a place, which email was typed when no account has it, or anything from Google or Telegram.
- Claude is sent nothing.

### Messages and alerts
One new Telegram message to administrators, people only, never a group: **"An administrator account in UGEM Workspace was just added or changed. If you didn't expect that, check Security now."** with the link. It names nobody. Skipped at send time for someone who is no longer an everyday administrator. No message about locks: anyone outside could set those off on purpose.

When no administrator has Telegram connected, Security says so: "Nobody is told when an administrator is added. Connect Telegram in Account security."

### Migration and rollback
One additive migration: the new alert kind ADMIN_CHANGED. Its rollback refuses while such an alert exists. Security events have no fixed list of kinds.

### During the deploy
API first, no quiet time needed for slices 1 and 2.
- **Older web:** Forget devices keeps its route and works as before. Adding or changing an administrator without a code answers 400 "Reload the page: your authenticator code is needed." New history rows show as "Recorded".
- **Older API:** the new web hides Secure account and Sign out everywhere when the answer doesn't offer them, and shows today's actions.
- **Slice 3:** an older API could pick up the new alert and send a blank message, as with every new kind. Deploy it at a quiet time.

### Live demo
One person locked after wrong codes, one with 12 wrong passwords, one with Google and Telegram connected this week, and history rows of each new kind. Saving answers a believable success, as everywhere.

### Not included
- Telling the person themselves by email or Telegram: either may be taken.
- Showing where someone signed in from: no address is kept, by design.
- Search, tabs, paging and older history (findings 6, 7 and 12): their own piece of work. Only the details named above are added here.
- Changing any limit, or a code for everyday changes to other staff.
- Google's own password, or signing out of Google.

### Slices
1. **Stop a thief** (2 days): Secure account, Sign out everywhere, the new password with Reset two-step, the shorter table with its menu in view at 1366px.
2. **See the locks** (1–2 days): wrong passwords on the page and the home page, Unlock for both, locks that leave when they end.
3. **Administrators** (2 days): your code first, the Telegram message, the roles in the history. Until it ships, Secure account works on administrators without a code, as Reset two-step does today.

### Defaults to confirm
1. Sign out everywhere **replaces** Forget devices.
2. Unlink Google and Disconnect Telegram start **ticked**; Reset two-step starts **unticked**.
3. Your authenticator code is asked **every time** for an administrator's account, with no "remember for a while".
4. The Telegram message also goes to **the administrator who did it**.
5. Locks after wrong passwords are shown but **send no Telegram message**.
