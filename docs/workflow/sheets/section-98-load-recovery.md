## Section 98: Load recovery

**Status:** approved by the user Dec 28, 2026, with the answers under "What was decided". Nothing is built. Screens: Design System section 98 (27 LoadRecovery*Screen, source docs/load-recovery/pages109.cjs). Design review: docs/reviews/section-98-load-recovery-design.md (the whole panel read it again on Dec 28). It replaces the October drawing (RecoveryCaseScreen, flows section 7), which had Finance approving and drivers sorted by live distance; neither exists.

**Why:** when a driver can't deliver a load, a recovery manager finds another driver, agrees their pay and works out what is left for the first driver, today in a spreadsheet. The user asked for one place that follows the load and drafts the amounts for the manager to change and approve.

**The name:** "Load recovery" everywhere, numbered LR-0001. Never "Recovery" alone, except as the menu's heading (the user, Dec 30, 2026): that word is already used for sign-in recovery codes and for the database.

**Slices 7 and 8 are taken out of this section** (decisions 14 and 15). What this sheet says about "slice 7" (the Claims row and linking) and "slice 8" (drivers with records) is kept only as notes for their own later sheets, and isn't approved to build. Until then an accident's claim number is typed, every driver is typed. Their drawings are in pages109.cjs at commit 31683dbd.

### What the user decided (Dec 28, 2026)
- It covers truck or trailer problems, accidents, a driver who can't continue (sick, out of hours, quit, a document problem) and stops by police or inspection. It recovers **the load only**.
- Recovery managers run it, in a new role, and approve their own amounts. The user said a few a month; their spreadsheet shows 14 in Nov 10–27, 2026, so plan for about 20.
- Pay and costs are in. This is an exception to the Nov 20 rule (no finance or loads until that department exists), for recoveries only.
- A driver gets the load's full price. The company's part is taken elsewhere, not here.
- A recovery driver is offered the price for the miles left, and may be offered more. The extra pay and every other cost start on the first driver. The manager can move each one, with a reason.
- If the first driver's amount goes below zero, they owe the rest.
- The company often asks the broker for more money for the recovery, and sometimes gets it.
- Empty miles and a load that changes truck happen. A second recovery driver and a load that is never delivered must be possible.
- It is finished when the load is delivered and the amounts are approved.
- **From their spreadsheet:** the company can keep a percent of a recovery driver's agreed pay ("$4000-35%"). "$0" for a first driver means the costs used up their pay. Sometimes the broker finds another carrier, and its price comes out of the load's price. The recovery driver picks the load up where the first driver stopped. Drivers of another of our MCs often take the load.
- **Miles:** the rate confirmation gives the whole trip. Today the manager types the places into a map to find the miles driven and left; the workspace should make that easy.
- Dispatch managers, team leads and Safety can report. Receipts can be attached (a new upload, authorized). Messages go to the recovery Telegram group.

