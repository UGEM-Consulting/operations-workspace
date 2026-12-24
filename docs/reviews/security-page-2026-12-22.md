# Admin › Security: review of the page as built (Dec 22, 2026)

Review only, on `origin/dev` c123fc92. No product code changed. The bar is docs/workflow/review-panel.md.

**Can someone use a hole right now? No way in was found for an outsider or for any role but an administrator.** Two things to know today:
- **Resetting two-step does not protect an account whose password was stolen.** It makes it easier to take over (finding 1). Reset the password in Staff accounts first.
- **Someone at an administrator's open browser** can make themselves another administrator, and nobody is told (finding 4).

**How it was checked:** the code, area docs and approved screens (section 67) were read. Eleven tests ran through the real API on a local test database with fictional people, in a throwaway test that wasn't kept. The page was opened in the live demo at 1920, 1366 and 390px, by keyboard and in light and dark. Three read-only reviewers (security, engineer, UX) read it, and their findings were checked against the code. Privacy, wording, accessibility and tests had no separate reviewer. Staging and production weren't opened, so the live two-step policy isn't known. MC Google sign-ins were read, not run.

"Proved" means it was run or seen. "Read" means it follows from the code.

Paths: MFA = `apps/api/src/modules/auth/mfa.service.ts`; PAGE = `apps/web/src/features/users/staff-security.tsx`; USERS = `apps/api/src/modules/users/users.service.ts`; AUTH = `apps/api/src/modules/auth/auth.service.ts`.

**Fixed on this branch (Dec 22):** findings 5, 9, 10 and the words in 1. The rest of 1 (a new password in the same step) and everything else is open.

## Answers
1. **Is it true?** Mostly. Two-step state, "Required", code lockouts, expired locks and device counts are right. Last sign-in can move without a sign-in, and some history rows name the wrong account or nobody.
2. **Is it complete?** No. Every recorded kind of event has words, but wrong passwords, password lockouts and ordinary sign-ins aren't recorded, and the details that matter are dropped.
3. **Can an administrator act on it?** Only partly. There is no way from here to sign someone out, reset a password or turn an account off.
4. **Does anyone find out without opening it?** Only about code lockouts and missing two-step (Needs you), and emergency sign-ins (Telegram). Everything else goes unnoticed.
5. **Is it clear and usable?** It reads well and contrast is good. At 1366px the action menus are out of sight, and there is no search.
6. **Is it safe?** Reads and actions are administrators only, and the last administrator is protected. The weak points are findings 4 and 5.

## What works
- GET security and all four actions answer 403 to a dispatch manager and 403 without the CSRF header (proved). The BFF allows only the exact paths.
- No secrets, hashes, session IDs, codes, IP addresses or device names are sent.
- You can't use any of the four actions on yourself. Two administrators turning each other off at the same moment: one succeeds, one is refused (proved).
- Unlock keeps the count of locks, so the next one still lasts an hour. It is recorded with your name.
- An administrator's password reset ends sessions and forgets devices (proved). Giving view-only access makes two-step required at once (proved).
- Unlink Google signs the person out everywhere. Google sign-ins go through the same second step.
- An older API shows "Not available yet". The page itself never scrolls sideways. The lowest text contrast in light is 5.4:1.

## Blockers
None. Findings 1 and 2 come closest.

## Should fix
**1. Reset two-step makes a stolen account easier to take, and its words can be untrue. Proved.** MFA:342-358, 97-115; PAGE:60, 93-97
- Reset removes the second step but keeps the password. It is also the only action here that says "signed out everywhere", so it looks like the right one for a stolen account.
- Example, two-step required: someone has Casey's password, and you reset Casey. The thief signs in first, sets up their own phone and is in. The page then shows a green "Authenticator".
- Example, two-step optional: the dialog says Casey is "asked to set it up again". Casey isn't. The password alone signs in, with no code.
- Fix: correct the words now, using `required`, and add "If someone else may know their password, reset it first in Staff accounts". Then offer a new password in the same step.

**2. Nothing here handles a stolen account or a lost laptop. Read.** PAGE:45-49, 68
- At sign-in, a code is asked only after a correct password or Google sign-in. So a lockout the person knows nothing about means someone else has got past the first step. The page offers only Unlock.
- Forget devices signs nobody out, so a stolen laptop that is signed in stays in until the session ends (8 hours by default). The dialog says so but offers nothing else.
- Reset password and turning an account off do the job, but they are in Staff accounts, and nothing on this page links there. Someone with no two-step, device or Google link has no menu at all.
- Fix: add "Not them? Leave the lock and reset their password" to the alert, and link to that person in Staff accounts there and in every row's menu. Then add Sign out everywhere (`revokeUserSessions` with an event).

