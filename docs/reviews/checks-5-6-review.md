# Review: checks 5 and 6 (migration check, label maps, 409 reasons)

Branch `claude/check-migrations-labels-adacb2`, range c19c11a..7df2c3d, 2026-12-18. Reviewers: engineer, architect, tests, database, wording, then the judge. No pages changed, so no UX or accessibility reviewers and no screenshots. There was no rules sheet: the work is items 5 and 6 of docs/workflow/review-log.md.

**Verdict: ready to merge after the Should fix items.** There were no Blockers. All three Should fix items are fixed in the commit "Checks 5 and 6: fixes from the review".

## Should fix
1. **The migration check's `down` rule could be fooled** (engineer-1, tests-1). The UPDATE pattern missed `UPDATE teams t SET` (the repo's usual form), `AS` aliases, schema-qualified names and `${table}`. `throw ` in a comment counted as the refusal. **Fixed:** comments are blanked before matching, a refusal is `RAISE EXCEPTION` or `throw new`, and UPDATE allows ONLY, a schema, a template and an alias.
2. **Nothing showed the migration check could fail** (tests-2). Rule 5 also passed on a class name in a comment. **Fixed:** scripts/check-migrations.test.mjs has 11 fixture cases in a throwaway git folder with an origin/dev: at least one per rule, the baseline guard and a passing migration. It runs in CI's quick job before the check. Rule 5 now needs the class name in a string, outside comments.
3. **The review log still said the label-map check wasn't built** (wording-1). **Fixed:** the clause is gone.

## Later (also done here, except where noted)
4. The shared-timestamp exemption now requires the judged file itself to be listed. The baseline guard also covers `sharedTimestamps`.
5. `up` now flags SET NOT NULL and a NOT NULL column with no DEFAULT. New CHECK/UNIQUE constraints, DROP DEFAULT and dropped unique indexes are named in review-database.md as the reviewer's job.
6. KNOWN, REVIEWED and REASON_CODES can grow without failing. The docs now say a reviewer checks additions; comparing them with dev is left for later.
7. AGENTS.md and ci.yml now describe the check fully.
8. The six KNOWN comments filed as Later now say "Later:".
9. The 409 rule works per file. The test's header now says so (later).
10. AGENTS.md's Conventions line says to run the web tests after an API change to 409 reasons or label maps.
11. The script finds its root with `fileURLToPath`, and MIGRATION_CHECK_ROOT can point it at another folder.

## Fix check (pass 2)
The engineer, tests and wording reviewers checked the fix commit and confirmed their findings fixed. The tests reviewer mutated each rule in a scratch copy: one fixture couldn't fail on its comment case (a Should fix, fixed: its comment now reads `throw new Error(...)` and `RAISE EXCEPTION`, and removing comment blanking fails it), and several rules had no fixture (ALTER TYPE in up, query-runner calls, each lossy verb in down, a new file on a shared timestamp: added). Other new Later items: a DEFAULT written before NOT NULL was refused, and `//` in a URL string was read as a comment (both fixed); `/*` inside a SQL string can blank across `up` and `down` (fails loudly, left as Later); small doc mismatches (fixed).

## Dropped
- A `new ConflictException(body)` with the reason in a variable: there are none today, and the header names it as not covered.
- Rule 5 doesn't check the test asserts the refusal: given to the database reviewer on purpose.

## Proposed check
- Each `scripts/check-*.mjs` ships fixtures (added to the review log as Proposed 7).
