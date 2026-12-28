## Section 98: Load recovery

**Status:** drawn Dec 28, 2026, for approval. Nothing is built. Screens: Design System section 98 (LoadRecovery*Screen, source docs/load-recovery/pages109.cjs). Design review: docs/reviews/section-98-load-recovery-design.md. It replaces the October drawing (RecoveryCaseScreen, flows section 7), which had Finance approving and drivers sorted by live distance; neither exists.

**Why:** when a driver can't deliver a load, a recovery manager finds another driver, agrees their pay and works out what is left for the first driver, today in a spreadsheet. The user asked for one place that follows the load and drafts the amounts for the manager to change and approve.

**The name:** "Load recovery" everywhere, numbered LR-0001. Never "Recovery" alone: that word is already used for sign-in recovery codes and for the database.

### What the user decided (Dec 28, 2026)
- It covers truck or trailer problems, accidents, a driver who can't continue (sick, out of hours, quit, a document problem) and stops by police or inspection. It recovers **the load only**.
- Recovery managers run it, in a new role, and approve their own amounts. A few recoveries a month.
- Pay and costs are in. This is an exception to the Nov 20 rule (no finance or loads until that department exists), for recoveries only.
- A driver gets the load's full price. The company's part is taken elsewhere, not here.
- A recovery driver is offered the price for the miles left, and may be offered more. The extra pay and every other cost start on the first driver. The manager can move each one, with a reason.
- If the first driver's amount goes below zero, they owe the rest.
- The company often asks the broker for more money for the recovery, and sometimes gets it.
- Empty miles and a load that changes truck happen. A second recovery driver and a load that is never delivered must be possible.
- It is finished when the load is delivered and the amounts are approved.
- Dispatch managers, team leads and Safety can report. Receipts can be attached (a new upload, authorized). Messages go to the recovery Telegram group.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Recovery manager (new) | every recovery with its amounts; cleared drivers' name, MC, truck, dispatcher, phone and whether they are on hold (never why); a linked claim's number, status, rate cut and whether it charges the driver | everything here |
| GM, everyday administrators | the same | the same |
| Dispatch managers | every recovery, no amounts, no receipts | report one, add a note |
| Team leads | recoveries of their teams' drivers, no amounts | report one, add a note |
| Safety roles | every recovery, no amounts | report one, add a note |
| Insurance and claims manager | an accident with no claim: its number, driver, truck, load, day and place. A linked one: number, status and whether the driver pays anything. Never the recovery's page | start or link its claim, or say none is needed |
| IT, View only, the emergency administrator, applicants, drivers | nothing (403) | nothing |

- **Any recovery manager can act on any recovery.** Its recovery manager is who to ask, not a lock. "Become its recovery manager" changes the name, and the history says so.
- **Team leads:** one rule for the driver picker, the report, the list, the page and notes: the first driver's dispatcher when it was reported is in a team they lead now. A driver with no dispatcher is out of scope. Outside it is 404, before "already reported" is said. The recovery driver's lead doesn't see it.
- **Readers' pages** (Dispatch, team leads, Safety) are built by the API from a fixed list of fields and history events: no amounts, offers, receipts, broker lines or typed reasons. Dispatch and team leads see "Driver can't continue", never why; Safety sees the reason from the list.
- **Notes:** a recovery manager's, the GM's or an administrator's note is only for them, unless they tick "Dispatch, team leads and Safety can see this". Notes by those who report are seen by everyone who sees the recovery. The Note under What happened is always seen by them, and its field says so to whoever types it.
- **The emergency administrator** is refused by the service on every read, file and change (the guard only stops its changes), with a test. No menu item.
- Two-step verification is required for recovery managers. They land on Load recovery.