**3. Password guessing and password lockouts are invisible. Proved.** AUTH:37-50
- After 20 wrong passwords in 15 minutes the right password is refused too. The page shows no lock, the history has no event, and Unlock answers "They aren't locked out any more".
- Example: someone keeps guessing an administrator's password. The administrator can't sign in with it and nobody can see why.
- Five wrong codes in 15 minutes also leave no trace (proved). Only the sixth is recorded, though the Unlock dialog says "The wrong tries stay in the history".
- Fix: record one event when an account reaches the password limit, and show it as a lock. Keep the limits as they are.

**4. A new administrator alerts nobody and looks like any other account. Proved.** USERS:45-66, 178-180
- Making an administrator asks for no code and sends no alert. The history says "Account created" or "Role changed", with no role shown or stored.
- Example: at an unattended administrator's computer, someone creates an administrator, gets its password on screen and sets up their own phone.
- Fix: tell the other administrators by Telegram, as for the emergency account, and record the old and new role. Asking for a code first is a decision, below.

**5. An administrator's own password can be changed without the current one. Proved.** USERS:101-104
- The page never sends this, but the API accepts a typed `password` for your own account. The generated one is refused for this reason; the typed one isn't.
- Example: someone at an administrator's open browser locks the owner out.
- Fix: refuse `password` for your own account too. One line and a test.

**6. Important events disappear after 100 rows. Proved.** MFA:373-374
- Every sign-in on a trusted device is an event. A role change was gone from the page after 100 of them. With 30 people signing in daily that is about 3 days. There is no older page and no filter. The rows stay in the database.
- Fix: leave trusted device sign-ins out of the main list, then add paging and a filter.

**7. The history leaves out what matters. Proved for on/off, role and policy; the rest read.** PAGE:23-28, 83-91; USERS:178-180
- "Turned on or off" is the same row for both, and which one it was isn't stored.
- "Emergency account changed", "Two-step requirement changed", "View-only access changed", "Google sign-in refused" and the settings rows drop details the API already sends: marked or unmarked, from and to, which department, why.
- Fix: store the new status and role, and show the stored details in words.

**8. (Fixed Dec 23, 2026.) Some rows name the wrong account or nobody. Proved for the policy row and two-step set up; the rest read.** MFA:204, 307, 322, 335, 428, 519; `google.service.ts:233`; `google-connections.ts:176`; `ringcentral.service.ts:82`; `google-actions.ts:759`
- Company-wide changes show the administrator as the account, as if something happened to them.
- When people set up, replace or turn off their own two-step, or use a recovery code, By shows "—".
- Fix: show "Whole workspace" for settings, and store the person as the actor.

**9. Forget devices always records 2, even when there were none. Proved.** MFA:409-411
- With no devices it still writes "Trusted devices forgotten" and answers 2. With three it also says 2. The devices really are forgotten; only the record is wrong.
- Cause: the database driver returns the rows and a count together. No test covers this route.
- Fix: read the first part, as `trusted-devices.ts:93` does, and test 0, 1 and 3 devices.

**10. A locked-out administrator is told to use a recovery code, which is refused. Proved.** PAGE:68; MFA:388, 466
- The lock refuses every code, recovery codes included. The approved sheet made the same mistake.
- Fix: "Wait until the lock ends, or ask another administrator."

**11. At 1366px every row's menu is out of sight. Seen.** PAGE:73-82
- The table is 1,080px wide in a 1,013px space, so the menu is past the right edge. The only sign is a scrollbar below the last person. Forget, Reset and Unlink look as if they don't exist.
- Fix: hide Trusted devices or Google below 1536px, or merge them, so the menu fits.

**12. No search, filter or order by need. Seen.** PAGE:67-92
- The approved screen had search, sort and tabs for People, Events and Lockouts. The built page is one list by name; at 390px it is 3,500px tall with only 12 people, and the history starts at 2,900px.
- With 40 people, someone "Required, not set up" sits somewhere in the middle of the list.
- Fix: the Staff accounts filter bar, and the approved tabs. On phones, leave out Role, Devices and Google unless they need attention.

