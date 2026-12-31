## Testing section 103, slice 1 on staging

**Deployed:** dev at `<commit>`; the web only (Vercel).
**Before you start:** staging needs one submitted application, one not submitted yet, and one promotion waiting.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Dispatch manager | Dispatchers: move the mouse over a row, then press its MC | The row lights up, only the name is underlined, and the person opens | Computer |
| 2 | Dispatch manager | Dispatchers: press Copy, then just beside it, and just above the phone number | "Copied", then nothing: the list stays | Computer |
| 3 | Dispatch manager | Dispatchers: drag over an MC's name to select it, then press once on the row | Nothing opens either time; the next press opens the person | Computer |
| 4 | Dispatch manager | Dispatchers: Ctrl-press a row, then press another with the middle button | Each opens in a new tab; the list stays | Computer: Firefox and Safari if you have them (Chrome and Edge were tried before the merge) |
| 5 | Dispatch manager | Dispatchers: double-click a row, then press Back once | The person opens once, and one Back returns to the list | Computer: Firefox and Safari if you have them |
| 6 | Dispatch manager | Dispatchers: press Tab until a name has the ring, then Enter | Its row is lit; the person opens | Computer |
| 7 | Dispatch manager | Dispatchers: press beside Call, and on a dashed "No Telegram" | Nothing. Pressing the name or the team line opens the person | Phone |
| 8 | Dispatch manager | Applications, All: press a submitted row, then one that says Not submitted | The first opens; the second does nothing, has no arrow and doesn't light up | Both |
| 9 | Dispatch manager | Promotions: press beside Approve, then the reason | Nothing, then the person opens | Both |
| 10 | Dispatch manager | Teams, Announcements, and Supports and updaters on a dispatcher's page: press a row | The team, the announcement, the person | Both |
| 11 | Someone with view-only Dispatch | Dispatchers, Teams and a team's people: press a row | The view-only page opens; the team lead's name opens the lead | Both |
| 12 | Dispatch manager | Invitations and Dispatchers › Paperwork: move over a row and press it | No light, nothing opens; links and buttons work as before | Computer |

**Not in this slice:** IT tasks, Safety, Insurance, Load recovery, load board accounts and connections open from the name as before. Their rows no longer light up until slices 2 and 3.

**Send back:** the step number and what you saw, one line each.
