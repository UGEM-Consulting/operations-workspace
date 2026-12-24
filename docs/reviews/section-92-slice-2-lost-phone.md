# Section 92 slice 2: code review (Dec 23, 2026)

Range c96f5691..6a56315a. Reviewers: engineer, architect, security, database, privacy, tests, UX, accessibility, wording; then the judge. The reviewers read the code and screenshots and ran nothing.

VERDICT: Ready to merge after the Should fix items.

BLOCKERS
None.

SHOULD FIX (all fixed)
1. [stale-version] "Reset again" could replace a password the person had already chosen, and a new two-step setup (engineer, architect, security, tests). Now 409 PASSWORD_REPLACED, nothing changed.
2. [accessibility] The reset button stayed off with no reason while the account was read (UX, accessibility). "Reading their account…" shows in the signature line's place.
3. [accessibility] The dialog opened on the tick, past "What happens" (accessibility). It opens on its title.
4. [wording] It said "lost the phone" to people who get codes by email (wording). They have their own sentence, as on the sign-in page; the approved one stays for the authenticator app.
5. [test-gap] No API test read resetMakesPassword or the event details from GET security (tests).
6. [test-gap] Two refusals of a reset didn't check that nothing changed (tests).
7. [wording] The history said "Role changed" when only a team lead's dispatcher record changed (wording).

LATER
- Fixed with the above: after a lost answer, Reset again works until the password is replaced, not only for 10 minutes (engineer; the untested time limit went with it); slice 4's cleanup list names this slice's temporary code (architect); docs that promised field names only (privacy); Reset two-step in the password-limits test, and the team lead's role in the history (tests).
- The user's word, because the approved screens don't have them: "Don't send it to their email or Telegram" on the password screen (wording, privacy); a line that Google and Telegram stay connected, pointing to Secure account for a stolen phone (UX, security, wording); "Two-step verification is optional" in place of "It's optional" (wording).
  **Added Dec 24, 2026** on the user's yes, all three (the line about Google and Telegram without pointing to Secure account).
- Left: what was done is worded in three places (architect); the status of a team lead turned on again is untested (tests); the shared tick's label is about 24px high on phones, for its own change (accessibility).

DROPPED: always saying "their saved signature, if they have one" (the approved screen has the definite line).

## Fix check (Dec 23, 2026, commit f2412434)
Engineer, tests, accessibility and wording, who between them raised every Should fix; the architect, security and UX findings were the same ones. All fixed, nothing new above Later, so no judge pass and no third pass.
- Laters fixed: the line read out once the account is read sounded as if the signature was already deleted (wording); a password made another way doesn't count as a reset whose answer was lost, now tested (tests).
- Left: a reset dialog left open from before another administrator's reset, pressed for the first time after the person set up a new phone, still resets it (engineer). It needs two administrators on the same person, and the tick says they checked with them.

## Testing Section 92, slice 2 (Reset two-step verification, history details) on staging

**Before you start:** add a new staff account with the role Dispatch manager and a fictional name (the "test manager"), and turn on two-step verification for it with an authenticator app, in a second browser. Don't use the shared staging accounts: the reset changes the password, and the automatic staging checks sign in with those.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Admin › Security, the test manager's menu, Reset two-step verification… | What happens, and one tick, empty; the red button is off until you tick it | Computer |
| 2 | Administrator | Tick, then Reset two-step verification | "… two-step verification is reset" with a new password, shown once, and a Done line | Computer |
| 3 | Administrator | Close without copying | It asks first. Copy the password, then "I've given it to …" | Computer |
| 4 | Test manager | Look at the second browser, then sign in with the old password | Signed out; the old password is refused | Computer |
| 5 | Test manager | Sign in with the new password | It asks for your own password, then lets you in without a code | Computer |
| 6 | Administrator | Read Security history | "Two-step verification reset" with what was done under it; "Account created" with the role | Computer |
| 7 | Administrator | In Staff accounts change the test manager's role, then turn the account off and on | The history says from which role to which, "Account turned off" and "Account turned on" | Computer |
| 8 | Administrator | Open Reset two-step verification and the history | Everything fits, nothing scrolls sideways | Phone |

**Edge cases from the rules sheet**
- [ ] Someone on email codes: the dialog says they can't get into their email, not that they lost a phone
- [ ] Someone with two-step off: no Reset two-step in the menu
- [ ] In step 2, turn off the Wi-Fi just before pressing the button: "We don't know if it worked". Wi-Fi on, Reset again gives a password that works
- [ ] Older history rows: only what happened, nothing made up

**Not on staging:** another administrator making a password in the last 10 minutes, and Reset again after the person chose their own. Both are covered by tests.

**Send back:** the step number and what you saw, one line each.
