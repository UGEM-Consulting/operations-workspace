# The expert review panel

Proposed 2026-12-18 (waiting for the user's approval). Reviews kept finding the same kinds of problem, review rounds multiplied, and the rules in prose weren't stopping either. The panel answers that in three ways:
- **Experts, each with one angle:** a reviewer reads a change as one senior specialist would, with a checklist drawn from this project's own rules and past findings.
- **One bar:** every finding has a severity and a type. Nitpicks aren't reported, and only a Blocker can start a third pass.
- **A log that turns repeats into checks:** each review adds its findings to [review-log.md](review-log.md). A type found twice is proposed as a CI check or test, not as another rule.

Run it with `/review-design` (a Design System section: screens and rules sheet) or `/review-code` (a slice's diff). The skills are in `.claude/skills/`, and the reviewers in `.claude/agents/`.

## The reviewers

| Reviewer (agent) | Angle | Design | Code |
|---|---|---|---|
| `review-ux` | Flow, structure, one main button and a menu, the same pattern as other departments, every state | always | when pages change |
| `review-accessibility` | Keyboard, focus, labels, contrast, colour alone, phones at 390px | always | when pages change |

**The visual check:** when pages change, `review-ux` and `review-accessibility` get screenshots of every changed page and state at 1920, 1366 and 390px from the live demo, with each page's measured sideways overflow. Without them, the page reviewers are guessing (see the visual trial below). Overflow above 0 at 390 is a Should fix on its own.

| `review-wording` | Plain words, the same word for the same thing, buttons named for what they do, messages and alerts | always | when pages, messages or alerts change |
| `review-engineer` | Correctness against the rules sheet, edge cases, concurrency, interactions between features | – | always |
| `review-architect` | Module boundaries, one rule in one place, the API/web split, and whether it is the smallest thing worth keeping | always (value and duplication) | always |
| `review-security` | The guard and roles, CSRF and the BFF, secrets, uploads, sessions | when roles or routes change | when the API, BFF or uploads change |
| `review-privacy` | Personal data, what Claude and other outside services receive, logs, events, test results, SSNs | when personal data, Claude or an outside service is involved | when it touches personal data, Claude, logs, events or outside services |
| `review-database` | Migrations, locks, versions, rollback refusals, the deploy overlap, older API and web | when the sheet has a migration or a new alert kind | when migrations, entities, queries, outboxes or API answers change |
| `review-tests` | Do the tests check behaviour and failure boundaries, with fictional data | – | when code changes |
| `review-judge` | The final pass: removes duplicates, checks every finding against the code or screens, sets the severity and ranks them | always | always |

**Merged on purpose:** maintainability and value is part of `review-architect` (both ask "should this exist in this shape, and what will it cost to keep?"). Content and wording stays its own reviewer, because wording findings are frequent here and the other reviewers skip them. Security and privacy stay apart: in this workspace most privacy findings are about what is sent to Claude, which a security reviewer doesn't look for.

## Severity: one bar for everyone

- **Blocker:** harms staff, data, security or the law. A real person's data reaching Claude, a log or a page it shouldn't; a role that can do what it mustn't; data lost or a rollback that loses it; a page that breaks; a migration that breaks the running older API. **Fixed before merging.**
- **Should fix:** a real bug or a clear UX problem. A stale version that overwrites, a refusal that spends a limit, a state with no way out, a page unlike its approved screen with no reason, a test that can't fail. **Fixed in this slice.**
- **Later:** real, but neither of the above (a pattern to tidy, a check worth adding, a design idea). **Goes to the Later list in the review log; not fixed now.**
- **Not reported:** nitpicks, taste, style a CI check already covers, and anything a reviewer can't point to in the change.

A reviewer who isn't sure a finding is real reports it as a question in its own list ("Unsure"), never as a Blocker. The judge settles it or drops it.

## Finding types (for the log)

Each finding names one type. New types may be added to this list when none fits.

| Type | What it means | Examples from past reviews |
|---|---|---|
| `privacy-masking` | Personal text sent to Claude, a log or an event without the masking the rules promise | declined Cyrillic names, extensions after "ext", @usernames, VINs and plates |
| `privacy-scope` | More is sent, kept or shown than the authorization or the sheet allows | a held claim's file sent to Claude; patterns per driver |
| `ai-output-trust` | Something Claude wrote is used as fact without the workspace checking it | Claude computing dates, picking a number to put back, a draft claiming IT did things |
| `role-scope` | A role, the emergency administrator or View only can do or see something it shouldn't, or a switch isn't respected | emergency administrator marking a guide checked; MC actions under the main switch |
| `stale-version` | Two saves at once, a version not kept or not checked, a 409 the page doesn't reload on | second first save overwrites; cards keep an old version |
| `refusal-order` | A refusal comes after something is spent (a code, a limit, a call) or answers 500 instead of 409/403 | taken domain spends the code; picture refused after the rate limit |
| `limit-accounting` | A use, cost or limit counted wrongly (failed, stopped, refused) | failed draft not given back; stopped answer counted as failed |
| `late-response` | An async answer lands on the wrong page, ticket or state | a late panel answer for a page IT left |
| `missing-state` | Empty, error, no permission, older API, stale, long list or phone state not handled or drawn | report with nothing to read; how an older API is noticed |
| `design-mismatch` | The built page differs from its approved screen without a reason, or breaks one main button and a menu | Add not in the page header; failed transfer with two main buttons |
| `wording` | Unclear words, a different word for the same thing, a name clash, a button not named for what it does | Device vs "Computer or phone"; two pages called "Is Claude helping?" |
| `accessibility` | Focus, labels, keyboard, contrast, colour alone, phone layout at 390px | Discard didn't return focus; phones flash the computer's button |
| `migration-rollback` | A migration not additive, a rollback that loses data, an entity not registered, a migration renumbering | rollback must refuse once an MC's checks were used |
| `deploy-overlap` | What the older API or web does while both run: new alert kinds, fields, routes, deploy order | a login page loaded before the switch; deploy order not stated |
| `db-integrity` | Locks, unique constraints, races the database should stop | one service account per connection as a unique index; FOR NO KEY UPDATE |
| `duplicated-rule` | A business rule in two places (API and web, or two modules) | Key dates computed by Claude and by the page |
| `scope-value` | Bigger than it needs to be, or not worth what it costs to keep | slices too large; a button where a stored read would do |
| `test-gap` | A test that can't fail, tests the implementation, uses real-looking data, or misses a failure boundary | broken regexes in tests; surnames that are English words |
| `demo-gap` | The live demo lacks the records a changed page reads | transfers running, done and failed missing from the demo |
| `security-boundary` | Guard, CSRF, BFF allowlist, Origin, secrets, sessions, uploads | – |

## What each reviewer returns

Each reviewer answers in this shape and nothing else, so the judge can merge them:

```
REVIEWER: review-<name>
FINDINGS
- id: <name>-1
  severity: Blocker | Should fix | Later
  type: <a type from the table>
  where: <file:line, or the screen and sheet heading>
  problem: <one or two sentences>
  scenario: <the concrete inputs or steps that go wrong, and what the person sees>
  fix: <the smallest change that fixes it>
UNSURE
- <a question the judge should settle, with where to look>
CHECKED AND FINE
- <one line per thing on the checklist that was checked and is right>
```

No findings is a valid answer. A reviewer never edits files.

## The passes

1. **Pass 1, every relevant angle at once.** The skill picks the reviewers for the change, runs them in parallel, and the judge merges, checks and ranks. The building session fixes every Blocker and Should fix in one commit ("<section>: fixes from the review"), or writes why one isn't a problem.
2. **Pass 2, the fixes only.** `/review-code fixes` (or `/review-design fixes`) gives the fix commit and the findings it answers to the reviewers who raised them: was each fixed, and did a fix break something nearby. It doesn't review the slice again. A new Should fix found here is fixed without another pass.
3. **A third pass only for a Blocker** found in pass 2, covering only that finding.

Then the staging test list, and the user's word to merge.

## Cost and what to expect

First runs (Dec 18, [docs/reviews/panel-trial-s81-slice-2.md](../reviews/panel-trial-s81-slice-2.md) and [panel-trial-s82-design.md](../reviews/panel-trial-s82-design.md)):
- **Code:** section 81 slice 2 (15 files) took 9 reviewers and the judge, about 1.1 million subagent tokens and 4–5 minutes. The panel found 5 of the 6 things the slice's own review had fixed. It also found 7 Should fix items that are still open on dev, one of them a privacy gap.
- **Design:** section 82, after three earlier reviews, took 7 reviewers and the judge, about 0.9 million tokens and 5 minutes. It found 17 Should fix items. The 4 most important were each raised by 2 to 4 reviewers on their own, which is how the judge tells a real finding from noise.
- **Visual (after the build):** the UX and accessibility reviewers on 15 screenshots of section 81 slice 2 (`screens.mjs`) found a 102px sideways overflow at 390px that the code-only pass had missed, and showed that the tab problem it had guessed at wasn't there ([panel-trial-s81-visual.md](../reviews/panel-trial-s81-visual.md)). When pages change, page reviewers without screenshots are guessing.
- A one-file fix or a docs change needs 2 or 3 reviewers, not 9: the skills pick by path.

## After the merge: staging

The demo has fictional records only. Staging has real data shapes (long names, big lists) and the real API, so the visual check runs there too:
1. **The session that merged** waits until its commit is live on staging, then runs `npm run check:visual:staging`. A new problem on a page its change touched is fixed in the same slice; any other goes to the review log with a proposed fix session.
2. **Every weekday morning** a scheduled task (staging-visual-check, in the app's Scheduled list) runs the same check on the newest dev and proposes one fix session per new problem, once each. Nothing starts until the user starts it.

The staging run signs in as each role's test account (.env.staging-accounts, never committed) and only opens pages. A role whose account needs an emailed code can't sign in from a script and is named in the output. Its baseline is docs/workflow/visual-baseline-staging.json.

## The learning loop

- Every review appends its findings to [review-log.md](review-log.md): date, change, reviewer, type, severity, one line, and what happened to it.
- When a type reaches two findings that a machine could have caught, the review's report proposes a CI check or test for it under "Proposed checks" in the log. The user decides whether it is built; until then the reviewers keep looking for it.
- Later items are listed in the log's Later list and leave it when built or dropped.
- When a check is built, its type's checklist item in the reviewer becomes "CI covers this; check only what CI can't".