**Where it shows**
| Role | Menu | Report a stopped load |
|---|---|---|
| Recovery manager | Load recovery. The number counts New and Amounts to approve | New load recovery, on the list |
| GM, administrators | Dispatch › Load recovery, the same number | the same |
| Dispatch managers | Dispatch › Load recovery, no number | on the list, and in a driver's menu on Drivers |
| Team leads | My team › Load recovery, no number | on the list, and in a driver's menu on Drivers |
| Safety | Safety › Load recovery, no number | on the list, and in the menu of the driver's page |

Nothing is added to dashboards or Needs you.

### States
| State | Leaves it when |
|---|---|
| **New** (someone reported it) | a recovery manager presses Start (they become its recovery manager), or marks it as not needed |
| **Finding a driver** | they give the load to a driver; First driver can continue; Mark as not delivered (the load is lost, or nobody can take it); or Mark as not needed |
| **On the way** | Mark as delivered; Mark as not delivered; Recovery driver stopped too (back to Finding a driver); or Driver didn't go (back to Finding a driver, no miles and no pay). With no recovery driver, First driver stopped again replaces those two |
| **Amounts to approve** | Approve amounts; or, for a mistake, Put back to On the way, with a reason. When it was marked as not delivered while Finding a driver, it is Put back to Finding a driver |
| **Finished** | only Reopen the amounts, with a reason (a late bill) |
| **Not needed** | final. Only from New or Finding a driver, with a reason, and while nobody has the load and no cost is recorded |

- A recovery manager can start one directly, without a report. It begins in Finding a driver.
- **First driver can continue** (repaired, rested) goes to On the way with no recovery driver. It is refused while that driver is on hold. If they stop again, First driver stopped again asks what happened, where and their miles in all, and goes back to Finding a driver. Before Start, choose Not needed instead.
- **Edit on the recovery driver** changes the time, the pay, and the truck; changing the truck runs the same checks again. Another driver means Driver didn't go or Recovery driver stopped too.
- **A driver is busy** from the report (the first driver) or from getting the load (a recovery driver) until it is delivered or not delivered, the recovery is not needed, or they stopped or didn't go. Waiting for approval keeps nobody busy, and reopening makes nobody busy again.
- **Putting back** makes its drivers busy again in the same step. If one is on another recovery by then, it is refused: "Jo Kim is now on LR-0020, so this can't go back." A group message already sent stays.
- **Finished** answers 409 to every change except notes, clearing a note or receipt, Driver told, the claim's link (or No claim needed), Become its recovery manager, and Reopen. **Not needed** takes notes and clearing only.

### The amounts
Calculated by the API in cents, by one function. An estimate shows as soon as the price and miles are in. On Edit amounts, the result beside the form is the API's answer to a read-only calculation, never the browser's own.
1. **Pay by miles** = the load's price × the miles a driver drove ÷ the whole trip's miles. The whole trip is its own field. When the load is delivered, the drivers' miles must add up to it. The last driver takes the rounding cent.
2. **Every driver gets** their pay, minus the costs they pay, plus the broker's money given to them. The first driver's pay is by miles; a recovery driver's is what was agreed plus their empty miles. Below zero it says "Owes", for any driver.
3. **Extra pay** is a recovery driver's agreed pay minus their pay by miles. It is a cost line with one payer. When they agree to less, the line is "Saved on Jo Kim's pay" and goes to the first driver, unless the manager moves it **(default, confirm)**.
4. **Costs:** tow, parking, plane or bus ticket, hotel, repair, the broker's rate cut, or other with its name. Each has an amount, who pays and receipts.
5. **Who pays:** the first driver to begin with; or the company, the truck owner, or a recovery driver who stopped, with a reason. Two payers of one bill are two lines. Extra pay and empty miles have one payer each.
6. **More money from the broker:** Asked (how much, when), then Agreed (how much, who agreed, when) or Refused. Only agreed money counts. It is never added to the load's price, so the split by miles doesn't change. It first covers the costs the first driver pays, never more than those costs. The manager can give it to a recovery driver or the company instead, with a reason. A saving on a recovery driver's pay doesn't lower the costs it covers. When some is left, "Left: $240.00, goes to" must be answered.
7. **The load is never delivered:** what the broker won't pay is a rate cut, up to the whole price. **Miles nobody drove** (price × those miles ÷ the whole trip) come off the rate cut first, because nobody was going to be paid for them. If the rate cut is smaller than that, "Left: $1,500.00, goes to" must be answered, as for the broker's money.