- **Drivers aren't in the workspace yet** (the user, Dec 28, 2026), so nothing here may depend on a driver's record. Dispatchers, teams and MCs are.
- **The load number** is on the report (optional there, so an urgent report isn't held up), asked when a recovery manager starts one directly, and needed before the amounts are approved. It shows in the list, at the top of the page and on Copy amounts, and search finds it.

### Who can see and do what
| Role | Sees | Can do |
|---|---|---|
| Recovery manager (new) | every recovery with its amounts; the typed drivers; from slice 8 cleared drivers' name, MC, truck, dispatcher, phone and whether they are on hold (never why); a linked claim's number, status, rate cut and whether it charges the driver | everything here |
| GM, everyday administrators | the same | the same |
| Dispatch managers | every recovery, no amounts, no receipts | report one, add a note |
| Team leads | recoveries of their teams' drivers, no amounts | report one, add a note |
| Safety roles | every recovery, no amounts | report one, add a note |
| Insurance and claims manager | an accident with no claim: its number, driver, truck, load, day and place. A linked one: number, status and whether the driver pays anything. Never the recovery's page | start or link its claim, or say none is needed |
| IT, View only, the emergency administrator, applicants, drivers | nothing (403) | nothing |

- **Any recovery manager can act on any recovery.** Its recovery manager is who to ask, not a lock. "Become its recovery manager" changes the name, and the history says so.
- **Team leads:** one rule for the driver picker, the report, the list, the page and notes: the recovery's dispatcher, as it is now, is in a team they lead now. A recovery with no dispatcher is out of scope until a manager adds one in Edit details. Outside it is 404, before "may already be reported" is said. The recovery driver's lead doesn't see it.
- **The list:** Open shows New first, then loads not yet delivered by delivery due, then Amounts to approve, oldest first. Finished, Not needed and All show the newest first, with the shared Pagination. A Finished row says "Delivered Dec 29" or "Not delivered". Search and the tabs' counts use only what the person may see; for readers that is the first driver, the driver who has the load, the load number and the broker, never drivers who were only asked.
- **The claim's link** is started, linked, unlinked or answered "No claim needed" only by the claims roles (the claims manager, the GM, administrators). A recovery manager sees a linked claim's four facts and nothing else of Claims.
- **Become its recovery manager** is in More actions for everyone who can act, except its current manager. It moves the version.
- **Readers' pages** (Dispatch, team leads, Safety) are built by the API from a fixed list of fields and history events: no amounts, offers, receipts, typed reasons, or what the broker was asked and answered. They see the broker's name. Dispatch and team leads see "Driver can't continue", never why; Safety sees the reason from the list.
- **Driver can't continue** asks the reason from a list, under the choice in the same form: Health or family; Out of driving hours; Says it isn't safe to drive; A document problem; Quit; Other. The field says who sees it.
- **Notes:** a recovery manager's, the GM's or an administrator's note is only for them, unless they tick "Dispatch, team leads and Safety can see this". Notes by those who report are seen by everyone who sees the recovery. The Note under What happened is always seen by them, and its field says so to whoever types it.
- **The emergency administrator** is refused by the service on every read, file and change (the guard only stops its changes), with a test. No menu item.
- Two-step verification is required for recovery managers from slice 1, with emailed codes allowed as for the GM. They land on Load recovery.

**Where it shows**
| Role | Menu | Report a stopped load |
|---|---|---|
| Recovery manager | Load recovery. The number counts New and Amounts to approve | New load recovery, on the list |
| GM, administrators | Recovery › Load recovery (its own heading, the user, Dec 30, 2026), the same number | the same |
| Dispatch managers | Recovery › Load recovery, no number | on the list (from slice 8 also in a driver's menu on Drivers) |
| Team leads | My team › Load recovery, no number | on the list (from slice 8 also in a driver's menu on Drivers) |
| Safety | Recovery › Load recovery, no number | on the list (from slice 8 also in the menu of the driver's page) |

Nothing is added to dashboards or Needs you.

### Drivers are typed first
Safety hasn't added the drivers yet, so the first driver and every recovery driver are **typed**. This is all that is built until slice 8.
- **Typed:** name, truck number, truck type (semi or pickup), MC (from the list), phone, and for the first driver the dispatcher (from the list) and trailer. A driver with only one name is typed as that (the user, Dec 31, 2026). Typing never adds a driver to Safety's or Dispatch's lists. Truck and trailer numbers are up to 10 letters, digits and hyphens, and the phone goes through the workspace's phone check, because the truck number is compared for busy drivers and the phone becomes a link that calls.
- **Typed names are masked for Claude.** No recovery is sent to Claude, but slice 1 adds the typed names (first driver, recovery drivers, drivers asked) to the list every Claude use masks with (knownNames, through typedNames), with a line in the masking fixture, so a question elsewhere that names a typed driver is masked.
- **Dispatcher** is required for team leads, who are offered only their teams' dispatchers, and optional for everyone else. With no dispatcher, no team lead sees the recovery, and the field says so.
- **Phone** is optional on the report, so it isn't held up. Without one, the page says "No phone given" with "Add phone". It is optional for a driver asked and a recovery driver too (the user, Dec 31, 2026).
- **Safety isn't asked** (the user, Dec 30, 2026; decision 13). The workspace can't see holds, licenses, hours or a truck out of service for a typed driver, and says nothing about them except the hours tick: the recovery manager answers for who drives. The ticks (hours, the broker, the truck's owner) are asked of everyone who takes the load, when the first driver continues and when a recovery driver changes truck, and kept in the history.
- **Busy:** the same name, phone or truck number on a recovery that still keeps its driver busy shows a warning with a link, not a refusal, because two people can share a name. A name of one word also finds a longer name with that word, and says "may already be on" unless the phone or truck agrees (the user, Dec 31, 2026). Names, phones (digits only) and truck numbers are compared as claims' duplicates are (trimmed, single spaces, lower case, the truck without "#" or "Truck"), each time the page is read, so two reports in the same second both get it. Only recovery managers, the GM and administrators see it; a report by anyone else is always sent and they see the warning on it.
- **Already reported:** the same load number with the same MC on an open recovery asks "This load may already be reported" and never refuses, because two brokers can use one number. Those who can open it get the link; a team lead who can't reads "This load may already be reported. Ask a recovery manager.", with no number. Nothing else is said to be already reported.
- **Link an open claim** offers the open claims of the same MC, each naming its driver and truck. Start claim copies the typed name and truck, which claims already accept.
- **What is kept and removed** is said once, under "Kept, removed, and never sent".

**When drivers have records (slice 8; decision 14 asks whether it stays in this section).** Nothing breaks if Safety adds drivers before it is built: Safety › Add existing drivers is already live. Safety isn't asked about a typed driver any more (decision 13), so nothing else checks one.
- The driver field searches the records first and still lets you type someone who isn't there.
- Choosing a record fills everything in and runs the workspace's own checks: hold, CDL, truck out of service, busy. Wherever this sheet names a refusal for those, it is about drivers with a record.
- **A typed driver who looks like a record** (name, phone or truck number) asks to choose it, in words that don't claim it is the same person: "This looks like a driver in the workspace: Jo Kim, Truck 207, Lakeside Carriers." To go on, the manager ticks "This is another person", kept in the history. The match can miss a misspelled name, and nothing else checks a typed driver. The question and Choose their record are offered only for records the person may already see; otherwise the report goes in typed and only recovery managers, the GM and administrators are asked.
- Typed and recorded drivers are compared both ways for busy. The unique index covers records only.
- **Choose their record** on a typed driver replaces the typed name and phone; miles, amounts and approvals don't change. It is refused when that driver is busy on another recovery. If they are on hold, the page says so and nothing stops by itself.
- Report a stopped load in a driver's menu and the driver's Safety card come with this slice.

### States
| State | Leaves it when |
|---|---|
| **New** (someone reported it) | a recovery manager presses Start (they become its recovery manager), or marks it as not needed |
| **Finding a driver** | they give the load to a driver; First driver can continue; Mark as not delivered (the load is lost, or nobody can take it); or Mark as not needed |
| **On the way** | Mark as delivered; Mark as not delivered; Recovery driver stopped too (back to Finding a driver); or Driver didn't go (back to Finding a driver, no miles and no pay). With no recovery driver, First driver stopped again replaces those two |
| **Amounts to approve** | Approve amounts; or, for a mistake, Put back to On the way, with a reason. When it was marked as not delivered while Finding a driver, it is Put back to Finding a driver |
| **Finished** | only Reopen the amounts, with a reason (a late bill) |
| **Not needed** | final. Only from New or Finding a driver, with a reason, and only while no recovery driver or carrier ever had the load and no cost is recorded. It releases a linked claim; the history keeps which |

- A recovery manager can start one directly, without a report. It begins in Finding a driver, and its history says "Started" with no "Reported" before it (the user, Dec 31, 2026). New load recovery is the report's form in the same window over the list (on an API route of its own), with the load number required and the price and whole trip optional, and one button, "Start load recovery". The report's route refuses a price, miles and the ticks.
- **Steps** on the page are named as the states, for readers too. Under 640px every recovery page shows "Step n of 5" with the step's name, and Finished shows "Finished". Not needed shows no steps: one line says who marked it, when and why.
- **Times** (delivery due, expected at the receiver, delivered) are the receiver's local time, as the rate confirmation gives it. They are kept and shown as typed, marked "receiver's time", and never changed to the reader's own time, so no page says "in 17 hours" **(decision 19)**.
- **Costs** can be added from Finding a driver on, with Edit amounts in More actions.
- **Edit details** is the report's form: driver, truck, MC, dispatcher, problem and reason, note, exact place, load number, broker, due time and, for an accident until slice 7, the claim's number. The three places are changed only in Price and miles. Finished and Not needed don't offer it; they keep the What happened card.
- **Mark as not delivered** while a driver or carrier has the load asks their miles with the load and their pay for those miles, as Recovery driver stopped too does. The miles then needn't add up to the whole trip.
- **First driver can continue** (repaired, rested) goes to On the way with no recovery driver. It is refused while that driver is on hold. If they stop again, First driver stopped again asks what happened, where and their miles in all, and goes back to Finding a driver. Before Start, choose Not needed instead.
- **Edit on the recovery driver** changes the time, the pay, and the truck; changing the truck runs the same checks again. Another driver means Driver didn't go or Recovery driver stopped too.
- **A driver is busy** from the report (the first driver) or from getting the load (a recovery driver) until it is delivered or not delivered, the recovery is not needed, or they stopped or didn't go. Waiting for approval keeps nobody busy, and reopening makes nobody busy again.
- **Putting back** is offered only before the first approval; after Reopen it isn't. It makes its drivers busy again in the same step. If one is on another recovery by then, it is refused: "Jo Kim is now on LR-0020, so this can't go back to On the way. Open LR-0020 to see who has Jo." A group message already sent stays, and the dialog says to tell the group yourself.
- **Finished** answers 409 to every change except notes, clearing a note or receipt, Driver told, the claim's link (or No claim needed), Become its recovery manager, and Reopen. **Not needed** takes notes and clearing only.

### The amounts
Calculated by the API in cents, by one function. An estimate shows as soon as the price and miles are in. On Edit amounts, the result beside the form is the API's answer to a read-only calculation, never the browser's own. Every amount or split shown in any dialog (Give the load, Add a driver, Price and miles, a stop, the percent) is that same calculation; the web never multiplies.
1. **Pay by miles** = the load's price × the miles a driver drove ÷ the whole trip's miles. The whole trip is its own field. When the load is delivered, the drivers' miles must add up to it. The last driver takes the rounding cent.
   **Rounding:** half up to the cent. A price per mile is rounded to cents before it is multiplied. The last driver, or the share nobody drove when the load isn't delivered, takes what is left. The percent is a whole number from 1 to 99; what the company keeps is rounded half up and the driver gets the rest.
2. **Every driver gets** their pay, minus the percent the company keeps, minus the costs they pay, plus the broker's money given to them. The first driver's pay is by miles; a recovery driver's is what was agreed plus their empty miles. Below zero it says "Owes", for any driver.
3. **Extra pay** is a recovery driver's agreed pay minus their pay by miles. It is a cost line with one payer. When they agree to less, the line is "Saved on Jo Kim's pay" and goes to the first driver, unless the manager moves it.
   **Company keeps, %** is optional, empty to begin with, typed for each recovery driver, and only on their agreed pay, never on empty miles. Extra pay is still worked out from the whole agreed pay. What the company keeps counts as money the company gets. The form shows it at once: "Company keeps $1,400.00. Jo Kim gets $2,600.00, plus empty miles." When a driver stopped, the percent is taken from the part they are paid **(decision 11)**.
4. **Costs:** tow, parking, plane or bus ticket, hotel, repair, the broker's rate cut, or other with its name. Each has an amount, who pays and receipts.
5. **Who pays:** the first driver to begin with; or the company, the truck owner, or a recovery driver who stopped, with a reason. Two payers of one bill are two lines. Extra pay and empty miles have one payer each.
6. **More money from the broker:** Asked (how much, when), then Agreed (how much, who agreed, when) or Refused. Only agreed money counts. It is never added to the load's price, so the split by miles doesn't change. It first covers the costs the first driver pays, never more than those costs. The manager can give it to a recovery driver or the company instead, with a reason. A saving on a recovery driver's pay doesn't lower the costs it covers. When some isn't used for costs, "The $240.00 goes to" must be answered: the first driver, a recovery driver or the company.
7. **The load is never delivered:** what the broker won't pay is a rate cut, up to the whole price. **Miles nobody drove** (price × those miles ÷ the whole trip) come off the rate cut first, because nobody was going to be paid for them. If the rate cut is smaller than that, "The $1,500.00 the broker still pays goes to" must be answered, as for the broker's money. When a driver or carrier had the load, their miles and pay are what Mark as not delivered asked.

**The check, always the same.** The page calls it "Goes out and comes in" and shows both sums, on the Amounts card and on Edit amounts, with "Both are $6,100.00." It never says the amounts are right, only that the two sums are equal.
- **Goes out:** what drivers get; bills; the broker's rate cut; a carrier paid by the broker; what the company keeps or gets (the percent, money left over).
- **Comes in:** the load's price; the broker's added money; what the company pays; what a truck owner pays; what drivers owe.

A cost a driver pays is already taken off what that driver gets. What the company pays and what it gets are two figures, never one net figure.

**Examples** (the API's first tests), all for $5,000 and 1,000 miles, the first driver Sam stopped at 500:
| Case | Sam | Jo | Company | Check |
|---|---|---|---|---|
| Jo agreed $3,000 for 500 miles and 80 empty miles at $5.00. Parking $60. Tow $600, moved to the company | gets $1,540 | gets $3,400 | pays $600 | 1,540 + 3,400 + 660 = 5,000 + 600 |
| The same, and the broker agreed to $500 of the $800 asked | gets $2,040 | gets $3,400 | pays $600 | 2,040 + 3,400 + 660 = 5,000 + 500 + 600 |
| The same with the broker's money, and Jo's $500 extra pay moved to the company | gets $2,500: costs $460, so $460 of the broker's money covers them and $40 is left; here it goes to the company | gets $3,400 | pays $1,100, gets $40 | 2,500 + 3,400 + 660 + 40 = 5,000 + 500 + 1,100 |
| Jo agreed $3,000, stopped after 200 miles ($1,200 of the agreed pay) and pays a $300 repair; Drew drove the last 300 for $1,500. No empty miles or other costs | gets $2,300 | gets $900, and Drew $1,500 | $0 | 2,300 + 900 + 1,500 + 300 = 5,000 |
| Jo agreed $4,000 for 500 miles, and the company keeps 35% ($1,400). No other costs | gets $1,000 | gets $2,600 | gets $1,400 | 1,000 + 2,600 + 1,400 = 5,000 |
| The same, but Jo stopped after 200 miles ($1,600 of the agreed pay, less 35%) and Drew drove 300 for $1,500 | gets $1,900 | gets $1,040, and Drew $1,500 | gets $560 | 1,900 + 1,040 + 1,500 + 560 = 5,000 |
| The broker found a carrier for $1,600; no other costs | gets $3,400 | the broker pays the carrier $1,600 | $0 | 3,400 + 1,600 = 5,000 |
| Nobody took over, the broker takes only $1,000 off, and the $1,500 left goes to the company | gets $2,500 | – | gets $1,500 | 2,500 + 1,000 cut + 1,500 = 5,000 |
| Nobody took over, the broker pays nothing | $0 | – | $0 | 0 + 5,000 cut = 5,000 |
| Jo drove 200 miles for $1,200, nobody finished, the broker pays nothing. No empty miles or other costs | owes $1,200 | gets $1,200 | $0 | 1,200 + 5,000 cut = 5,000 + 1,200 owed |
| **Cents.** $4,870.00 for 1,137 miles; Sam stopped at 412. Jo agreed the pay by miles for the 725 left, with 80 empty miles at the load's price per mile ($4.28) | by miles $1,764.68, less $342.40 of empty miles: gets $1,422.28 | by miles $3,105.32, plus $342.40: gets $3,447.72 | $0 | 1,422.28 + 3,447.72 = 4,870.00 |
| **Cents.** $5,000 for 1,000 miles, Sam stopped at 500. Jo agreed $1,234.57, less than by miles, and the company keeps 35% ($432.10) | by miles $2,500.00, plus the $1,265.43 saved: gets $3,765.43 | gets $802.47 | gets $432.10 | 3,765.43 + 802.47 + 432.10 = 5,000.00 |

- **A second recovery driver:** the first one's agreed pay becomes the part for the miles they drove (the manager can change it), and the miles left are split again.
- **Approving moves no money.** Whoever pays the drivers does it as today, from Copy amounts.
- **Each approval is numbered and its amounts never change.** It holds the price, miles, every line with its payer and reason, the broker's money, the receipts it was based on, the results, who approved and when. Approvals are rows that are only added, numbered under the recovery's lock; no route changes an amount, miles or a payer. After Reopen the page shows the old amount, the new one and the difference for each person, and the list says "Approved again" to those who see amounts.
- **Driver told** (when and how) and **Disputes it** belong to one approval and one driver, as on a claim's driver charge, and are sent with both. They answer 409 with the reload words unless that approval is the newest and the recovery is Finished. A new approval starts at "Not told yet". They are recorded for the first driver, and for a recovery driver who pays a cost, has a percent kept or owes.
- **Copy amounts** is only on a Finished recovery, not on a draft or while reopened. It never copies reasons, notes or phones, and an Other cost is named only "Other". It says what to pay each person, and lists the costs as already counted, so nobody takes them off twice:
  "Load recovery LR-0014 · Load 448812. Approval 2, by Riley Stone, Dec 31, 2026, 10:15 AM. It replaces approval 1. / Pay Sam Rivera $1,740.00. / Pay Jo Kim $3,400.00. / The company pays $600.00 (tow). / Already counted in Sam Rivera's amount: taken off, extra pay for Jo Kim $500.00, empty miles $400.00, parking $60.00 and hotel $300.00; added, $500.00 from the broker. Don't take off or add them again."
  A driver below zero reads "Lee Marsh owes $700.00. Pay nothing."

### Miles from the map
The manager types the load's price and the whole trip's miles from the rate confirmation. **Estimate miles** fills in the rest from three places: origin, stopped at, and delivers to.
1. The API asks openrouteservice (HeiGIT, a German nonprofit; OpenStreetMap data; free up to 2,000 routes a day) for the truck route from the origin to the stop, and from the stop to the delivery.
2. **The rate confirmation's miles stay the whole trip.** The map only splits them: miles driven = whole trip × the map's driven miles ÷ (its driven + left miles), to a whole mile. The rest is miles left, so the pay always adds up. With no whole trip typed, the map's total is offered. A route of 0 miles is refused.
   **The route is drawn on a map** in the Price and miles dialog, and in a Route card on the recovery's page from Finding a driver to On the way: driven as a full line, left as a dashed one, with the three places named. It can be zoomed and moved, and its third button, "Show whole route", puts it back. In Price and miles the map is there from the start, without a route, and says "Press Estimate miles to see the route here." The Route card shows only after an estimate. When a number is changed by hand the route stays, its legend shows the saved miles, and it says "Miles changed by hand". The route line is kept with the estimate, so opening the page asks openrouteservice nothing, and it is removed with the places. On a touch screen one finger scrolls the page and two move the map; with a mouse the wheel scrolls the page and Ctrl + wheel zooms. The map is one Tab stop with the usual focus ring, named with its route sentence; the arrow keys move it, and it doesn't turn or tilt. Recovery managers, the GM and administrators see it, Dispatch, team leads and Safety don't. After a second stop each driver's stretch is named on the map and in the list under it, not told apart by colour alone.
3. The dialog shows the places it found, the map's own miles and the split. When the map's total and the whole trip differ by more than 10%, it says so: a place or a number is probably wrong. Nothing is saved until the manager presses Save, and every number can be changed. The page says "Estimated by map", "Miles changed by hand" (an estimate changed afterwards) or "Typed", with who and when.
4. **The map's miles are kept, so a new whole trip splits them again.** On screen: "Of the 1,000 miles of the whole trip, that is 500 and 500." (the approved screen says "on the rate confirmation"; changed Dec 29, because the whole trip can be the map's own number). Changing a place marks the estimate out of date: "The places changed. Estimate again, or type the miles." It can't be saved as "Estimated by map" until then.
5. **Later stops split only the last stretch.** When a recovery driver stops too, or the first driver stops again, the map measures from the previous stop to the new one and on to the delivery, and splits only the miles that were left. Earlier drivers' miles never change. Both dialogs have the same button.
6. **On Edit amounts** Estimate miles opens the same dialog for the last stretch, and changes the form only on "Use these miles".
7. **Empty miles:** the same button beside "Where is this driver now?" on a driver asked. It shows the place found and the miles.
8. **Everything happens in the workspace** (the user, Dec 28, 2026). The manager types the three places in Price and miles, presses Estimate miles, and sees the route and the miles in the same form. No link opens another map or a new tab.

- **Only a city and state, or a ZIP, can be sent.** A place is letters, spaces, a period, an apostrophe and a hyphen, up to 40, then a comma and one of the 51 state codes; or exactly 5 digits. It is checked whenever a place field is saved (origin, stopped at, delivers to, where a driver is now, a later stop), so every stored place is a checked one, and nothing else is sent to the Telegram group or openrouteservice. This keeps out streets, numbers and links. It can't tell a place's name from a city's ("Mercy Hospital, NE" passes), so every such field says "City only". Never sent: the exact place, a name, the load number, the broker or an amount. openrouteservice's terms allow no personal data.
- **What comes back is checked too.** Estimates are POSTs through the BFF. The API keeps each estimate in a table of its own: the checked places, the map's miles, a route line of at most 2,000 points, who and when. Save names the asker's own recent estimate, so the browser never sends miles or a line marked as the map's. Miles must be above 0 and under 5,000; the places it found are shown as text, up to 80 characters. Estimates never saved are removed after a day. The list, approvals and readers' pages never carry the line.
- **Limits:** 30 estimates an hour for each person ("You have used this hour's estimates. Type the miles, or wait.") and 300 a day for the workspace ("The map's limit for today is reached. Type the miles."), counted only when a call is really made. The service's host is fixed and redirects are refused.
- **The map picture** comes from OpenFreeMap (free, business use allowed, no account or key; drawn with MapLibre, a new web dependency loaded only with the map). The person's browser asks it for the pieces of map on screen every time a Route card or the dialog's map opens, so it gets the browser's IP address, the workspace's web address (never the page), the area and zoom, and the time; never a name, load or driver. The route line comes from our API. When it doesn't load: "The map can't be shown right now. The miles are not affected." Its credit shows under the map.
- **Kept:** the miles, "Estimated by map" and the places. Its terms let us keep results with credit: "© openrouteservice by HeiGIT | Data from OpenStreetMap" shows beside every estimate.
- **It is an estimate:** the usual truck route, not the road the driver took. The service promises neither accuracy nor being up. Miles are typed as before when it doesn't answer in 10 seconds, isn't set up, or can't find a place.
- **Set-up:** the user makes the free account; the key is a server-only host setting (`OPENROUTESERVICE_API_KEY`), its own for staging and production, sent in a header and never in the address. Its address is `https://api.heigit.org` (its older one was closed in 2026). Logs hold a failure code only, never places or the answer. The demo answers fixed miles and calls nothing.
- **Before slice 5 is built:** with the free key and no code, compare it with 10 trips the user knows (about an hour). Confirm there that its truck setting works in the US, that place look-ups take the key in a header too, how many look-ups a day the free plan gives, and that the plan covers a company's own use. If the miles are off, slice 5 isn't built and miles stay typed **(decision 16)**. **Skipped by the user (Dec 29, 2026, "Build without them"):** no trip from a real rate confirmation was compared, so how good the miles are is learned on real recoveries; watch the first ones. With the free key it was checked that the truck setting and the place look-ups work in the US, that both take the key in a header, that the free plan gives 3,000 look-ups a day (100 a minute) beside its 2,000 routes (40 a minute), and that its terms allow a company's use.
- HERE was the first choice (Dec 28), but its standard plan excludes routes for vehicles, people or cargo, and keeps results only about 30 days. Google's paid routes may not be kept.

### A carrier found by the broker
The manager chooses **The broker found a carrier** instead of a driver of ours: the carrier's name, its price, when it is expected, and a phone (optional).
- **The broker pays it, not us.** Its price is what the broker takes from the load's price. The dialog's button is "Save carrier", the card is titled "Carrier", and the history says "The broker gave the load to Granite Haul, $1,600.00". It counts in the check like a recovery driver's pay, and what is saved against pay by miles goes to the first driver as in rule 3. Copy amounts says "Granite Haul: $1,600.00, paid by the broker. Nothing to pay." The dialog says not to add it as a rate cut too.
- No checks for hold, CDL, hours or another recovery, no empty miles, no percent and no Driver told. It can't be chosen under Who pays or get the broker's added money.
- **It can't be used to get round those checks:** a name that is one of our MCs (from slice 8 also a current driver) is refused, and a tick says "This isn't one of our drivers or MCs". The tick is kept in the history, with who and when.
- "Carrier stopped too" and "Carrier didn't go" work as for a driver, and the page says "carrier" wherever it would say "driver".
- **Readers** see the broker's and the carrier's names, never the carrier's phone or price.

### Refused, and why
The same words on the page and from the API. A refusal shows inside the open dialog and says what to do next.
| When | What the person sees |
|---|---|
| A typed driver looks like a record (slice 8) | "This looks like a driver in the workspace: Jo Kim, Truck 207, Lakeside Carriers. If it is the same person, choose their record, so holds and licenses are checked." |
| The driver is on hold (a driver with a record, slice 8) | "Jo Kim is on hold. Ask Safety, or choose another driver." (never why) |
| A driver without a CDL would take over a semi (a driver with a record, slice 8) | "Pat Vale can't drive Truck 112. It is a semi, and Pat has no CDL. Choose another driver." |
| Taking over a truck that is out of service (a truck with a record, slice 8) | "Truck 112 is out of service. Ask Safety, or have the driver bring their own truck." |
| The driver is the one who stopped, isn't cleared, or left (a driver with a record, slice 8) | not offered |
| The driver is busy on another recovery (a driver with a record, slice 8; a typed driver gets the Busy warning) | "Drew Patel is already on LR-0013. Choose another driver." |
| Giving the load without the ticks | under each tick, and tied to it for screen readers: "Ask Jo about driving hours, then tick this."; for another MC or truck, "Ask the broker, then tick this."; when the manager says the truck is a truck owner's, "Ask the owner, then tick this." (the tick reads "The truck's owner agreed") |
| Giving the load, or The broker found a carrier, before the price and miles are in | "Add the price and miles first." Add a driver you asked doesn't need them, and then leaves out the pay by miles |
| The same load number and MC on an open recovery | a warning, not a refusal: "This load may already be reported: LR-0014. It has the same load number and MC. Open it and add what you know as a note, or send this one if it is another load." |
| Approving while something is missing | the button stays; pressed, focus moves to the Amounts card's list, which names each missing thing with a link to its field, and "—" for amounts that can't be worked out: the load number, price, miles, miles that don't add up (unless the load wasn't delivered), a moved line's reason, money that goes to nobody (the broker's, or for miles nobody drove) |
| Approving while the broker hasn't answered | asks first: approve without it, or wait |
| Approving before the load is delivered or marked as not delivered | the button isn't there; 409 |
| Someone changed it meanwhile | 409, "This changed since you opened it. Reload the page and try again." |
| A place the map can't find | "We couldn't find Lincon, NE. Check the spelling, or type the miles." |
| A place that isn't a city and state, or a ZIP | as that field's own message: "Type a city and state, or a ZIP. Like Lincoln, NE. Leave out streets and names of places." |
| The map's route is far from the whole trip | a warning, not a refusal: "The map's route is 1,600 miles, but you typed 1,000. Check the places and the miles." |
| A carrier's name is one of our MCs | "Lakeside Carriers is one of our MCs. Choose Add a driver you asked, and add its driver." From slice 8 also a current driver: "Jo Kim is one of our drivers. Choose Add a driver you asked." |
| The map service doesn't answer, or isn't set up | "Miles can't be estimated right now. Type them. Save as usual." |
| A truck number, trailer number or phone in the wrong form | that field's own message; nothing is saved or sent |
| More than 20 reports in an hour from one person | "You have sent many reports. Call a recovery manager." Checked after the form's own checks |
| No file storage | "Receipts can't be added yet: file storage isn't set up. Ask an administrator." Everything else works |

**Two people at once:** every change to the state, drivers, miles, price, costs, broker's money or the recovery manager locks the recovery, checks the version the page showed, and moves it. Notes don't move it; Driver told checks its approval instead. Giving the load also locks the driver before the checks.
- **Receipts and the Claims row** come from someone with no current version, so they lock the recovery and check a condition instead: the state allows it, the caps are counted under the lock, no claim is linked yet. They still move the version and give it back.
- **Receipts are added and cleared on a saved cost,** from the Amounts card, never inside the unsaved Edit amounts form. The file is made and stored before the short transaction; a file with no row is left to the sweeper.

**After an action:** focus goes to the page title and the new state is announced. When a form is refused, focus goes to the first field to fix. A refusal with no field (changed meanwhile, a busy driver, can't be put back) shows above the dialog's buttons, with focus on it. Leaving Edit amounts with unsaved changes asks first. Its bar with the result and Save is the claim's save bar, clear of Co-driver's button.

**Phones** keep every card and action. In one column, Call first and Recovery driver come before What happened; on Finished, Driver told comes first. Call is a link 44px high that shows the number, in Call first, Recovery driver, the first driver's row and Drivers asked.

### Accidents, claims and Safety
- **A recovery gets the load to the receiver. A claim deals with the damage and the insurer.** An accident often needs both, linked, so nothing is typed twice.
- **Each amount has one home:** a rate cut for damage goes on the claim; one for a late or undelivered load goes on the recovery. The recovery shows the claim's rate cut and driver charge beside its own, so the driver isn't charged twice.
- An accident here shows on Claims as "1 accident has no claim yet". Start claim fills in the driver, truck, load number, day and place. "Link an open claim" offers the open claims of the same MC, each naming its driver and truck (from slice 8, for a driver with a record, that driver's own). A wrong link is removed by the claims roles, with a reason. "No claim needed" asks why. One claim has at most one recovery that isn't Not needed, and one recovery one claim. Both modules lock the recovery first, then the claim.
- **Until slice 7** the claim's number is an optional field in Edit details for an accident. The page shows it with "Check the claim's rate cut and driver charge before adding one here." Slice 7 turns it into the link **(decision 15)**.
- Starting a claim for an accident sends Safety its usual accident alert. The recovery itself sends Safety nothing.
- What Start claim copies becomes part of the claim and follows the claim's rules, Claude's included.
- Safety's own accident and inspection records stay as they are. A recovery never changes who drives which truck: Dispatch does that as today.

### Kept, removed, and never sent
- **Kept:** the driver, truck, trailer, load number, broker's name, places, the route line, due time, miles, drivers asked and their answers, amounts, what the broker was asked and answered, receipts and history. A recovery is the company's record of who was paid and charged, so a typed driver's details are kept with it, as a claim keeps its typed driver; Clear removes what shouldn't be there **(decision 17)**.
- **Remove** on a cost or a driver asked hides it and keeps who, when and the amount.
- **Clear** removes for good, with a reason, a note, a receipt, any typed reason (why a cost was moved, why it was put back, reopened or not needed, what a driver said) an Other cost's name and who agreed at the broker **(decision 21)**, also inside approvals; the amounts never change. It then says "Note cleared by Riley Stone". Once an approval names what is cleared, the approval keeps who added it, a receipt's pages, size and hash, who cleared it and why, and only the GM, an administrator or a recovery manager other than the one who approved can clear it. Every Clear is refused while the linked claim is on hold or in suit.
- **When Keeping records deletes the file of a driver who has a record (slice 8),** history and approvals point to the driver's row here and never store the name, so it becomes "A former driver" everywhere. A driver's row here is emptied, never deleted, and nothing is deleted with it. Emptying it also empties `emptyEstimateId`, `milesEstimateId` and `fromPlace`, and deletes that recovery's estimates holding the places removed. A carrier's phone goes with the first driver's file; its name and price stay, as a company's. For a recovery driver or a driver only asked, their own row is emptied and the typed text about them goes, nothing else. For the first driver, the recovery's typed reasons, notes, places and receipts go too, approvals' included. The amounts always stay. A linked claim on hold holds the first driver's deletion. An amount owed doesn't.
- **Asked not to be typed or uploaded:** medical details, bank or card numbers, broker papers. The reason is one word from a list ("Health or family").
- **Never sent** to Claude or any outside service except the Telegram messages and the checked places above, which go to openrouteservice for an estimate. What OpenFreeMap sees is under the third-party services: the area looked at, and the browser's internet address, the workspace's web address and the time. It isn't added to Co-driver.
- **Receipts:** a PDF or photos (JPEG, metadata removed, saved as one PDF), 4.4 MB, up to 5 for a cost and 20 costs for a recovery, in their own private folder that the file sweeper knows. Each open is recorded (who, when, viewed or downloaded), as company documents do, and limited per person, as on claims.

### Messages and alerts
To the recovery group (a new group purpose, linked by an administrator like the others):
- **Reported** (or started directly): "New load recovery LR-0014. Lincoln, NE. Delivery due Dec 29, 8:00 AM, receiver's time."
- **Delivered:** "LR-0014: the load was delivered." **Not delivered:** "LR-0014: the load was not delivered."

The number, city, state and due time only: never a name, the truck, the exact place, the reason, amounts or phones. A truck number points to one driver for anyone who knows the fleet; it is one press away, on the recovery's page **(decision 4)**. "City and state" is its own field on the report; "Exact place" stays inside. The outbox holds only the recovery's id and the kind. This group has its own reply when it is linked (the usual one promises "never who it's about"), and the group should hold recovery managers only: the workspace can't see who is in a Telegram group.

**Decided when sent, not when queued.** Each kind checks it is still true: a report isn't sent once the recovery is Not needed, and Delivered or Not delivered isn't sent once it was put back. A send that fails because the bot was removed, or the group unlinked, queues the recovery managers' own messages in the same step.

While no group is linked, or the bot was removed from it, recovery managers get them in Telegram instead. No email, and no bell notice: the report's form says "Recovery managers are told in Telegram. In an emergency, call them." With no group and no recovery manager on Telegram, nobody is messaged **(decision 18)**. The GM gets nothing by message.

**The Load recovery group can never have IT help or claim reports,** so nothing written in it is kept or sent to Claude. Linking sets help off. Settings › Help requests leaves the group out and refuses turning it on. Tags of IT and IT keyword reading take a list of allowed purposes, not "every group but IT's". Claims reading skips a chat linked as this group, by hand or by its title, and linking turns it off. Link codes for this purpose are refused until slice 4. One test posts a tag of IT, an IT word and a claim word there and expects nothing kept.

### Migration and rollback
Additive, one migration per slice that needs one. Tables: recoveries; their drivers (first, recovery and asked, with when each became busy and free); costs; receipts; approvals; history. A unique index on the driver of a busy row stops double booking; a clash answers "already on LR-…", never 500. A carrier is a row with its name and no driver, and a typed driver is a row with the typed details and no driver. The database refuses a row with a driver and either of those, but allows neither, because Keeping records empties a driver later; the unique index covers only busy rows with a driver.

Slice 1 creates its CHECKs with every state, kind of driver row and kind of event, so no later slice alters one. A column a later slice adds to an earlier table is nullable with no default.

Rollbacks refuse while anything of theirs exists:
- **Slice 1 (1a and 1b):** a recovery; anyone with the role, turned-off accounts too; a recovery group, linked or not; a link code for one; a saved alert route; rows of the message kinds in either outbox. The role's enum value stays, as with earlier roles.
- **Later slices:** any row in the tables that slice added, any value in the columns it added, and any row of a kind, state or event it introduced in an earlier table (slice 2's asked, recovery and carrier rows; a cleared receipt in slice 6). The rollback test asserts each refusal.

Each slice that points at drivers, trucks or dispatchers adds that to Keeping records in the same slice, or the nightly job stops. Slice 1 points at the first driver's dispatcher: when that dispatcher's record is deleted the link empties, and it says "A former dispatcher".

### During the deploy
- **Slice 5a goes out with slices 1 to 4** (or its web only once /api/health answers with the new commit): its pages need what its API adds.
The API goes first. All ten slices go out together (decision 22). Don't deploy them around the start of a Monday (US day): an older API still running then would stop Keeping records' weekly run at the new link to dispatchers, until the next Monday. An older API answers 404, so the page and the Report button hide. The message kinds and their words ship in slice 1b but are first queued in slice 4, and both go out in one deploy, so give nobody the Recovery manager role and link no Load recovery group until /api/health answers with the new commit and the older API has stopped. With neither, no message is queued, so an older API has none to send blank. A load reported before then alerts nobody: once the role is given, open the list and start any that are New. The release list carries that note. Until slice 4, the role can't be given and nobody has a menu item: until then the API itself refuses creating or changing an account to this role (400, with a test), since the web's list alone wouldn't stop it.

### Live demo
A Recovery manager in the role switcher; one recovery in each state; one with a second recovery driver; one where the first driver owes; one approved again; one accident linked to a claim; typed drivers throughout, and one carrier found by the broker. The map is a still drawing, so nothing reaches the network. The demo answers fixed numbers for its drawn records and calculates nothing.

### What the workspace can't do here
- It doesn't know where drivers are or who is free: Samsara and DataTruck aren't connected. The manager calls, and types how far each driver is; the list then sorts by it.
- It doesn't know hours of service, or the load's price and whole miles. They are typed. The miles driven are estimated from places, not taken from the truck.

### Not included
Load management, broker contacts and rates outside a recovery (the broker's name is only a word typed here); writing to the broker (the manager calls or emails them as today); paying anyone, payroll and following what a driver owes; bringing back the truck or the driver; booking tickets or tows; importing the old spreadsheet; messages to drivers; live truck positions on the map; reports; the Claims row and linking a claim; searching drivers' records and their checks. Each needs its own approval.

### Slices
Staff see nothing until slice 4. A card or button that belongs to a later slice is absent until then, not shown and refused: the estimate, Edit amounts, the percent and More money from the broker come with 3a; Estimate miles with 5a; the Route card with 5b; receipts with 6.
- **1a.** The role (the API refuses giving it until slice 4), the tables with every field the three messages read, the list, New load recovery, the page, typed drivers with the place, truck and phone checks, typed names masked for Claude, Edit details, notes and history (3 days). Built Dec 28, 2026. New load recovery was built as its own page (a window over the list, as drawn, since Dec 30, 2026), and leaves out the load's price and the whole trip's miles until 2a, where they can be seen and changed.
- **1b.** The group purpose, which can never have IT help or claim reports, and the message kinds with their words (1–2 days). Built Dec 29, 2026. A new recovery's message is also left out once the load is delivered or not delivered, and recovery managers get their own after five failed tries too. Admin › Telegram shows the group and its alert from slice 4.
- **2a.** Price and miles (typed), drivers asked, giving the load, Mark as delivered and Mark as not delivered (3 days). Built Dec 29, 2026. Edit on the recovery driver is in it too. What the company keeps, costs and Edit amounts wait for 3a, so the price and miles can’t be changed once the load has ended until then.
- **2b.** A second stop, the first driver going on, a carrier found by the broker, Put back (2–3 days). Built Dec 29, 2026. Another stop puts everyone who was asked back to Waiting. The group sentence in Put back comes with slice 4, and the map in the stop dialogs with 5a.
- **3a.** The calculation with the examples as its tests, costs and who pays, the percent the company keeps, the broker's money, Edit amounts, also from Finding a driver for the miles and pay of drivers who stopped (3 days). Built Dec 29, 2026. Empty miles are typed as miles and pay per mile, as in Give the load.
- **3b.** Approve, reopen, Copy amounts, Driver told (2–3 days).
- **4.** Reporting, readers' pages and the group messages; the menu item for the GM and administrators, and its number (New plus Amounts to approve). **It opens to staff here** (2–3 days).
- **5a.** Estimate miles as numbers, with its line in AGENTS.md (2–3 days). Built Dec 29, 2026, without comparing the 10 trips (the user's word). The route line is not kept until 5b, so an estimate made before it has none to draw. In Price and miles the button is there while the first driver is the last who stopped; after that Edit amounts measures the last stretch.
- **5b.** The drawn map, with OpenFreeMap's line in AGENTS.md (2–3 days), right after 5a **(decision 16)**. Built Dec 29, 2026. The Route card is there only while the last stop's estimate fits its places: after a stop nobody estimated it goes, as an older line would end elsewhere, and an earlier driver's stretch without an estimate is left out. The Stopped dialogs, Edit amounts and empty miles have no map.
- **6.** Receipts, with their line in AGENTS.md's list of authorized uploads (1–2 days). Built Dec 29, 2026. Added to the approved screens: Costs so far on the estimate, so a receipt can be added before delivery; Download beside each receipt; and Open receipts in History for a cost removed since.

Not in this section any more: the Claims row and linking (its own short sheet after the first month's use), and drivers with records (its own section once Safety has added drivers).

### What was decided (approved by the user, Dec 28, 2026)
The user approved every default below, with the answers written in 4, 14 to 16 and 20.
1. **Company lawyer first.** *Dropped by the user, Dec 30, 2026: no lawyer step before using the amounts, and the reminder is removed from the Amounts card and the Approve dialog.* It was: Taking money from a driver who was sick, out of hours or refused to drive unsafely may break US rules on pay, leases and pressuring drivers. Default: build it as you said, with a reminder on every "Driver can't continue" (at the top of the Amounts card and in the Approve dialog), and don't use the amounts for real until the lawyer agrees.
2. **A recovery driver agrees to less than pay by miles.** Default: the saving goes to the first driver, who also pays any extra; the manager can move it.
3. **A broker's rate cut after an accident.** Default: damage on the claim, lateness or non-delivery on the recovery.
4. **The group message.** Without the truck: the recovery's number, city, state and due time.
5. **While the group isn't linked,** recovery managers get the messages themselves.
6. **Another driver takes a truck owner's truck.** Default: allowed with a tick, "The owner agreed".
7. **Empty miles** start at the load's price per mile, and can be changed.
8. **Dispatch, team leads and Safety** see the recovery but no amounts.
9. **The Claims row:** see 15.
10. **openrouteservice** is a new outside service that gets only cities, states and ZIPs. **OpenFreeMap** gives the map picture and gets the browser's IP address, the workspace's web address, the area looked at and the time, on every open of a map. Nothing goes to Google. Default: use both, with typed miles whenever the service doesn't answer.
11. **When the company keeps a percent, who bears it?** Jo agrees $4,000, the company keeps 35%, Jo gets $2,600. By miles it is $2,500. Default: the first driver pays the extra on the whole $4,000, so Sam gets $1,000 and the company gets $1,400. The other way counts only what Jo really gets: Sam gets $2,400 and the company gets nothing. The percent starts empty and is typed for each recovery driver.
12. **Drivers are typed until Safety adds them.** Default: yes. The other way is to add the drivers first, from a file, in Safety › Drivers › Add existing drivers; then the workspace checks holds and licenses itself.
13. **A typed driver gets a load only after Safety says yes.** *Dropped by the user, Dec 30, 2026: Safety isn't asked. Told first that nothing else catches a hold, a missing license or a truck out of service.* It was: At night, somebody in Safety must answer. Default: no load without it; the GM can't answer instead.

**From the full review (Dec 28).**
14. **Drivers with records.** Taken out: its own section once Safety has added drivers. Until then every driver is typed.
15. **The Claims row and linking.** Taken out: a short sheet after the first month's use. Until then only the typed claim number, with its reminder.
16. **The map. Decided by the user (Dec 28, 2026):** the manager types the places in the workspace and sees the route there, not in a new tab, so the picture (5b) is built right after the miles (5a), not decided later. The 10 known trips were to be compared first, with no code; the user skipped that on Dec 29, 2026 ("Build without them").
17. **A typed driver's details.** Default: kept as the company's record, like a claim's typed driver, with Clear for what shouldn't be there; nothing more to build, and a "Health or family" reason stays beside the name. The other way removes them 3 years after the last approval or change, as a slice of its own with a Keeping records kind and hold; nothing would be due before Dec 2029.
18. **How recovery managers learn of a report.** Default: Telegram only, and the form says so. The other way adds a bell notice for them, a new notice kind.
19. **Times.** Default: the receiver's local time as typed from the rate confirmation, marked "receiver's time", with no "in 17 hours". The other way keeps each person's own time and names the zone in the group message; the reporter then converts the time by hand.
20. **The role's name** is "Recovery manager" everywhere, role lists included (the user, Dec 28, 2026).
21. **Who agreed at the broker** can be cleared in every state, also inside approvals, as an Other cost's name can (the user, Dec 29, 2026).
22. **One release.** All ten slices go out together. Nobody gets the Recovery manager role and no Load recovery group is linked until the new version answers and the older API has stopped (the user, Dec 29, 2026).
