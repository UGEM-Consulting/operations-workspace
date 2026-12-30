# Testing section 98, slices 1a to 4 (Load recovery) on staging

**Deployed:** dev at the merge commit; it needs the API (Render, migrations 1794000000000 to 1794050000000) and the web (Vercel).
**First, wait:** only once /api/health shows the new commit and Render says the older one has stopped, give the role and link the group. Earlier, an older API could send the group a blank message. A load reported before then alerts nobody: once the role is given, open the list and start any that are New.
**Before you start:** give a staging account the Recovery manager role (Staff accounts), make a new Telegram group with the staging bot in it, and have a team lead whose team has one dispatcher. Use made-up drivers, loads and brokers.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Admin › Telegram › Link a group, choose Load recovery, send the code in the new group | The group under Linked groups, and a reply in it | Computer |
| 2 | Dispatch manager | Dispatch › Load recovery › Report a stopped load, for the team's dispatcher | "LR-… reported", its page with no phone or exact place, and one message in the group: number, city, when it is due | Phone |
| 3 | Team lead | Open Load recovery | That load. Once a recovery manager chooses another team’s dispatcher in Edit details, it is gone | Computer |
| 4 | Recovery manager | Press the button in the group's message, then Start | The recovery in Finding a driver with you as its manager; the menu's number goes down | Phone |
| 5 | Recovery manager | Price and miles: $5,000, 1,000, 500. Add a driver you asked, then Give the load | $2,500 to offer; On the way | Computer |
| 6 | Safety Director | Open it | Who in Safety was asked, and no amounts | Computer |
| 7 | Recovery manager | Add a cost, Mark as delivered, choose who pays, Approve amounts, Copy amounts | A "delivered" message in the group; Finished; the amounts as text | Computer |
| 8 | Dispatch manager | Open it again | Finished and delivered, with no amounts | Phone |

**Edge cases from the rules sheet**
- [ ] Dispatch manager opens the address ending in /amounts → back on the load's own page
- [ ] Team lead opens another team's load by its address → "Page not found"
- [ ] Report the same load number and MC again → "This load may already be reported"
- [ ] Mark a load as not needed before the group's message is read → no second message
- [ ] Finished load where the broker agreed to pay more: as the recovery manager who approved, look under More money from the broker → it says whom to ask to clear the name. As the GM, Clear name → gone, also in Earlier approvals; the amounts stay
- [ ] While finding a driver, record that the broker agreed, with a name, then Clear name on the broker's card → gone, and Edit amounts doesn't ask for it again. Do the same on a load marked Not needed
- [ ] Remove the bot from the group, report another → the recovery manager gets it in their own Telegram
- [ ] Send 21 reports within an hour from one account → the last is refused: "You have sent many reports. Call a recovery manager."
- [ ] A team lead whose team has no dispatcher presses Report a stopped load → whom to call, and no form
- [ ] IT specialist and claims manager → no Load recovery in the menu, and its address is refused

**The map and receipts** have their own lists: staging-test-slice-5a.md, 5b and 6.

**Send back:** the step number and what you saw, one line each.