**The check, always the same:** what drivers get (owed counts as minus) + bills + the broker's whole rate cut = the load's price + the broker's added money + what the company and truck owner pay, less what they get. A cost a driver pays is already taken off what that driver gets.

**Examples** (the API's first tests), all for $5,000 and 1,000 miles, the first driver Sam stopped at 500:
| Case | Sam | Jo | Company | Check |
|---|---|---|---|---|
| Jo agreed $3,000 for 500 miles and 80 empty miles at $5.00. Parking $60. Tow $600, moved to the company | gets $1,540 | gets $3,400 | pays $600 | 1,540 + 3,400 + 660 = 5,000 + 600 |
| The same, and the broker agreed to $500 of the $800 asked | gets $2,040 | gets $3,400 | pays $600 | 2,040 + 3,400 + 660 = 5,000 + 500 + 600 |
| The same with the broker's money, and Jo's $500 extra pay moved to the company | gets $2,500: costs $460, so $460 of the broker's money covers them and $40 is left; here it goes to the company | gets $3,400 | pays $1,060 | 2,500 + 3,400 + 660 = 5,000 + 500 + 1,060 |
| Jo stopped after 200 miles ($1,200 of the agreed pay) and pays a $300 repair; Drew drove the last 300 for $1,500 | gets $2,300 | gets $900, and Drew $1,500 | $0 | 2,300 + 900 + 1,500 + 300 = 5,000 |
| Nobody took over, the broker takes only $1,000 off, and the $1,500 left goes to the company | gets $2,500 | – | gets $1,500 | 2,500 + 1,000 cut = 5,000 − 1,500 |
| Nobody took over, the broker pays nothing | $0 | – | $0 | 0 + 5,000 cut = 5,000 |
| Jo drove 200 miles for $1,200, nobody finished, the broker pays nothing | owes $1,200 | gets $1,200 | $0 | −1,200 + 1,200 + 5,000 cut = 5,000 |

- **A second recovery driver:** the first one's agreed pay becomes the part for the miles they drove (the manager can change it), and the miles left are split again.
- **Approving moves no money.** Whoever pays the drivers does it as today, from Copy amounts.
- **Each approval is numbered and its amounts never change.** It holds the price, miles, every line with its payer and reason, the broker's money, the receipts it was based on, the results, who approved and when. After Reopen the page shows the old amount, the new one and the difference for each person, and the list says "Approved again" to those who see amounts.
- **Driver told** (when and how) and **Disputes it** belong to one approval, as on a claim's driver charge. A new approval starts at "Not told yet".
- **Copy amounts** is only on a Finished recovery, not on a draft or while reopened. It copies the recovery and load number, each person's amount, the costs with who pays them, who approved and when. Never reasons, notes or phones.

### Refused, and why
The same words on the page and from the API. A refusal shows inside the open dialog and says what to do next.
| When | What the person sees |
|---|---|
| The driver is on hold | "Jo Kim is on hold. Ask Safety, or choose another driver." (never why) |
| A driver without a CDL would take over a semi | "Pat Vale can't drive Truck 112. It is a semi, and Pat has no CDL. Choose another driver." |
| Taking over a truck that is out of service | "Truck 112 is out of service. Ask Safety, or have the driver bring their own truck." |
| The driver is the one who stopped, isn't cleared, or left | not offered |
| The driver is busy on another recovery | "Drew Patel is already on LR-0013. Choose another driver." |
| Giving the load without the ticks | under each tick: "Ask Jo about driving hours, then tick this."; for another MC or truck, "Ask the broker, then tick this."; for a truck owner's truck, "Ask the owner, then tick this." |
| The first driver is already on an open recovery | "This load is already reported: LR-0014. Open it and add what you know as a note." |
| Approving while something is missing | the Amounts card lists each missing thing with a link to its field, and "—" for amounts that can't be worked out: price, miles, miles that don't add up, a moved line's reason, money left that goes to nobody (the broker's, or miles nobody drove) |
| Approving while the broker hasn't answered | asks first: approve without it, or wait |
| Approving before the load is delivered or marked as not delivered | the button isn't there; 409 |
| Someone changed it meanwhile | 409, "This changed since you opened it. Reload the page and try again." |
| No file storage | "Receipts can't be added yet: file storage isn't set up." Everything else works |

