# Section 94 slice 2: People

Reviewed Dec 24, 2026 (6b76a2f1..a5040b5e). Reviewers: engineer, architect, security, database, tests, UX, accessibility, wording; then the judge. Privacy wasn't needed: the API sends only yes or no for a Google link, and the page no longer reads the staff list.

**Verdict:** ready after the Should fix items. No Blockers. Engineer, security, database and wording found nothing.

## Should fix (all fixed)
1. [test-gap] The Google sign-in suite expected an administrator to be unlinked whom an earlier test links (tests; a run showed it too).
2. [accessibility] The Role list had 14px text on phones, so an iPhone zooms in (accessibility).
3. [test-gap] "A lock that ended keeps their place" had one person and couldn't fail (tests).

## Later
1. [accessibility] The People heading took the focus with no room for the top bar: fixed.
2. [deploy-overlap] No test for an older API without the Google link: fixed.
3. [accessibility] After an action took its own row off Needs attention, the focus went to another person's alert: fixed, now the card's heading.
4. [demo-gap] The demo test didn't check one person for each reason, nor both Google states: fixed.
5. [duplicated-rule] The order of locks was written twice: fixed.
6. [scope-value] admin.md was out of date: fixed. GET users' `google` goes with GET security's 100 events once this web is in production: later (in the sheet).
7. [missing-state] Role, Show and Sort show the old value until the server answers, on every list with the shared filter bar: later.
8. [accessibility] Staff accounts' Role list has the same 14px text on phones: later.

## Dropped
- People opens as usual after Security history, without the earlier filters: a plain link to the page; the browser's Back keeps them.
- An inactive person with wrong passwords in the test: the API never sends one (added anyway).
