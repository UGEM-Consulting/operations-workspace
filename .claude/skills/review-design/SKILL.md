---
name: review-design
description: Run UGEM Workspace's expert review panel on a Design System section (its screens and rules sheet) before the user sees it. Runs the UX, accessibility and wording reviewers plus the architect (value, duplication) and, when the sheet needs them, privacy, security and database, in parallel; a judge checks, de-duplicates and ranks the findings on the Blocker / Should fix / Later bar and appends them to the review log. "/review-design fixes" checks only the revised screens.
---

# /review-design

The rules for severity, types and passes are in `docs/workflow/review-panel.md`; the design checklist is `docs/workflow/design-review.md`. Read both first.

Arguments (all optional): `fixes` for pass 2; the rules sheet path; the screens (a `docs/**/pages*.cjs` file, a folder of screenshots, or a Design System artifact link); a short name.

## Pass 1

1. **Gather the design.**
   - The rules sheet (`docs/workflow/sheets/section-NN-*.md`). A section without a sheet isn't ready for review: say so and stop.
   - The screens. Make each one viewable by a reviewer as an image: render them at 1920, 1366 and 390px (the Design System preview, or `preview_start` on the screens' preview server) and save screenshots in the scratchpad with names like `<screen>-390.png`. Phone screens are rendered in a real 390px frame, not shrunk. Without the browser pane, headless Edge works: `msedge --headless=new --hide-scrollbars --screenshot=<png> --window-size=<w>,<h> file:///<frame.html>`, where frame.html holds an `<iframe>` of the screen at the exact width (Edge's window is never narrower than 500px, so a 390px screen must sit in an iframe).
   - The area doc(s) the section changes, and the existing pages it resembles (for the "same thing works the same way" check).

2. **Pick the reviewers.** Always `review-ux`, `review-accessibility`, `review-wording` and `review-architect` (value and duplication). Add:
   - `review-privacy` when the sheet sends anything to Claude, Google, Telegram or email, or shows personal details, test results or SSNs;
   - `review-security` when it adds roles, routes, uploads or sign-in steps;
   - `review-database` when its Migration or During the deploy sections are not empty, or it adds an alert kind.
   Say which you picked and why in one line.

3. **Run them in parallel:** one Agent call each, all in one message, `subagent_type` set to the reviewer's name (or `general-purpose` with "Read `.claude/agents/<name>.md` and act as that reviewer." when the type isn't loaded). The same brief for each:
   ```
   Review this Design System section for UGEM Workspace as <name>. This is a design, not code: review the rules sheet and screens.
   Section: <name>. Rules sheet: <path>. Screens: <screenshot paths, and the source file>.
   Area docs: <paths>. Existing pages to compare with: <paths>.
   Answer in the shape in docs/workflow/review-panel.md. In "where", name the screen and the sheet heading. No nitpicks.
   ```

4. **Judge** with one `review-judge` agent, given the same details and every reviewer's answer in full.

5. **Fix, then show the user.** Following design-review.md:
   - fix every Blocker and Should fix in the screens and the sheet;
   - write the report to `docs/reviews/<section-slug>-design.md`, and put its judgement calls (two options, your recommendation) in the note for the user;
   - append the judge's LOG ROWS and PROPOSED CHECKS to `docs/workflow/review-log.md`;
   - then show the screens and sheet for approval.

## Pass 2: `/review-design fixes`
Only the reviewers who raised a Blocker or Should fix, each given the revised screens and its own findings: was each fixed, and did the fix make another screen inconsistent. Judge, update the log rows. A third pass only for a Blocker.
