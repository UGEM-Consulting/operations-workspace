# Code review: one thorough pass, then one check of the fixes

Approved by the user 2026-12-14 (workflow review, item 2). This replaces reviewing in rounds until a review comes back clean: in the month before, 43% of the commits on dev were review or staging fixes, and section 56 alone had four rounds.

## When
Once, before the slice's first merge to dev, after the session has run typecheck, lint, tests and build.

## Pass 1: every angle at once
Run the review with these four angles in parallel, for example as `/code-review high` or as four subagents, each given the diff and the section's rules sheet and nothing else:

1. **Correctness against the rules sheet.** Every role, state, refusal and edge case in the sheet is handled, and nothing is built that the sheet leaves out. Check versions and locks, the lock order, idempotent retries, US Eastern days, and the newer and older answers the web must read.
2. **Privacy and security.** Role metadata on every route; scope loaded from PostgreSQL; the BFF allowlist, CSRF and Origin rules; nothing personal in logs, events, audit rows, URLs or outside services; secrets never printed; uploads limited to what is authorized.
3. **Migration and deploy safety.** The migration is additive, its rollback refuses what it would lose, and entities are registered. Check what an older API or web does during the overlap (new alert kinds, new fields, new routes) and that the deploy order is stated.
4. **Matches the design.** The pages match the approved screens at 1920, 1366 and 390px, with one main button and a menu, and the live demo shows the new fields. This angle needs the screenshots described in [design-review.md](design-review.md) (After the build); without them it isn't done.

Report findings as one list, most severe first. The building session fixes all of them (or writes why one is not a problem) in one commit titled "<section>: fixes from the review".

## Pass 2: the fixes only
A fresh review looks only at the fix commit and the findings it answers: was each one fixed, and did a fix break something nearby. It does not review the whole slice again.

## A third pass
Only when pass 2 finds something serious (a security or privacy gap, data loss, a wrong rollback, or a broken page). It covers only that finding. Anything smaller is fixed and goes to staging, where the test list catches what is left.

## After the review
Write the staging test list ([staging-test-list.md](staging-test-list.md)) and ask the user to merge to dev.
