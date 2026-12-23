# Section 92, Stolen accounts, lost laptops and new administrators: design review (Dec 22, 2026)

Rules sheet: docs/workflow/sheets/section-92-stolen-accounts.md. Screens: Design System section 92 (13 Secure*Screen; source copy docs/stolen-accounts/pages103.cjs).

## Pass 1
- **Reviewers:** always UX, accessibility, wording and architect; security (sign-in steps and new routes), privacy (security history, Telegram) and database (a new alert kind, sign-in limits).
- **Judge:** 67 findings became 28 Should fix. No Blockers.
- **All 28 are fixed in the sheet and, where they show, the screens. The main ones:**
  - A Telegram connect link made before the account was secured still worked for 30 minutes. It is now always cancelled.
  - Unlock couldn't clear the limit where the person typed, because it is stored under a hash nobody can look up. A short-lived random marker does it, with no address kept and no migration.
  - Sign out everywhere didn't stop a stolen laptop still signed in to Google. The dialog says so and offers Secure account.
  - After wrong passwords the alert pushed a new password, which would let an outsider stop staff working. It now offers Unlock only.
  - An administrator's own email could be changed with no code. It now needs one.
  - The Telegram message could reach only the person who made the change. It now goes to every everyday administrator.
  - "Someone got past the password" and "Nothing changed in the last 7 days" could be untrue.
- **Smaller than proposed:** no column for the limits, no Unlink tick in Sign out everywhere, no special message to an earlier Telegram chat, no record of where codes were typed.

## Pass 2: the fixes
Two reviewers: UX (also for accessibility and wording) and security (also for architect, database and privacy). No separate judge; the author checked the findings.
- No Blockers, 5 Should fix, all fixed: the password screen's words after Reset two-step; your own account after wrong passwords; the shorter table back in slice 1, or its menu is out of view on a laptop; two-step changed after the dialog opened; the order that keeps the bot and Secure account from blocking each other.
- These last fixes were not reviewed again: a third pass is only for a Blocker.

## Not checked
Dark mode, and anything in a running app: nothing is built.

## For the user
1. Reset two-step always makes a new password, or keep a tick to leave it out? Recommended: always.
2. Sign out everywhere replaces Forget devices? Recommended: yes.
3. Your code every time for an administrator's account? Recommended: yes.
4. The Telegram message to every administrator, the one who did it and the one it is about included? Recommended: yes.
5. A keep period for security history, as its own small follow-up? Recommended: yes.