**Two people at once:** every change to the state, drivers, miles, price, costs, receipts, broker's money or claim link locks the recovery, checks the version the page showed, and moves it. Notes and Driver told don't move it. Giving the load also locks the driver before the checks.

**After an action:** focus goes to the page title and the new state is announced. When a form is refused, focus goes to the first field to fix. Leaving Edit amounts with unsaved changes asks first.

**Phones** keep every card and action. In one column, Call first and Recovery driver come before What happened. Phone numbers are links that call.

### Accidents, claims and Safety
- **A recovery gets the load to the receiver. A claim deals with the damage and the insurer.** An accident often needs both, linked, so nothing is typed twice.
- **Each amount has one home:** a rate cut for damage goes on the claim; one for a late or undelivered load goes on the recovery **(default, confirm)**. The recovery shows the claim's rate cut and driver charge beside its own, so the driver isn't charged twice.
- An accident here shows on Claims as "1 accident has no claim yet". Start claim fills in the driver, truck, load number, day and place. "Link an open claim" offers only open claims of the same driver. "No claim needed" asks why. One claim has at most one recovery, and one recovery one claim (unique both ways).
- Starting a claim for an accident sends Safety its usual accident alert. The recovery itself sends Safety nothing.
- What Start claim copies becomes part of the claim and follows the claim's rules, Claude's included.
- Safety's own accident and inspection records stay as they are. A recovery never changes who drives which truck: Dispatch does that as today.

### Kept, removed, and never sent
- **Kept:** the driver, truck, trailer, load number, places, due time, miles, drivers asked and their answers, amounts, what the broker was asked and answered, receipts and history. They are never deleted from here, like claims.
- **Remove** on a cost or a driver asked hides it and keeps who, when and the amount. A receipt or a note's text that shouldn't be there (medical, a card number) can be cleared for good with a reason, even after approval; it then says "Note cleared by Riley Stone". Clearing a receipt is refused while the linked claim is on hold.
- **When Keeping records deletes a driver's file,** history and approvals point to the driver's row here and never store the name, so it becomes "A former driver" everywhere. For a recovery driver or a driver only asked, their own row and the typed text about them go, nothing else. For the first driver, the recovery's typed reasons, notes, places and receipts go too, approvals' included. The amounts always stay. A linked claim on hold holds the first driver's deletion. An amount owed doesn't.
- **Asked not to be typed or uploaded:** medical details, bank or card numbers, broker papers. The reason is one word from a list ("Health or family").
- **Never sent** to Claude or any outside service except the Telegram messages. It isn't added to Co-driver.
- **Receipts:** a PDF or photos (JPEG, metadata removed, saved as one PDF), 4.4 MB, up to 5 for a cost and 20 costs for a recovery, in their own private folder that the file sweeper knows. Opening is recorded and limited per person, as on claims.

### Messages and alerts
To the recovery group (a new group purpose, linked by an administrator like the others):
- **Reported** (or started directly): "New load recovery LR-0014. Truck 112, Lincoln, NE. Delivery due Dec 29, 8:00 AM."
- **Delivered:** "LR-0014: the load was delivered." **Not delivered:** "LR-0014: the load was not delivered."

