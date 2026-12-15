# Design review: the expert gate before the user sees new screens

Approved by the user 2026-12-15. The session that drew a Design System section runs this review on its own screens before showing them, fixes what it finds, and gives the user the screens with a short note of the judgement calls left for them. It doesn't replace the user's approval; it means they only judge what needs a decision.

Run it as a fresh pass, for example as a subagent given the screens, the rules sheet and this checklist, and nothing else. Look at each screen at 1920, 1366 and 390px.

## 1. Flow and structure (first: a flaw here makes the visual check moot)
- **The journey:** walk each role's task from where they start (their home, an alert, a Telegram message) to done. Count the steps and pages. Is any step unnecessary, or hidden?
- **One next action:** does every page make its main next step obvious, with one main button and the rest in a menu?
- **The same thing works the same way:** compare with how other departments already do it (lists, filters, checklists, dialogs, history, empty states, record page headers). Reuse the existing pattern unless there's a reason not to, and say the reason.
- **Navigation:** is it where this role looks for it? Does it need a menu item, a home card, or a link from the record it belongs to?
- **States:** empty, loading, error, no permission, an older API, a stale version (someone else changed it), and a long list (pagination and search).
- **Recovering from mistakes:** can people undo it, go back, or fix it? Is anything final asked about first, and is it worded as final?
- **Wording:** plain, short, the same words used everywhere for the same thing (status names, role names, button names). Is a button named for what it does?
- **Phone:** can the role do this task on a phone, if they need to? Is the main action reachable without sideways scrolling?

## 2. Visuals
- **Spacing and type** follow the theme's scale, with no one-off values (the style check in CI enforces this on the built page).
- **Alignment:** columns, labels and buttons line up; card padding matches its title; nothing runs off the edge or wraps where it shouldn't (badges, tabs, table cells).
- **Hierarchy:** one page title, section headings on one scale, the main number or status visible first.
- **Accessibility:** contrast, keyboard focus, labels on inputs and icon buttons, and nothing that relies on colour alone.
- **Components:** existing components are used; any new one is named with the reason it's needed.

## Output
- Fix what the checklist finds in the screens.
- Write a short note for the user listing the judgement calls you didn't settle (two options, with your recommendation).
- Then show the screens and the rules sheet together for approval.

## After the build: screenshots (design gate, part 2)
Before asking to merge, the building session opens each changed page in the live demo (`preview_start {name: "demo"}`, the role in the banner) at 1920, 1366 and 390px. It compares each with its approved screen and puts the screenshots in its final report, side by side with the screen, saying what differs and why. A difference with no reason is a fix, not a note.
