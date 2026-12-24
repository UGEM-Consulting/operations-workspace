## Section 92: Stolen accounts, lost laptops and new administrators

**Status:** approved by the user Dec 23, 2026, with all five defaults. Built in the slices below; slice 1 built Dec 23, 2026, on dev and passed the user's staging test the same day; slice 2 built Dec 23, 2026, on dev (b70204b0), passed the user's staging test the same day; slice 3 built Dec 23, 2026, on dev (b5cd2223), its staging test run by Claude the same day (all but the 20 wrong passwords from two connections); slice 4 built Dec 23, 2026, on dev (293905f3), its staging test run by Claude the same day (all 9 steps; the Telegram messages themselves are for the user to see), staging visual check clean.

**Why:** the review of Admin › Security (docs/reviews/security-page-2026-12-22.md, findings 1, 2, 3, 4 and 11) found that the page can't stop someone who is in another person's account, doesn't show password guessing, and tells nobody about a new administrator. The user asked for this design on Dec 22.

Screens: Design System section 92 (Secure*Screen). Design review: docs/reviews/section-92-stolen-accounts-design.md.

### What changes
| Problem | Today | New |
|---|---|---|
| Someone else may be in an account | Reset password in Staff accounts; Google and Telegram stay connected | **Secure account**: one action that closes every way in |
| A lost or stolen computer | Forget devices, which signs nobody out | **Sign out everywhere**, which also forgets the devices. It replaces Forget devices |
| A lost phone with their codes | Reset two-step leaves the old password working | Reset two-step always makes a new password too |
| Too many wrong passwords | Shown nowhere; Unlock says they aren't locked | Shown on the page, and Unlock clears it |
| A new or changed administrator | Nobody is told; an open browser is enough | Your authenticator code is asked first, and administrators get a Telegram message |

The built page's other parts stay: the amber alert for someone who must set up two-step and hasn't, and the badges Emergency account, Off, Required but not set up, and Linked · email differs.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Administrator | Security | everything below, never on their own account |
| Emergency administrator | the same | the same; it exists for this |
| Everyone else, the GM and IT included | nothing new | nothing (403, as today) |

For your own account the page links to Account security. The one thing you can still change on yourself in Staff accounts is your email (as today), now with your code and the message.

**A person's menu** shows only what applies: Secure account; Unlock, while locked; Clear wrong passwords, in the amber case; Sign out everywhere; Reset two-step verification, with two-step on; Unlink Google, with Google linked; Open in Staff accounts (that person's email in the search, All tab). An account that is off has only the last one.

### Secure account
In every active person's menu, and on the alert after wrong codes. It always does all of this together, in one transaction:
1. makes a new password, shown once, which they replace when they sign in;
2. signs them out everywhere and forgets their devices;
3. ends their locks and limits, for passwords, codes and emailed codes;
4. cancels any Telegram connect link they made and haven't used (they work for 30 minutes);
5. deletes their saved signature, as with any password an administrator sets. The dialog says so when they have one.

It offers three ticks. Each shows only when it applies, with when it was connected:

| Tick | Starts | Why |
|---|---|---|
| Unlink Google | on | Google signs in without the workspace password |
| Disconnect Telegram | on | whoever connected it keeps getting the workspace's alerts |
| Reset two-step verification | off; **on** when two-step or recovery codes changed in the last 7 days | a thief may have set up their own phone, or have the recovery codes |

- **Google, Telegram and two-step changes in the last 7 days** are listed by kind and time only, never the Google email or Telegram name: Google linked, Telegram connected, two-step set up or replaced, a recovery code used, new recovery codes. Read from that person's own events, not from the latest 100; Telegram's time comes from the connection itself. With none: "No Google, Telegram or two-step changes in the last 7 days."
- **Nothing is missed.** The person is read again when the dialog opens, and the request names what to **keep**. Each thing kept is sent with the time it last changed, as the dialog showed it (for two-step: the newest set up, replaced or new recovery codes). Anything linked or changed after that is removed and listed under Done.
- **IT help requests follow the Telegram connection** (code review, Dec 23). When it is disconnected, their private and team group requests, closed ones too, stay with IT but lose that chat: answers become notes, and an open one says why. One waiting for them is IT's turn again. Replies to the bot's old messages in that chat reach nobody. One from a department group stays, since it is answered there, and so does one someone else forwarded about them.
- **Order in the transaction:** unused connect links first, then the Telegram connection and its help requests, then the person's row. The bot takes them in that order when someone connects, so the two can't block each other.
- **Google comes second.** "Secure the account now. Then reset their Google password before you give them this one", because the workspace can be closed at once. The password screen repeats it as the next step.
- **The password is given by phone or in person,** never to their email or Telegram. The button "I've given it to Riley" ends the dialog; closing any other way asks first, as today.
- One row in the security history, with its details.
- Turning an account off stays in Staff accounts.
- **Staff accounts › Reset password** gets one line with a link: "If someone else may be in the account, use Secure account in Security."