Truck, city and state only: never a name, the exact place, the reason, amounts or phones. This keeps the workspace's rule that department groups get no names **(default, confirm)**. "City and state" is its own field on the report; "Exact place" stays inside. The outbox holds only the recovery's id and the kind. A recovery ended as Not needed before the message went is skipped.

While no group is linked, or the bot was removed from it, recovery managers get them in Telegram instead **(default, confirm)**. No email. The GM gets nothing by message. The group is linked with IT help off and its purpose is left out of IT keyword reading, so nothing written in it is kept or sent to Claude.

### Migration and rollback
Additive, one migration per slice that needs one. Tables: recoveries; their drivers (first, recovery and asked, with when each became busy and free); costs; receipts; approvals; history. A unique index on the driver of a busy row stops double booking; a clash answers "already on LR-…", never 500.

Rollbacks refuse while anything of theirs exists:
- **Slice 1:** a recovery; anyone with the role, turned-off accounts too; a recovery group, linked or not; a link code for one; a saved alert route; rows of the message kinds in either outbox. The role's enum value stays, as with earlier roles.
- **Later slices:** any row in the tables and columns that slice added.

Each slice that points at drivers or trucks adds that to Keeping records in the same slice, or the nightly job stops.

### During the deploy
The API goes first. An older API answers 404, so the page and the Report button hide. The message kinds and their words ship in slice 1 but are first queued in slice 4, so an API that doesn't know them is long gone; slice 4 must not reach production in the same deploy as slice 1. The role can't be given and nobody has a menu item until slice 4.

### Live demo
A Recovery manager in the role switcher; one recovery in each state; one with a second recovery driver; one where the first driver owes; one approved again; one accident linked to a claim.

### What the workspace can't do here
- It doesn't know where drivers are or who is free: Samsara and DataTruck aren't connected. The manager calls, and types how far each driver is; the list then sorts by it.
- It doesn't know hours of service, or the load's price and miles. They are typed.

### Not included
Load management, broker contacts and rates outside a recovery; writing to the broker (the manager calls or emails them as today); paying anyone, payroll and following what a driver owes; bringing back the truck or the driver; booking tickets or tows; importing the old spreadsheet; messages to drivers; maps; reports. Each needs its own approval.

### Slices
Staff see nothing until slice 4.
1. The role, the list, the page, states, notes and history; the message kinds and their words (3 days).
2. Price and miles, drivers asked, giving the load, a second driver, the first driver going on (2–3 days).
3. The amounts: costs and who pays, the broker's money, approve, reopen, copy, driver told (3 days).
4. Reporting, readers' pages and the group messages. **It opens to staff here** (2–3 days).
5. Receipts, with their line in AGENTS.md's list of authorized uploads (1–2 days).
6. The Claims row, linking and the driver's Safety page (2 days). Default: after the first month's use; until then the claim's number is typed on the recovery.

### Decisions for the user, with the suggested default
1. **Company lawyer first.** Taking money from a driver who was sick, out of hours or refused to drive unsafely may break US rules on pay, leases and pressuring drivers. Default: build it as you said, with a reminder on every "Driver can't continue", and don't use the amounts for real until the lawyer agrees **(default, confirm)**.
2. **A recovery driver agrees to less than pay by miles.** Default: the saving goes to the first driver, who also pays any extra; the manager can move it **(default, confirm)**.
3. **A broker's rate cut after an accident.** Default: damage on the claim, lateness or non-delivery on the recovery **(default, confirm)**.
4. **The group message.** Default: truck, city and state, no driver names **(default, confirm)**.
5. **While the group isn't linked,** recovery managers get the messages themselves **(default, confirm)**.
6. **Another driver takes a truck owner's truck.** Default: allowed with a tick, "The owner agreed" **(default, confirm)**.
7. **Empty miles** start at the load's price per mile, and can be changed **(default, confirm)**.
8. **Dispatch, team leads and Safety** see the recovery but no amounts **(default, confirm)**.
9. **The Claims row and the driver's Safety card** (slice 6). Default: after the first month's use **(default, confirm)**.
