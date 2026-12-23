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
- Left: what was done is worded in three places (architect); the status of a team lead turned on again is untested (tests); the shared tick's label is about 24px high on phones, for its own change (accessibility).

DROPPED: always saying "their saved signature, if they have one" (the approved screen has the definite line).
