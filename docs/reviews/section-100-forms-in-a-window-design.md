# Section 100 design review: creating something opens in a window (Dec 30, 2026)

Reviewers: review-ux, review-accessibility, review-wording, review-architect; judged by review-judge. No privacy, security or database reviewer: nothing new is sent, stored or allowed, and there is no migration.

**Verdict:** no Blockers, 11 Should fix, 3 Later. All fixed in the sheet and the screens before the user saw them.

| # | Type | Finding | What was done |
|---|---|---|---|
| 1 | scope-value | Window routes for all four forms; only New claim needs its address | New claim keeps the large window; the other three use a wide Dialog, opened from their page |
| 2 | missing-state | A refusal can be out of sight under a footer that is always visible | Every refusal scrolls into view and takes the focus |
| 3 | wording | Two Cancels with opposite meanings when closing | Keep editing and Discard changes, inside the window |
| 4 | missing-state | New claim opened from a link has nowhere to close to | The page behind is named: From Telegram with a report, else Claims |
| 5 | missing-state | Back after saving reopens an empty form | Saving takes the place of the form's address |
| 6 | missing-state | The team lead's page and links to a missing amount weren't listed | Listed; a link opens the form on that field |
| 7 | accessibility | Where the focus goes on closing and on a new step | Written in the sheet for each case |
| 8 | design-mismatch | The last upload step lost its table of rows left out | Drawn, with the other buttons outside the card |
| 9 | missing-state | Upload a different file stood in Cancel's place and cleared choices | Moved beside the file's name; asks first |
| 10 | design-mismatch | Links drawn as text; the chat drawn open after filling in | Links drawn; the chat closes after filling in, as today, and is drawn opened again |
| 11 | scope-value | Three more uploads moved by default, though the user named four forms | Default changed to no; asked |
| 12–14 | wording, accessibility | Load failure text, page names, small buttons on phones | Done |

Dropped: a side column under Co-driver (those forms no longer sit beside it); short screens (every Dialog already has a fixed header and footer).

## For the user
1. Refreshing the browser closes three of the four windows. New claim opens again. Recommended: yes.
2. The three other upload forms stay pages. Recommended: yes.
