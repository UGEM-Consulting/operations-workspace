# Review: Section 97 slice 1, the nightly copy

**Dec 28, 2026.** Pass 1 on 5cdfbe9f. Reviewers: engineer, architect, database, security, privacy, tests, UX, wording, then the judge. No accessibility reviewer: the change is one line and one sentence on existing pages.

**Verdict:** ready to merge after the Should fix items. No Blockers, because no job exists yet; but the slice couldn't have worked without the first two.

## Should fix (all fixed)
1. **New keys were refused.** age 1.4.0 (Dec 1, 2026) makes a new, longer kind of key; the job took only the old kind, and Debian's age is too old. The image now has age's own 1.4.0, pinned by its checksum, and the job takes only the new kind.
2. **The image couldn't be built.** The repository's own install script wasn't in it. The install now skips scripts.
3. **A table held by a deploy wasn't recognised**, so the log didn't say to run the job again. The pattern now has pg_dump's real words.
4. **The test list saved an opened copy** of staging. It now proves that a key opens a copy without saving anything.
5. **The key test printed the private key.** It now makes the public key instead, which also proves that the two belong together.
6. **Whose vault?** Each person's private key goes in their own private vault; the second person is an administrator or the GM; production gets new pairs.
7. **Auto-Deploy** is now a step: After CI Checks Pass on production.
8. **A late copy also said "Server restarted".** Not for this job any more.
9. **Tests passed if the unlocked file was sent.** They now read what is sent, and check that the unlocked file is gone.
10. **The exit code was untested.** The job is now started for real, twice.
11. **No next step for a failed first run**, now in setup.md.
12. **Removing the job left Late for good.** setup.md has "Taking it out again".
13. **Set-up steps out of order, repeated or unclear.** Rewritten, for PowerShell, because Git Bash may not let age ask for a passphrase.

## Later
Fixed too: more tests (inCopies, tables added later, all four codes, the month's copy tried again, every hint), words that promised more than the sign-in's limits, "about 3 AM" in summer, .gitignore, inherited Google access, and a small GitHub check that builds the image (backup-image.yml, about 2 minutes, only when something it is built from changes).

**Different from the approved screen:** Keeping records leaves out "and files for about 3" until slice 4, because files aren't copied before that. The Late words say "there may be no new copy".

Open: a copy that has never worked can stay out of Needs you while the API restarts more often than every 36 hours. System health shows Failing at once, and Render emails.

## Pass 2 (c0160055)
Every finding fixed, no Blockers. New and fixed: the image check doesn't run on main, where a failure would hold back the API; "Taking it out again" turns off the sign-in and the Google key first; what to do with an older age; where the downloaded copy goes in the test. The restore steps (slice 2) carry a note that age's question in Git Bash isn't tried yet.

## Dropped by the judge
- System health's advice for a failed copy doesn't mention a deploy: it sends people to the last run, which says so.
- The 2-hour stop records nothing: it ends with an error, so Render emails, and the line turns Late.
- A lost connection reads "Google Cloud refused the copy": the advice still fits.
- The month's copy refused after the nightly one was sent: the next night sends it again.

## Only the staging trial can show
- Render builds the image and its database user may make the job's sign-in; the API's Shell has psql.
- The upload works with a key that can only add files.
- age asks for a passphrase in PowerShell on the user's computer.
- Failure emails arrive.
