# Workflow review: from planning to production

Written 2026-12-14 at the user's request. This is a proposal only: nothing has changed yet. Each item says what it costs and what the user has to decide.

## How a feature gets to production today

1. **Plan.** The user and the main session agree on what to build, often from a staging review or a staff request.
2. **Design.** A session draws screens in the Design System (a "section"). `preview-index.cjs` rebuilds the index, and the user reviews in `harness/index.html`. Approval usually takes 2–3 rounds ("approved … after three reviews", sections 72 and 73).
3. **Build.** A session builds the feature in a worktree, adds migrations and rollback tests, updates the live demo, and writes a long entry in `AGENTS.md`.
4. **Code review.** The review is repeated until it comes back clean: section 56 had four code reviews, Google actions two, Sign in with Google three, section 73 four.
5. **Merge to dev.** This needs the user's word. Staging deploys on push.
6. **Staging test.** The user tests it, which leads to another round of fixes ("fixes from the staging test …").
7. **Merge to main.** This needs a separate word. Production deploys on push, at a quiet time, because an older API overlapping the new one can send blank Telegram alerts.

### What it costs (measured from git and the repo)

| Measure | Value |
|---|---|
| Commits on dev in the last 30 days, excluding merges | 215 |
| …of which are review or staging-test fixes | **93 (43%)** |
| Merges into dev in the last 30 days | 101 |
| Commits per larger section (50, 56, 67, 69, 72) | 9–11 each, roughly half of them fix rounds |
| `AGENTS.md` | **422 KB, 676 lines, about 105,000 tokens**, loaded into every session; most of it is per-feature history rather than rules |
| Worktrees open | 12 (two outside the repo in `C:/wt`), one detached |
| CI (`.github`) | none; checks run by hand in each session |
| API integration suites | 40, all on one shared `TEST_DATABASE_URL`; 14 suites walk migrations back with hand-kept `undoLastMigration` chains, and 8 files name the latest migration |

**The main finding:** nearly half of the work happens after a feature is "built". The fixes come from reviews that run one after another, each finding the next layer, and then from the staging test. Most of the findings are rule and edge-case questions: who may see something, what happens when X is already closed, what an older API does during a deploy. These could be settled earlier, at lower cost.

## Proposals, ranked by value for effort