**13. (Fixed with section 92: Sign out everywhere replaced Forget devices and has no tick, Reset has one, and Unlock's says the tries were theirs.) The confirmations are the wrong way round. Seen.** PAGE:93-108
- Forget devices, harmless and urgent, needs a tick that you checked with the person. Reset, the risky one, has only a sentence and no tick.
- Example: a laptop is stolen and Casey can't be reached. You must tick something untrue to forget it.
- Unlock's approved tick said the tries were theirs. The built one only says you checked.
- Fix: drop the tick for Forget, add it to Reset, and use the approved words for Unlock.

**14. (Fixed with section 92, which shows an ended lock as ended; closing the refusal without Reload now reloads too, Dec 23, 2026.) A lock that has ended stays on screen. The refusal is proved; the screen is read.** PAGE:62
- Example: the lock ends, or another administrator unlocks. Unlock says "They aren't locked out any more", and the red alert stays after you close it.
- Fix: reload the page's data on that refusal, and hide locks past their end time.

## Later
- Last sign-in moves when someone changes their two-step inside an open session (proved, MFA:551). For the emergency account, Settings then shows a sign-in that never happened, with no alert.
- Last sign-in shows only the date; the approved screen had the time.
- An account that is turned off still gets the red locked-out alert and an Unlock button (proved).
- Row states can mislead: a locked person's row shows only a green badge, "Off" means both account off and two-step off, "Linked · email differs" is green, and not linked is blank.
- Roles have different names here and in Staff accounts ("Administrator" and "System administrator"), from a second list in the code (PAGE:20).
- Reset also clears the saved signature, and Reset and Unlink forget trusted devices. The dialogs don't say so (read).
- After a dialog opened from a row's menu, keyboard focus goes to the top of the page (proved). From the Unlock button it returns correctly.
- The Google column comes from the oldest 200 staff accounts and vanishes without a word if that list fails (read, USERS:28).
- Event details the page never shows are still sent to the browser: domains, connection IDs, Google request numbers. No secrets (read).
- If the security read fails, the home page leaves out lockouts without saying so (read, `admin-it-home.tsx:29`).
- Unlock doesn't clear the limit of 5 emailed codes in 15 minutes, so "at once" may not hold for email codes (read).
- With Google linked and email codes, one mailbox can be both steps. Administrators are exempt; the GM and claims manager aren't (read).
- Failed sign-in code emails aren't shown anywhere. The System health review has this as its finding 4.
- The demo has no "Required, not set up", no emergency account and 3 events. No web test covers this page, and the API test covers Unlock only.

## Security events
| Event | On the page? |
| --- | --- |
| Ordinary sign-in, password or Google | **Not recorded**; only the latest date |
| Wrong password, password lockout | **Not recorded** |
| Wrong codes below the limit, sign-out | **Not recorded** |
| Google refused before an account is known | **Not recorded**; log only |
| Code lockout, unlock, emergency sign-in | Yes |
| Trusted device sign-in, added, forgotten | Yes; crowds out the rest (6), wrong count (9) |
| Two-step set up, replaced, turned off, reset, recovery code used | Yes; By is blank for their own actions (8) |
| Password set or changed, email or name changed | Yes |
| Account created, role changed, turned on or off | Yes; no role or direction (4, 7) |
| View-only access, emergency mark | Yes; no detail (7) |
| Google linked, unlinked, sign-in refused | Yes; no reason (7) |
| People unlinked when an MC's Google is removed | **Only the MC's row**; nobody is named |
| Two-step policy, Google, MC Google and RingCentral settings | Yes; wrong account, no detail (7, 8) |
| Claude, Telegram route and Keeping records settings | **Not here**; kept with those settings, mostly the latest change only |

Every event written today has wording; none falls back to "Recorded".

## Design first, or not
- **No design needed:** 5, 8, 9, 10, 11, 13, 14, the words in 1, hiding device sign-ins in 6, storing role and status in 4 and 7.
- **Already drawn:** search and tabs (12).
- **A small design first:** the stolen account steps (1, 2), the password lock (3), the new administrator alert (4), history paging, filter and details (6, 7).

## Decisions for the user
- **Alert other administrators when an administrator is added or reset?** Suggest yes, by Telegram. It needs a new allowed message kind.
- **Ask for your own code before making or resetting an administrator?** Suggest yes. It is the real protection against an open browser.
- **Should Unlock also clear a password lock?** Suggest yes, with the same check by phone.
- **Record every sign-in?** Suggest no for now. Record lockouts, and keep the last sign-in with its time.
- **How long to keep security history?** Nothing deletes it today. Suggest a period in Keeping records.

## Do first
One small slice with tests: 5, 9, 10 and the words in 1. They need no design, and they stop the page giving wrong advice and close the own-password gap. Then design the stolen account steps (1, 2) with the password lock (3).

## Staging test of findings 8, 13 and 14 (Dec 24, 2026)
On dev 06e09dac, run by Claude with new fictional accounts, turned off after.
- **Passed:** someone's own two-step set-up and recovery code name them under By, and no older row of their own two-step has an empty By; settings rows say "Main company" and an MC's say its domain.
- **Passed:** after a refusal, Cancel reads the page again in Unlock (unlocked by someone else first; the alert goes), Sign out everywhere, Secure account and Reset two-step (the account turned off meanwhile). An ordinary Cancel doesn't.
- **Not tested there:** Unlink Google's dialog (needs a linked account), and "Whole workspace", "One MC" and "Nobody here" (no such rows on staging; unit tests cover the words).
- **Staging visual check:** 274 page loads, 3 problems, all 3 in the baseline.

**The clearer words (dev 3f9d6549, Dec 24):** staging test passed (Clear wrong passwords, Reset two-step and the password dialog); staging visual check 274 page loads, 3 problems, all 3 in the baseline.
