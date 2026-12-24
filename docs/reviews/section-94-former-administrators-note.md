# Section 94: "Not in this history" for former administrators and IT specialists

Reviewed Dec 24, 2026 (82be834e..7d7457a3). Reviewers: engineer, architect, security, database, tests, wording. UX and accessibility weren't needed: the same words show for more people and no markup changed. No judge: only one reviewer had findings, and the Should fix was proved by taking the rule out and seeing the test fail.

**Verdict:** ready after the Should fix item. No Blockers.

## Should fix (fixed)
1. [test-gap] The test that a team lead's new team is not a new role had one such change and couldn't fail (tests). Two in a row now; without the rule it fails.

## Later
1. [test-gap] An account with no record of being added and one old role change wasn't tested (tests): fixed.
2. [scope-value] A team lead sign-in made by IT before Dec 23, 2026 is known to be a team lead from its reason, but counts as unknown, so the administrator's words may show (engineer): left, it only says too much.

## To know
Neither new accounts nor role changes kept the role before section 92 slice 2 (on dev Dec 23, 2026, not in production yet). So anyone whose role changed even once before that, and who isn't known otherwise, gets the administrator's words.