### Sign out everywhere
For a lost or stolen computer. It ends every session, forgets every device and cancels unused Telegram connect links. The password, Google and Telegram stay. It needs no tick that you spoke to them: a stolen laptop can't wait, and all it costs them is signing in again.
- **When Google is linked, or they get codes by email, or two-step is off,** the dialog warns that the computer may still be signed in to their Google or email, so it could get back in, and offers **Secure account instead**. With two-step off it says instead that the computer may have saved their password, so whoever has it can sign in again, and adds Google when it is linked (changed from the approved screen in the code review, Dec 23).
- For a lost phone with their codes, it points to Reset two-step verification.

### Reset two-step verification
As today, and it always makes a new password, shown once. The screen has Secure account's layout with its own words: titled "Riley Stone's two-step verification is reset", no Google step, and Done lists only what was done. It keeps its one tick, "I checked with Casey by phone or in person", which starts empty with the button off.

Added while building slice 2, not drawn: someone on emailed codes reads "For someone who can't get into the email they get codes on, and lost their recovery codes", as the sign-in page puts it; "Reading their account…" shows until the button can turn on; and Reset again is refused with "Riley has already chosen their own password. Nothing was changed." once the password it warned about is replaced. The history says "Team lead's dispatcher record changed" where the role didn't.

### Any password an administrator makes
One API function serves Secure account, Reset two-step and Staff accounts' Reset password. It ends the password limits (below), and refuses when another administrator made one in the last 10 minutes that the person hasn't replaced yet.

