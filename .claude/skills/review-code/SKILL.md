---
name: review-code
description: Run UGEM Workspace's expert review panel on a slice's code before its first merge to dev. Picks the relevant reviewers (engineer, architect, security, privacy, database, tests, UX, accessibility, wording), runs them in parallel on the diff and the rules sheet, then a judge checks, de-duplicates and ranks the findings on the Blocker / Should fix / Later bar and appends them to the review log. Use when the user or the workflow asks for a code review of a slice; "/review-code fixes" checks only a fix commit.
---

# /review-code

The rules for severity, types and passes are in `docs/workflow/review-panel.md`. Read it first; this skill only says how to run the panel.

Arguments (all optional): `fixes` for pass 2; a base ref (default: the merge base with `origin/dev`); a rules sheet path; a short name for the change.

## Pass 1

1. **Find the change.**
   - `git fetch origin dev`, then base = `git merge-base HEAD origin/dev`, range = `<base>..HEAD` (include uncommitted work only if the user asks; normally commit first).
   - `git diff --stat <range>` and `git diff --name-only <range>`.
   - The rules sheet: the one given, else the sheet named in the branch's commits or `docs/workflow/sheets/` file the diff touches; if none, say so and review against the area doc only.
   - The area doc(s) for the touched modules (AGENTS.md's Area docs list).
   - A name for the change (for example "Section 81 slice 2").

2. **Make sure the checks ran.** When pages change, include `npm run check:visual` (it starts the demo itself; a new problem is fixed before the review, never added to the baseline). The workflow runs the review after typecheck, lint and the touched tests. If they haven't run in this session, run `npm run typecheck` and `npm run lint` first; a failing check is fixed before the review, not reported by it.

3. **Pick the reviewers** from the changed paths. Always: `review-engineer`, `review-architect`. Add:
   | Changed | Reviewers |
   |---|---|
   | `apps/api/src/database/migrations/**`, `*.entity.ts`, raw SQL, outbox or alert kinds, API answer shapes the web reads | `review-database` |
   | controllers, `auth/**`, `apps/web/src/app/api/**`, `lib/bff-policy.ts`, uploads, storage, config/env | `review-security` |
   | Claude calls or masking (`claude`, `co-driver`, `mask`, `it-claude`), logs, events, audit, outboxes, Telegram or email text, anything with names, phones, SSNs, test results | `review-privacy` |
   | any `.ts` under `apps/*/src` | `review-tests` |
   | `apps/web/src/app/**/page.tsx`, `apps/web/src/features/**`, `components/**` | `review-ux`, `review-accessibility` |
   | page text, message or alert wording, label maps | `review-wording` |
   A docs-only or test-only change needs only `review-engineer` (and `review-tests` for tests). Say which reviewers you picked and why in one line.

4. **The visual check: screenshots are required when pages change.** If `review-ux` or `review-accessibility` are picked, the review isn't done without screenshots of every changed page and of each new dialog or panel state, at 1920, 1366 and 390px, from the live demo (the demo has the records; if it doesn't, that is a `demo-gap` finding). Save them in the scratchpad and pass their paths. Start the demo from the worktree (`preview_start` with a launch entry that runs `<worktree>/scripts/web-demo.cjs` on its own DEMO_PORT; a worktree without node_modules can use a junction to the main folder's when package-lock.json is the same). Then:
   - plain pages: `node .claude/skills/review-code/screens.mjs <out> http://localhost:<port> <ROLE> /path …` (in Git Bash put `MSYS_NO_PATHCONV=1` first, or the paths become Windows paths). It takes 1920, 1366 and 390, and prints each page's sideways overflow: anything above 0 at 390 goes to the reviewers as a measured fact.
   - dialogs, panels and other states that need clicks: take them in the browser pane, or copy screens.mjs and add the clicks.
   Pass the overflow numbers with the screenshots, and the approved Design System screens beside them. **A sideways overflow above 0 at 390 is a Should fix on its own**, whatever the reviewers say. These same screenshots go in the final report beside the approved screens (design-review.md, After the build). Only when a page truly can't render in the demo do the page reviewers review code alone, and the report says so.

5. **Run the reviewers in parallel:** one Agent call each, all in one message, `subagent_type` set to the reviewer's name. If a reviewer type isn't available in this session (agents load when a session starts), use `general-purpose` and begin the prompt with "Read `.claude/agents/<name>.md` and act as that reviewer." Give each the same brief and nothing else:
   ```
   Review this change for UGEM Workspace as <name>.
   Change: <name of the change>. Worktree: <absolute path>. Range: <base>..<head> (git diff <base>..<head>).
   Changed files: <list>.
   Rules sheet: <path or "none">. Area docs: <paths>.
   Screenshots: <paths or "none">.
   Answer in the shape in docs/workflow/review-panel.md. Only what this change adds or touches. No nitpicks.
   ```
   Don't pass your own opinions or suspected findings: the reviewers' read must not be anchored on yours.

6. **Judge.** When all reviewers have answered, run one `review-judge` agent with the same change details and every reviewer's answer pasted in full. Its answer is the review.

7. **Report and log.**
   - Write the report to `docs/reviews/<change-slug>.md`: the verdict, the ranked list, the dropped list with reasons, the reviewers run.
   - Append the judge's LOG ROWS to the table in `docs/workflow/review-log.md`, and its PROPOSED CHECKS to that file's Proposed checks list (merge with an existing line for the same type, adding the new reference).
   - Show the user the verdict and the ranked list (Blockers and Should fix in full, Later as one line each).
   - Then fix every Blocker and Should fix in one commit titled "<change>: fixes from the review" (or write why one isn't a problem), as `docs/workflow/review.md` says. Later items stay in the log.

## Pass 2: `/review-code fixes`

1. Range = the fix commit(s) only. Read the pass 1 report in `docs/reviews/`.
2. Run, in parallel, only the reviewers who raised a Blocker or Should fix, each given the fix range and only its own findings: "For each finding: fixed, not fixed, or fixed differently (and is that right)? Did the fix break anything within the changed lines' callers? Report only that."
3. Judge as in pass 1, then update the log rows' last column (fixed, not a problem, open).
4. A new Should fix found here is fixed without another review. A new Blocker gets a third pass on that finding alone.

## Cost
Each reviewer reads the diff and its files. For a small slice, five or six reviewers is normal; don't run all nine on a docs change.
