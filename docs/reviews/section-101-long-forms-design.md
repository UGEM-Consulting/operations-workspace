# Section 101 design review: one layout for long forms (Dec 30, 2026)

Reviewers: review-ux, review-accessibility, review-wording, review-architect. No privacy, security or database reviewer: nothing new is sent, stored or allowed. No judge: the four answers agreed, and the session merged the repeats. The fixes were checked by the session on new screenshots, not by a second panel pass.

**Verdict:** no Blockers, 9 Should fix, 7 Later. All fixed in the sheet and the screens before the user saw them.

| # | Severity | Type | Finding | What was done |
|---|---|---|---|---|
| 1 | Should fix | missing-state | Warnings stood above the fields that trigger them, and only the name match was placed | Each stands after the last field it depends on; the sheet covers name, phone and truck |
| 2 | Should fix | accessibility | Moved warnings might not be read out | Their place is always there; written in the sheet |
| 3 | Should fix | missing-state | A refused save wasn't drawn | LongFormRefusedScreen |
| 4 | Should fix | wording | The guide said a recovery marked not needed can be put back; it is final | The built words |
| 5 | Should fix | wording | Two messages differed from the built ones | The built words |
| 6 | Should fix | wording | "Trip and price" for what the workspace calls Price and miles | Price and miles |
| 7 | Should fix | design-mismatch | Load number drawn as required in Edit details; the first stop's labels not named | Optional; labels named in the sheet |
| 8 | Should fix | scope-value | The automatic check can't count fields well and would start with about 14 exceptions | Taken out; decision 2 for the user |
| 9 | Should fix | scope-value | Add unit shows 12 fields, so 720px is right for it | Taken off the list; slice 2 is two forms |
| 10–16 | Later | several | The added line under Edit details, the group reusing Card, the focus order kept by hand, tables of rows, an invented example window, the count of windows, 9–10 field windows at 560px | Done or named in the sheet |

## For the user
1. Add one person and Add one existing driver get the same layout. Recommended: yes.
2. No automatic check of the width. Recommended: no check.