### Locks
| What happened | On Security | On the home page |
|---|---|---|
| 6 wrong codes in 15 minutes: codes refused for up to an hour | red alert: Secure account, Unlock | Needs you, as today |
| 20 wrong passwords in 15 minutes: every password refused until they end | red alert: Unlock | Needs you (new) |
| 10 to 19 wrong passwords in 15 minutes: refused on the internet connection they were typed on | amber alert: Clear wrong passwords (the user's wording, Dec 24, 2026; drawn as Unlock) | no |

- **Wrong codes are serious:** whoever typed them had already signed in with the password or Google, or was at a browser where the person was signed in. The alert says exactly that, since we don't know which.
- **Wrong passwords are not:** nobody got in. The alert says to leave the lock if it wasn't them, and that they can use Google meanwhile when Google would sign them in now: linked, with the same email, and Sign in with Google on for their domain. It doesn't push a new password: that would let an outsider stop our staff working by typing 20 wrong passwords.
- **The limits don't change** (10 from one address, 20 in all, per 15 minutes). One address can never reach 20, so without the amber line the most common case, someone mistyping at their desk, would stay hidden.
- **One alert for each person,** the most serious first. Above 3 people it is one card with a row each.
- **Unlock** clears both kinds. It asks you to confirm "I checked with Lee: the tries were theirs", which starts empty. The count of code locks stays, so the next one lasts an hour, and the dialog says so.
- **How it clears the limit where they typed,** which is stored under a hash of email and address, so nobody can look it up by person: Unlock saves a fresh random marker for that email, under a hashed key, for 15 minutes or more. Sign-in reads it, for known and unknown emails alike, and mixes it into that key, so old tries stop counting. With no marker the key is exactly today's. No address, or hash of one, is kept beside an account. The limit of 100 per address stays.
- **A lock that has ended** stays in place as "This lock has ended", without its Unlock button, until the page reloads, so nothing moves under your finger.
- The sign-in page answers exactly as today, for known and unknown emails alike. The history row is written after the answer.
- **Added while building slice 3, not drawn:** if a lock after wrong codes appeared since the page was read, Unlock is refused ("Riley is now locked out after wrong codes too. Nothing was changed. Reload to read about it before you unlock."), because the administrator confirmed only wrong passwords; someone with both kinds reads "There were also 14 wrong passwords"; ended wrong passwords say "Nobody got in. Lee can sign in again."; when the lock after wrong codes ends first, the wrong codes stay first in what is said, with Secure account (or Account security on your own), and nothing says nobody got in; a row in the history says which lock Unlock ended.
- **Your own account** has the same alerts with no buttons that would be refused. After wrong codes it says to change your password and unlink Google in Account security. After wrong passwords it says only that nobody got in and when the lock or the count ends.

### Administrators
**One rule for both parts:** it applies when the account is an administrator before or after the change. One API function holds the lock, the check that you are still an administrator, your code and the message; every route below calls it.

| Route | Your code | Message |
|---|---|---|
| Add staff member, as an administrator | yes | yes |
| Edit: email (your own included), role, on or off, emergency mark, password | yes | yes |
| Edit: name only | no | no |
| Reset two-step, Unlink Google, Sign out everywhere, Secure account, and the older Forget devices | yes | yes |
| Unlock | no | no |

1. **Your code first.** From your own authenticator app, never a recovery code ("Lost your app? Replace it in Account security").
   - In Staff accounts, Save opens one small dialog that lists the changes and asks for the code. Cancel goes back with everything you typed kept. The dialogs on Security show the same field last.
   - Order in the API: every refusal first, a taken email included, with no locks held; then the code, counted and saved by itself, so a wrong one always counts toward your own code lock; then the change, under the administration lock, with the refusals checked again. In a rare race the code is spent and you enter the next one.
2. **Administrators get a Telegram message** at once: every active everyday administrator with Telegram connected, you and the changed administrator included, while they still are one after the change and have Telegram connected. An open browser is the risk, and today there is only one everyday administrator. The dialog says "Administrators who connected Telegram get a message", that other administrators do when the change takes this person's Telegram or administrator access away, or that nobody does when nobody has.

### Refused, and why
| When | Answer |
|---|---|
| Your own account (all but your email) | 400 "Use Account security for your own account." |
| Another administrator made a password in the last 10 minutes, and it isn't replaced yet | 409 "Sam Reed made a new password at 4:31 PM. Ask Sam for it. If you go on, that password stops working." The button becomes **Secure again** (or Reset again), with the ticks and the code field kept |
| The account was turned off meanwhile | 409 "This account is off, so nobody can sign in to it." Reload |
| Your code is wrong, or used already | 400, never 401: "That code didn't work. Wait for the next one in your app, then enter it." What you chose is kept |
| Too many wrong codes of yours | 429 "Too many incorrect codes. Try again after 10:42 AM. Nothing was changed for Sam Reed." |
| Nothing to unlock any more | 409 "There is nothing to unlock any more." Reload |
| Unlock, but a lock after wrong codes came since the page was read | 409 "Riley is now locked out after wrong codes too." Reload |
| You are no longer an administrator | 400, as today |
| You were signed out while your request waited | 401 "Your sign-in expired. Sign in again." Nothing changed |

If the answer is lost (no connection), the new password may already be set. Secure account and Reset two-step both say so and offer to do it again, with the ticks kept and an empty code field.

### Keyboard, screen readers and phones
- After Unlock or Secure account from an alert, focus goes to the next alert's first button or, with none left, to the People heading. From a menu it goes back to that row's menu button.
- A refusal is read out and takes the focus. A wrong code puts focus back in the code field. Secure account opens with focus on its title, so the list is heard before the ticks.
- **Shared components that change** (slice 1): Alert can put its actions under the text, full width on phones; on phones those buttons and menu items are at least 40px high; each Copy button in the password dialog names what it copies.
- Phones show everything the computer does, history included, as the table's stacked rows.

### Kept, and never kept
- **Kept in the security history:** Account secured (with which ticks), Signed out everywhere, Many wrong passwords (at 10; at most once a day for an account, so an outsider can't push other rows off the page), and which lock was ended. Account created and Role changed also store the role, from and to; Turned on or off stores which. The page shows these in words.
- **For how long:** with no end date, as all security history today (see Defaults, 5).
- **Never:** a password, a code, an IP address or a hash of one beside an account, a place, which email was typed when no account has it, or anything from Google or Telegram.
- **Claude:** nothing new is sent. The morning plan already sends a code lock as Person 1 with its end time; password locks stay out of it and show under Not in the plan. Co-driver doesn't read any of this.

### Messages and alerts
One new Telegram message to administrators, people only, never a group: **"An administrator account in UGEM Workspace was just added or changed. If you didn't expect that, check Security now."** with the link. It names nobody. Skipped at send time for someone who is no longer an everyday administrator. No message about locks: anyone outside could set those off on purpose.

When no administrator has Telegram connected, Security says so: "Nobody is told when an administrator is added or changed."

### Migration and rollback
One additive migration, in slice 4: the new alert kind ADMIN_CHANGED. Its rollback refuses while such an alert exists. Security events have no fixed list of kinds, and the marker uses the table sign-in limits already have.

**Added while building slice 4, not drawn:** making an existing account an administrator asks "Make Riley Stone an administrator?" with the button Make administrator; your own email asks "Change your own administrator account?" and says you are signed out everywhere; the emergency mark alone signs nobody out, so nothing says so; open records that move are named among the changes; a refusal about what was typed (an email in use) closes the small dialog and shows in the editor; after a lost answer the code field is emptied, and in Staff accounts the dialog offers Reload; someone who became an administrator after the page was read is refused with Reload.

### During the deploy
On staging the web and the API deploy from one merge, in any order. **Production has none of section 92 (main 46fd27a4), so all four slices arrive there together: deploy the API first, then the web, at a quiet time.**
- **Older API, new web:** without administratorsTold, Security opens and says the workspace is being updated, with only Open in Staff accounts in each row's menu and no buttons on the alerts; Staff accounts asks for no code.
- **Older web, new API:** Forget devices is gone (404). A reset and Unlock are refused with "Reload the page". Changing an administrator without a code answers 400 "Reload the page: your authenticator code is needed." New history rows show as "Recorded".
- **Older web, new API, Reset password:** when another administrator made a password in the last 10 minutes, an older page shows the refusal but has no Reset again. Reloading brings the new page.
- **Older API and Unlock:** it ignores the marker, so someone may stay refused at their desk until the 15 minutes end. While both run, Unlock may be refused once: press it again.
- **Slice 4** also removes the secureAccounts flag and the web's branches for an API without it, and slice 2's: resetMakesPassword (API, schema, demo, page), onNoPassword, the older reset dialog in staff-security.tsx, reset-words.ts with its test, and MfaService.adminReset with the optional confirmed, and slice 3's: codes required in UnlockDto, and Unlock's check for an API without passwords goes.
- **Slice 4:** an older API could pick up the new alert and send a blank message, as with every new kind. Deploy it at a quiet time.

### Live demo
One person locked after wrong codes, one with 20 and one with 12 wrong passwords, one with Google and Telegram connected this week, a second administrator, and history rows of each new kind. Saving answers a believable success, as everywhere.

### Not included
- Telling the person themselves by email or Telegram: either may be taken.
- Showing where someone signed in from: no address is kept, by design.
- Search, tabs, paging and older history (findings 6, 7 and 12): their own piece of work.
- Changing any limit, or a code for changes to other staff.
- Google's own password, or signing out of Google.
- Removing an MC's Google connection, which unlinks everyone who used it: it has its own confirmation.
- Later: a limit on how often one account can be unlocked, and Telegram connected or disconnected in the history.

### Slices
1. **Stop a thief** (2–3 days): Secure account, Sign out everywhere, the one function for passwords with the marker, the line in Reset password, the shorter table with its menu in view at 1366px, the shared component changes, Settings' search words. A test gives an account every way in, secures it, and fails if any survives, two-step changed after the dialog opened included.
2. **A lost phone** (1–2 days): Reset two-step with its new password, the history's details.
3. **See the locks** (2 days): wrong passwords on the page and the home page, Unlock for both, one alert each.
4. **Administrators** (2–3 days): your code first, the Telegram message. (The roles in the history came with slice 2.) Until it ships, Secure account works on administrators without a code, as Reset two-step does today.

### Defaults (all five confirmed Dec 23, 2026)
1. **Reset two-step always makes a new password.** The other option is a tick to leave it out, which keeps the risk the review found.
2. **Sign out everywhere replaces Forget devices.**
3. **Your code is asked every time** for an administrator's account, with no "remember for a while".
4. **The Telegram message goes to every administrator,** the one who did it and the one it is about included.
5. **How long security history is kept** gets its own small follow-up, as a period in Keeping records. Until then it stays with no end date.
