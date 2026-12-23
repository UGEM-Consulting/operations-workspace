# Section 93 slice 1, Sending email: code review (Dec 23, 2026)

**Range:** de6081e5..fad1746b. **Reviewers:** engineer, architect, database, privacy, tests, ux, accessibility, wording, then the judge. Security wasn't run: no route, role or sign-in rule changed.
**Verdict:** no Blockers, 3 Should fix, all changed in the fix commit.

## Should fix
1. The advice for a refused sign-in also shows for old messages, while Sending email says Working. It now says first how to tell. This differs from the approved words.
2. The hourly wait read the shared job_runs row, so the old server's refusal during a deploy stopped the new server's checks for 55 minutes. Each server now remembers only its own.
3. The test that nothing private is stored sent no code, read no log and could fail by chance on a timestamp. It now sends a code and checks the exact log lines.

## Later
4. A temporary (4xx) answer from the email server counts as a refusal.
5. No outbox test used EMAIL_REFUSED: added for applicant updates; staff alerts and Safety reminders are left.
6. "Never an administrator" was written again in SQL: now taken from emailCodesAllowed.
7. The advice for a refused message points to Try again when no message may offer it (slice 3).
8. The timer calling checkAgain, and codes counting as a run, have no test of their own.
9. Nodemailer's code and command pairs are written by hand in the test.
10. NEVER_RETRY keeps Telegram's codes in the email module (slice 3).

## Dropped
- The web repeating the hourly words: approved, and tested.
- Two senders on one line: as the sheet says. If only the staff sender is refused, the next accepted applicant email shows Working.
- Two writers at once: decided inside one upsert.
- No staff sender shown before Late: as the sheet says.

## Pass 2 (fad1746b..02a4f432)
The engineer checked the fixes: all three Should fix and Later 5 and 6 are fixed, and nothing broke. One new Later, fixed: the advice for an old refused sign-in named any Failing, so it could still point at a working password when email fails for another reason.