### 1. A one-page rules sheet before the screens, approved together with them
- **Problem:** review fixes are mostly rules that nobody wrote down: who may act, refusals, edge states, deploy overlap and what is left out. Today the screens carry the decisions, and the rules get worked out during the code reviews (section 73's review commits are titled "reopening rule", "quiet closes", "remembering" and "channel posts").
- **Change:** every Design System section starts with a short **rules sheet** in fixed headings:
  - who can see and do what;
  - the states and what moves between them;
  - what is refused and why;
  - what is kept, and what is never kept or sent;
  - alerts and messages;
  - migration and rollback;
  - what an older API or web does during the deploy;
  - what is not included.

  The user approves the sheet and the screens in the same review. The build session codes against the sheet, and the code review checks the code against it.
- **Effort:** small. It is a template and one line in the rules.
- **Risk:** low. Designs take a little longer to write.
- **Your decision:** do you want a rules sheet with every design, and should it be a required part of approval?

### 2. One thorough review, then one check of the fixes, instead of rounds until clean
- **Problem:** reviews run one after another, and each round finds things the last one missed (section 56 had four rounds). Every round costs a full session pass and another merge.
- **Change:** before the first merge to dev, run **one review with several angles in parallel**:
  - correctness against the rules sheet;
  - privacy and security (roles, the BFF, what reaches logs and messages);
  - migration and deploy safety (rollback, overlap with an older API);
  - a match with the design, phone width included.

  The building session fixes everything it finds. A second, narrow pass then checks only those fixes. A third round happens only if the second pass finds something serious.
- **Effort:** small. It is a review checklist plus a habit; `/code-review` at a high level already does the parallel part.
- **Risk:** medium-low. A single pass could miss something a fourth round would catch, but staging still follows.
- **Your decision:** should reviews be capped at one full review plus one check of the fixes?

### 3. Smaller slices that reach production within days
- **Problem:**
  - Sections are large. Section 56 alone added statuses, dates, reminders, Safety links, a loss run and litigation holds.
  - Long branches drift, and migration timestamps and rollback chains then conflict at merge.
  - A big feature also makes a big staging test, so findings come back all at once.
- **Change:** the design can still be one section, but the build goes in slices of about 1–3 days each (section 56 could have been dates and reminders, then statuses, then Safety, then the loss run). Each slice gets its own review, goes to dev and staging, and moves to main. A slice that isn't ready to show to staff waits behind a setting or simply has no menu item yet.
- **Effort:** none in tooling. It changes how sessions are briefed.
- **Risk:** low. There are more, smaller merges to approve, which item 5 makes easier.
- **Your decision:** should the build of a section be cut into slices that each go to production?

### 4. Split AGENTS.md into short rules plus per-area docs
- **Problem:** every session starts by loading about 105,000 tokens. That is slower and costlier, and the real rules get lost among the history.
  - Most of the file is "what section N built", which is already in git and the Design System.
  - Sessions also append to this one file, so parallel branches conflict on it.
- **Change:**
  - Keep **`AGENTS.md` at about 10–15 KB**: architecture, security, migration and deploy rules, testing, workflow, and an index of areas.
  - Move each area's text (claims, Telegram, IT, Safety, dispatch…) to `docs/areas/<area>.md`, read when a session works there; the index says which doc covers what.
  - Record what changed and when in the area doc's history, not in the rules.
  - Nothing is deleted: the text moves.
- **Effort:** medium. One careful session splits the file and checks that no rule is lost.
- **Risk:** medium. A session might skip a doc it needed. This is reduced by the index and by the reviews checking against the rules sheet.
- **Your decision:** approve the split, and pick which rules stay always loaded.

### 5. Release train: CI as the gate, and one approval for a listed release
- **Problem:**
  - Every merge to dev and main is a manual word from you, and the checks depend on each session remembering to run them (there is no CI).
  - Deploys need a quiet time because of the overlap rules ("Deploy the API first", blank alerts from an older API).
- **Change:**
  - **CI on GitHub** (typecheck, lint, unit tests, build, and the integration suites against a throwaway PostgreSQL) on every push and pull request. This also removes the shared local test database from the gate.
  - **Branches reach dev through a pull request** that CI must pass. You still say the word, but you approve a green PR instead of trusting a session.
  - **A release to main on a schedule** (for example Tuesday and Friday evenings). A script lists the commits, migrations and "deploy the API first" notes since the last release. You approve the list once.
- **Effort:** medium. That is about a day for CI and the script; the PR habit is free.
- **Risk:** low. GitHub Actions minutes are needed (free for private repos up to a monthly limit).
- **Your decision:** may CI run on GitHub, may merges go through PRs, and do you want a fixed release schedule?

### 6. Make overlapping deploys safe, so releases don't need a quiet time
- **Problem:** many sections carry the same residual risk: an older API sweeping a new alert kind sends a blank message. That is why releases wait for a quiet time.
- **Change:** each outbox sender skips a kind it doesn't know (leaves the row PENDING for a newer instance instead of sending), added once to every sender. After that one release, new kinds are safe by default.
- **Effort:** small–medium.
- **Risk:** low.
- **Your decision:** may a session build this? Building it needs your approval because it touches the senders.

### 7. A staging test script written by the build session
- **Problem:** the staging test is where the final round of fixes is found, and each time you work out how to test the feature yourself.
- **Change:** with each slice, the session writes a short "How to test on staging" list in the PR. It names which test account to use (from `.env.staging-accounts`, never printed), the steps, what you should see, and the edge cases from the rules sheet. You tick it off and send back one list of findings.
- **Effort:** small.
- **Risk:** none.
- **Your decision:** do you want a test list with every slice?

### 8. Sessions never share a folder; each one ends committed and pushed
- **Problem:** sessions switched the main folder's branch under each other and left uncommitted edits on the wrong branch. Two worktrees also live outside the repo (`C:/wt`), and one is detached.
- **Change:**
  - Every build session gets its own worktree.
  - The main folder stays on `dev` and is only read.
  - A session ends with its work committed and its branch pushed.
  - A weekly clean-up removes merged worktrees and branches (as the memory note on deleting merged branches already says).

  This conflicts with your earlier preference to build in the main folder so VS Code shows it. A worktree can be opened in VS Code instead.
- **Effort:** small.
- **Risk:** low.
- **Your decision:** should every session use a worktree, replacing the "work in the main folder" preference?

### 9. Tests that don't fight over one database, and migration chains that maintain themselves
- **Problem:**
  - All 40 integration suites use one local `*_test` database, so overlapping runs from different sessions break each other.
  - The rollback tests keep hand-written chains naming the latest migration (8 files), and these conflict at every merge.
  - Some tests use Jest's 5-second default and fail when the machine is busy.
- **Change:**
  - Use a test database per worktree (`operations_<worktree>_test`, created by `setup:local`).
  - Use one helper, `undoTo(name)`, that walks back whatever is newer, so a new migration never edits old tests.
  - Set a 30-second default timeout for integration suites.
  - With CI in place (item 5), the full suite runs there, and sessions run only the suites they touched.
- **Effort:** medium.
- **Risk:** low.
- **Your decision:** none beyond approving the work.

### 10. The live demo stays as it is
Its records are already checked against the page schemas (`demo-records.test.ts`), so a missing field fails the tests. With CI (item 5) that check runs on every push, so nothing more is needed.

## Status
- Items 1, 2 and 7 approved and started 2026-12-14: docs/workflow/rules-sheet.md, review.md, staging-test-list.md.
- Items 3, 4, 5, 8 and 9 built the same day after the user said "work on them": the Workflow section in AGENTS.md (slices, worktree per session, migrations, CI, releases), AGENTS.md split into docs/areas/ (422 KB to about 22 KB, every line kept), .github/workflows/ci.yml, npm run release:list, npm run test:api (a free local *_test database per run) and undoTo/newestMigration in apps/api/test/migrations.ts (24 hand-kept chains in 12 test files replaced).
- Item 6 has a rules sheet only (docs/workflow/sheets/deploy-overlap.md), waiting for approval before building.
- The full API suite took 24.6 minutes locally (63 suites, 995 tests); CI runs it on every push.

## Suggested order
1. Items 1, 2 and 7 (habits: rules sheet, review cap, test list) start with the next section.
2. Item 3 (slices) starts with the next build.
3. Item 5 (CI and the release train) plus item 9 (test databases) as one engineering task.
4. Item 4 (AGENTS.md split) as one careful session.
5. Item 6 (deploy overlap) as a small built feature, through the usual design approval.
6. Item 8 once you agree to drop the main-folder preference.
