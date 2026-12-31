# Section 102 slice 1 review: Can also run load recoveries (Dec 31, 2026)

Range 2a5200b6..2512807e. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording. No Blockers. Privacy had no findings.

| Ref | From | Type | Severity | Finding | Now |
|---|---|---|---|---|---|
| S102-1 | security, database, engineer | stale-version | Should fix | the window sent the tick on every save, so an older page gave back one that was taken away | fixed |
| S102-2 | security | role-scope | Should fix | someone who stopped leading before their leave kept the tick, and IT turning them on brought it back | fixed |
| S102-3 | accessibility | accessibility | Should fix | IT's Turn off window didn't read out the warning about load recoveries | fixed |
| S102-4 | wording | wording | Should fix | the line about open recoveries named only another recovery manager, not the GM or an administrator | fixed |
| S102-5 | ux | missing-state | Should fix | nothing was said when a recovery manager by role loses load recovery with open ones | fixed |
| S102-6 | ux | demo-gap | Should fix | IT's Turn off window with the warning couldn't be opened in the demo | fixed |
| S102-7 | architect | duplicated-rule | Should fix | Staff accounts counted open recoveries with its own copy of the rule | fixed |
| S102-8 | tests | test-gap | Should fix | leaving with the tick, on and already off, had no test | fixed |
| S102-9 | tests | test-gap | Should fix | approving their own team's load, and not clearing what their approval names, had no test | fixed |
| S102-10 | tests | test-gap | Should fix | stopping during a leave had no test | fixed |
| S102-11 | engineer, architect | db-integrity | Later | saving an account deleted a view-only department this release doesn't know | fixed |
| S102-12 | wording, ux | wording | Later | a new tick on an inactive account said they are asked to sign in again | fixed |
| S102-13 | tests | test-gap | Later | a refused role change with the tick, the menu's number, the reason's text and the rollback with an inactive account had no test | fixed |
| S102-14 | architect | docs | Later | dispatch.md didn't say that these sign-ins also take the tick away | fixed |
| S102-15 | wording | wording | Later | Settings › Sign-in says everyone but administrators chooses two-step for themselves (older than the slice) | open (Later) |
| S102-16 | ux | missing-state | Later | IT's window doesn't say how many open recoveries still name the person | open (Later) |
| S102-17 | ux | missing-state | Later | the line counts the open recoveries but does not say which ones | open (Later) |
| S102-18 | architect | scope-value | Later | whether the tick survives a leave is read from the history | open (Later) |

**Known, as the sheet says:** someone who stops leading keeps the tick until IT turns the account off. Someone who stops during a leave keeps it on the turned-off account; IT can't bring it back, and an administrator who turns the account on sees it ticked.
