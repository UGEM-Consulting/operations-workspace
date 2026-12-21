# Panel trial: visual check of section 81 slice 2 (after the build)

**What ran:** the page reviewers (UX, accessibility) on screenshots of the built pages in the live demo (fictional data, current dev b0ba414, role IT specialist):
- IT guides, both tabs;
- the Review dialog of a guide kept from Co-driver;
- the Co-driver answer on H-0012;
- the Save as a guide dialog.

Each was taken at 1920, 1366 and 390px with `.claude/skills/review-code/screens.mjs` (headless Edge). The script also measures each page's sideways overflow. The judge's pass was done in the main session: two reviewers who overlapped, and three claims to check.

**Verdict:** 2 Should fix, both still open on dev. The code-only pass had called the 390px tabs "plausible"; the screenshots show the tabs fit, and found the real phone problem instead.

## Should fix
1. **[accessibility] The long state badge pushes the Help requests tab 102px sideways at 390px (UX, accessibility; confirmed by measurement and in the code).**
   - Where: `components/ui/status-badge.tsx:17` (the Badge is `whitespace-nowrap`), used by `GuideState` in `features/it/guides.tsx:36`.
   - Problem: "From the Co-driver · not checked · a mark to replace" can't wrap.
   - What the person sees: on a phone, the page pans sideways. The Review dialog opened from that page is cut off on the right, with Save off-screen. The Co-driver button is pushed out of view.
   - Fix: a wrapping Badge variant here, or a shorter badge with "A mark to replace" on its own line. Then the page's sideways overflow must be 0 at 390.
2. **[wording] The same guide is "From the Co-driver" in the list but "Drafted by Claude, not checked yet." in its Review dialog (UX; confirmed).**
   - Where: `features/it/guides.tsx:113` does not use the HELP rule that `GuideState` uses at :36.
   - Fix: use the same rule in the dialog.

## Dropped
- **The Co-driver panel above an open dialog** (accessibility, unsure): the shared Dialog uses `showModal()`, which puts the dialog in the browser's top layer and makes the rest of the page inert.
- **The 1920 captures of the answer and the dialog showed the greeting:** the one-off script clicked before the panel had loaded, so this was a capture problem, not a finding. The 1366 and 390 captures show both states. `screens.mjs` takes plain pages only; dialogs are taken by hand or by adding the clicks.

## Later
- On a phone, the pinned "Reading H-0012" block takes about 240px of the screen before the answer starts. This is section 76's layout: fold the description and the screenshots on phones.
- At 1366, the docked panel covers the right edge of the ticket. This also belongs to section 76.

## What the trial shows
- Code-only page reviews guess about layout. The phone bug that matters here was only visible in a screenshot, and only measurable with the overflow number.
- `/review-code` should always attach screenshots when pages change, and the overflow number is the cheapest part of proposed check 4.
