# Review: section 95 slice 4 (setups, removals and leave open in the window)

Dec 28, 2026. Range adedd1bb..57d2fcc0 on `claude/it-task-window-4`. Reviewers: engineer, architect, tests, UX, accessibility, then the judge.

**Verdict: ready to merge after the 5 Should fix items. No Blockers.** All five are fixed in the commit after this range and tried in the demo at 1366 and 390.

## Should fix
1. **What Check now found was out of sight** once the checklist was scrolled (UX): it has its own row under the window's header, for all four kinds.
2. **Focus lost after a Google button or a follow-up worked**, and success not said (accessibility): the focus goes to the step's Update, or the next follow-up, and a message says what was done.
3. **Google dialogs didn't name the person** (UX, widened by the judge): every one starts with the name, Delete now on a follow-up included.
4. **"Check Google and RingCentral now" squeezed the title** (UX): the window says Check now, as approved.
5. **Google buttons 32px on phones, the group's looking switched off** (accessibility): full width and 44px, in the ordinary text colour. Record ended and View ID photo are 44px too.

## Later
- Fixed too: a follow-up opened by the finishing save shows at once (engineer); the demo's leave save has a test; the staging check says which kind it found no task of (tests).
- Open: let Dialog keep the window open while busy, at the start of slice 5 (architect); one `actionBelow` for the whole checklist (architect); the demo never finishes a checklist (tests).

## Dropped
- `(.)[id]` in a production build: a small production build with the same folders gave the clean id. On the staging test list.
- "Filled in from RingCentral" left the description: the same words are in the notice inside the dialog.
- A check that opens a dialog from a window: proposed since slice 3.

## Pass 2 (e7245881)
Every finding confirmed fixed, nothing broken nearby. Three Later items, all fixed: a refused follow-up keeps the focus on its own button, the temporary password names the person (not after a new password for a handed-over email), and the follow-ups' buttons are 44px on phones.
