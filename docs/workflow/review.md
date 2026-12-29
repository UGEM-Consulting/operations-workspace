# Code review: one thorough pass, then one check of the fixes

Approved by the user 2026-12-14 (workflow review, item 2). This replaces reviewing in rounds until a review comes back clean: in the month before, 43% of the commits on dev were review or staging fixes, and section 56 alone had four rounds.

## When
Once, before the slice's first merge to dev, after the session has run typecheck, lint and the touched tests (GitHub checks each push to the branch; its run on the last commit after the fixes must be green before the merge).

## Pass 1: every angle at once
Run `/review-code` ([review-panel.md](review-panel.md)). It picks the expert reviewers the diff needs (engineer and architect always; database, security, privacy, tests, UX, accessibility and wording by what changed), runs them in parallel on the diff and the rules sheet, and a judge checks every finding against the code, removes duplicates and ranks them on one bar:
- **Blocker:** harms staff, data, security or the law. Fixed before merging.
- **Should fix:** a real bug or clear UX problem. Fixed in this slice.
- **Later:** goes to the Later list in [review-log.md](review-log.md). Not fixed now.

Nitpicks aren't reported. The reviewers' checklists cover what this file used to list: correctness against the rules sheet (versions, locks, idempotent retries, US Eastern days, newer and older answers), privacy and security, migration and deploy safety, and matching the design. When pages change, `/review-code` includes the visual check: screenshots of each changed page and state at 1920, 1366 and 390px from the live demo (`.claude/skills/review-code/screens.mjs` takes plain pages and measures sideways overflow; overflow at 390 is a Should fix). The same screenshots serve [design-review.md](design-review.md) (After the build).

The building session fixes every Blocker and Should fix (or writes why one is not a problem) in one commit titled "<section>: fixes from the review". The findings go to the review log.

## Pass 2: the fixes only
`/review-code fixes` looks only at the fix commit and the findings it answers, with the reviewers who raised them: was each one fixed, and did a fix break something nearby. It does not review the whole slice again.

## A third pass
Only when pass 2 finds a Blocker (a security or privacy gap, data loss, a wrong rollback, or a broken page). It covers only that finding. Anything smaller is fixed and goes to staging, where the test list catches what is left.

## After the review
Write the staging test list ([staging-test-list.md](staging-test-list.md)) and ask the user to merge to dev.
