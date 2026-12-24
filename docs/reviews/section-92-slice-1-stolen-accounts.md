# Section 92 slice 1: code review (Dec 23, 2026)

Range 118b1e21..acbe0cbe. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording; then the judge. One approved screen changed: item 5.

VERDICT: Ready to merge after the Should fix items. All judged by reading code; nothing was run by the reviewers.

BLOCKERS
None. Items 1 and 2 are real, but each needs a request already under way when the account is secured.

SHOULD FIX (all fixed)
1. [security-boundary] An administrator's request already under way survives being secured (security): `lockAdministration` rechecked role and status, not authVersion. A thief's "add an administrator" waiting on the lock went through after they were signed out. Now 401, in it/sign-ins.ts too.
2. [security-boundary] Unlinking your own Google could bring back a signed-out session (security): `unlinkOwn` waited on the row, then continued with the new version. Now 401.
3. [privacy-scope] Disconnect Telegram left IT help requests answering that chat (privacy): IT's answers still reached it, and it could answer or reopen. Now updates/help-disconnect.ts cuts those requests off; they stay for IT, with a note.
4. [missing-state] An account that is off but still locked offered Secure account, which refuses it (engineer, UX): `securityOverview` sends a lock only for Active accounts, which covers Needs you.
5. [wording] Sign out everywhere gave the wrong reason with two-step off (wording): it spoke only of Google or email, when a saved password is enough. New words, noted in the sheet.
6. [accessibility] Focus was lost on Cancel, Escape or X of a dialog opened from a row's menu (accessibility). Checked in the demo for Secure account, Sign out everywhere and Reset two-step.
7. [accessibility] The alert's link button was 32px high on phones (accessibility).
8. [limit-accounting] Setup and Google-link limits survived, and the test wouldn't notice (engineer, security, tests). Every per-person limit is now seeded and expected gone.
9. [test-gap] "No longer an administrator" was untested (tests).
10. [test-gap] The unknown-email assertion couldn't fail (tests).

LATER
- Fixed with the above: saving a signature while signed out (database); closing after a lost answer reads the page again (UX); a team lead turned on again takes the one function for passwords (architect); sign-in limits and the 7-day rule each in one place (architect); refusals leave Google, Telegram, devices, two-step and the signature, two administrators at once, `disable` with an old sign-in (tests); focus and an announcement on Try again, 40px Copy buttons and link (accessibility); "the new workspace password", what follows the two-step tick, the Sign out lost answer (wording); the older page's refused Reset, in the sheet (database).
- Left: one function for removing two-step (slice 2); remove the secureAccounts flag and older-API branches (slice 4); a test that USER_CREATED counts as a password just made.

DROPPED: the email in the link's search and one line with a link (both as the approved sheet asks); remembered Telegram people; a leftover email enrolment on an administrator; a very narrow deadlock, which is retried; a fixed 600 ms wait in a test.

## Fix check (Dec 23, 2026, commit 16ac4bf9)
Security, privacy, engineer, tests, accessibility and UX (with wording). All ten items fixed; the new help-request cut-off (item 3) had gaps. Every finding was accepted and fixed, so no judge pass was needed. No Blocker, so no third pass.
- [privacy-scope] A reply to IT's old answer in the disconnected chat still reached the request (privacy, engineer). help-intake.ts no longer finds a request with no chat.
- [missing-state] A request someone else forwarded about the person was cut off too (privacy, engineer). Matched by who gets the answers.
- [wording] The help request page said untrue things about a cut-off request: "You forwarded it", "Department group", "Hidden account", email them (UX).
- [test-gap] The `disable` check failed for a used code, not the old sign-in; the 7-day tick was untested (tests).
- Laters fixed: a cut-off request waiting for them goes back to IT; the role half of the administrator check, an off account's lock, and a test wait that could hang are covered; the morning plan leaves out locks of accounts that are off.
- Left: requests in a chat that was disconnected or replaced before Secure account keep that chat (privacy); a mention being sorted at that very second queues one message that fails harmlessly.

## Testing Section 92, slice 1 (Secure account, Sign out everywhere) on staging

**Deployed:** dev at `9fac651a`, live on staging Dec 23, 2026; the staging visual check found nothing new.

**Before you start:** add a new staff account in Staff accounts with the role Dispatch manager and a fictional name (the "test manager" below). Don't use the shared staging accounts: Secure account changes the password, and the automatic staging checks sign in with them. Sign in as the test manager in a second browser and choose a password, and connect their Telegram to the staging bot if you can. You sign in as the administrator.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Admin › Security, the test manager's menu | Secure account… and Sign out everywhere…; no Forget devices | Computer |
| 2 | Administrator | Sign out everywhere, confirm | The second browser is signed out at its next click. The same password still signs in | Computer |
| 3 | Test manager | In Telegram, send /it with a problem to the staging bot, and pick a kind. IT answers from the ticket | The answer arrives | Phone |
| 4 | Administrator | Secure account, leave Disconnect Telegram ticked, confirm | A new password, shown once. Closing without copying asks first | Computer |
| 5 | Test manager | Sign in with the old password, then the new one | The old is refused; the new one asks for your own password next | Computer |
| 6 | IT specialist | Open the ticket from step 3 | A note that their Telegram was disconnected; only Save note, no Send | Computer |
| 7 | Test manager | In Telegram, reply to IT's old answer | The bot stays quiet and nothing is added to the ticket | Phone |
| 8 | Administrator | Staff accounts, Edit the test manager, Reset password | One line with a link to Secure account in Security | Computer |
| 9 | Administrator | Open Security and Secure account | Everything fits, nothing scrolls sideways | Phone |

**Edge cases from the rules sheet**
- [ ] Your own row in Security → only the Account security link
- [ ] A person whose account is off → no Secure account
- [ ] Type a wrong password 10 times for the test manager, then Secure account → the new password works at once at the same computer
- [ ] Security history → "Account secured" with what was closed, never a password

**Not on staging:** two administrators making a password at the same moment, and a request already under way when the account is secured. Both are covered by tests.

**Send back:** the step number and what you saw, one line each.
