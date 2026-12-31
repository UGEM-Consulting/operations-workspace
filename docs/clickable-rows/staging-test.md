## Testing section 103 on staging (all three slices)

**Deployed:** dev at `<commit>`; the web only (Vercel).
**Before you start:** staging needs one submitted application, one not submitted yet, one promotion waiting, an open IT task, a driver with missing details and a claim.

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
| 13 | IT specialist | IT tasks, List: press a row in the middle. Close with X, open it again and close with Esc | The task opens in its window; each time the list is where it was, and that person's name has the ring and its row is lit. Finish a task in its window and close it: the page's title has the focus | Computer |
| 14 | IT specialist | IT tasks, Sign-ins: press a row beside its buttons | Nothing; the buttons work as before | Computer |
| 15 | Administrator | Lists › Load board accounts: press a row, go back, then press just beside Edit. On the account, press a person's row. The same on Accounts register › Load boards | The account; nothing; the person | Both |
| 16 | Administrator | Settings › Google Workspace and › RingCentral: press an MC's row, then just beside its buttons | Its connection, then nothing. There is no Open button any more, and the main company's row doesn't light up | Both |
| 17 | Safety Director | Safety's home: press a row in each list | The driver or the unit | Both |
| 18 | Safety Director | Drivers: press a row on Open, Getting ready and Missing details | The driver; Getting ready lands on Ready for the road. Missing details says the Next step as words, and an arrow stands where the button was | Both |
| 19 | Safety Director | Units: press a truck, a trailer and an owner, then a truck on the owner's page | Each opens | Both |
| 20 | Safety Director | Expiring documents: press a driver's row, then just beside Renew; in Units press a row, then just beside Record new date | The driver; nothing; the unit; nothing. There is no Open unit button | Both |
| 21 | Claims manager | Claims, Due in 14 days, Driver charges, Company documents: press a row; in Company documents also just beside Packet | The claim or the MC; nothing beside Packet. On a phone a claim's status is under it | Both |
| 22 | GM | Reports › Insurance › Loss run: press a claim. A driver with a claim: press it in their Claims card | The claim | Computer |
| 23 | Recovery manager | Load recovery: press a row | The recovery | Both |
| 24 | Someone with view-only Safety, and view-only Load recovery | Press a driver, an expiring document and a recovery | The view-only page (view-only Safety isn't in the live demo, so it is tried only here) | Computer |
| 25 | Safety Director | Expiring documents › year-end permits: press a row beside its tick | Nothing opens | Computer |

**Not included:** Staff accounts, Accounts register › People and IT guides still open from their button; their names and rows do nothing (decided Dec 31).

**Send back:** the step number and what you saw, one line each.
