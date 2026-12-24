# Review: Accounts register leftovers (section 87)

Range b5cd2223..12b8641a, Dec 23, 2026. Reviewers: engineer, architect, tests. No page changed, so no page reviewers and no screenshots. There was one finding, raised by two reviewers and checked in the code by the session, so no separate judge ran.

## Verdict
Fix, then merge. No Blockers.

## Should fix
1. **The removal checklist's RingCentral line kept the old order** (engineer-1, architect-1; ringcentral-read.ts). A number recorded as a company line after someone left, and later put on their open removal, was "still open" on the Accounts register and on Compared with RingCentral, while the removal's own line said company line and never warned. Fixed: a company line counts there only once the removal is finished.

## Later
2. **No test on Compared with RingCentral for that case** (tests-1). Fixed in the same commit.

## Dropped
Nothing.

## Pass 2
Engineer, on ed59b9ba: both fixed, nothing new, no caller broken.
