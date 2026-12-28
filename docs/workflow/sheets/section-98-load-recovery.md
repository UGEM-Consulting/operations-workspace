## Section 98: Load recovery

**Status:** drawn Dec 28, 2026, for approval. Nothing is built. Screens: Design System section 98 (LoadRecovery*Screen, source docs/load-recovery/pages109.cjs). Design review: docs/reviews/section-98-load-recovery-design.md. It replaces the October drawing (RecoveryCaseScreen, flows section 7), which had Finance approving and drivers sorted by live distance; neither exists.

**Why:** when a driver can't deliver a load, a recovery manager finds another driver, agrees their pay and works out what is left for the first driver, today in a spreadsheet. The user asked for one place that follows the load and drafts the amounts for the manager to change and approve.

**The name:** "Load recovery" everywhere, numbered LR-0001. Never "Recovery" alone: that word is already used for sign-in recovery codes and for the database.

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
- **From their spreadsheet:** the company can keep a percent of a recovery driver's agreed pay ("$4000-35%"). "$0" for a first driver means the costs used up their pay. Sometimes the broker finds another carrier, and its price comes out of the load's pay. The recovery driver picks the load up where the first driver stopped. Drivers of another of our MCs often take the load.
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
- **Team leads:** one rule for the driver picker, the report, the list, the page and notes: the first driver's dispatcher when it was reported is in a team they lead now. A driver with no dispatcher is out of scope. Outside it is 404, before "already reported" is said. The recovery driver's lead doesn't see it.
- **Readers' pages** (Dispatch, team leads, Safety) are built by the API from a fixed list of fields and history events: no amounts, offers, receipts, typed reasons, or what the broker was asked and answered. They see the broker's name. Dispatch and team leads see "Driver can't continue", never why; Safety sees the reason from the list.
- **Notes:** a recovery manager's, the GM's or an administrator's note is only for them, unless they tick "Dispatch, team leads and Safety can see this". Notes by those who report are seen by everyone who sees the recovery. The Note under What happened is always seen by them, and its field says so to whoever types it.
- **The emergency administrator** is refused by the service on every read, file and change (the guard only stops its changes), with a test. No menu item.
- Two-step verification is required for recovery managers. They land on Load recovery.

**Where it shows**
| Role | Menu | Report a stopped load |
|---|---|---|
| Recovery manager | Load recovery. The number counts New and Amounts to approve | New load recovery, on the list |
| GM, administrators | Dispatch › Load recovery, the same number | the same |
| Dispatch managers | Dispatch › Load recovery, no number | on the list (from slice 8 also in a driver's menu on Drivers) |
| Team leads | My team › Load recovery, no number | on the list (from slice 8 also in a driver's menu on Drivers) |
| Safety | Safety › Load recovery, no number | on the list (from slice 8 also in the menu of the driver's page) |

Nothing is added to dashboards or Needs you.

### Drivers are typed first
Safety hasn't added the drivers yet, so the first driver and every recovery driver are **typed**. This is all that is built until slice 8.
- **Typed:** name, truck number, truck type (semi or pickup), MC (from the list), phone, and for the first driver the dispatcher (from the list) and trailer. Typing never adds a driver to Safety's or Dispatch's lists.
- **Dispatcher** is required for team leads, who are offered only their teams' dispatchers, and optional for everyone else. With no dispatcher, no team lead sees the recovery.
- **Phone** is optional on the report, so it isn't held up. Without one, the page says "No phone given" with "Add phone".
- **The control is a person asking Safety.** The workspace can't see holds, licenses or a truck out of service for a typed driver. A typed driver gets a load only with who in Safety was asked, and the tick "Safety says Jo can drive this truck". The same is asked when the first driver continues and when a recovery driver changes truck. All are kept in the history.
- **Busy:** the same name, phone or truck number on a recovery that still keeps its driver busy shows a warning with a link, not a refusal, because two people can share a name. Only recovery managers, the GM and administrators see it; a report by anyone else is always sent and they see the warning on it. The same load number says "already reported"; a team lead who can't open that recovery reads "This load may already be reported. Ask a recovery manager.", with no number.
- **Link an open claim** offers the open claims of the same MC. Start claim copies the typed name and truck, which claims already accept.
- **Removed as a driver's file is:** 3 years after the recovery was finished or marked as not needed, and only while Keeping records deletes. For a typed first driver the reasons, notes, places, route and receipts go too; for a recovery driver or one only asked, their own row and the text about them. A linked claim on hold holds it. The amounts stay, and it says "A former driver".

**When drivers have records (slice 8, which must be live before Safety adds the drivers):**
- The driver field searches the records first and still lets you type someone who isn't there.
- Choosing a record fills everything in and runs the workspace's own checks: hold, CDL, truck out of service, busy. These replace the Safety question. Wherever this sheet names a refusal for those, it is about drivers with a record.
- **A typed driver who looks like a record** (name, phone or truck number) asks to choose it. To go on, the manager ticks "This is another person", kept in the history, and the Safety question stays. The match can miss a misspelled name, so the Safety question is the control, not the match.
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
2. **Every driver gets** their pay, minus the percent the company keeps, minus the costs they pay, plus the broker's money given to them. The first driver's pay is by miles; a recovery driver's is what was agreed plus their empty miles. Below zero it says "Owes", for any driver.
3. **Extra pay** is a recovery driver's agreed pay minus their pay by miles. It is a cost line with one payer. When they agree to less, the line is "Saved on Jo Kim's pay" and goes to the first driver, unless the manager moves it **(default, confirm)**.
   **Company keeps, %** is optional, empty to begin with, and only on a recovery driver's agreed pay, never on empty miles. Extra pay is still worked out from the whole agreed pay. What the company keeps counts as money the company gets. The form shows it at once: "Company keeps $1,400.00. Jo Kim gets $2,600.00, plus empty miles." When a driver stopped, the percent is taken from the part they are paid **(decision 11)**.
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
| Jo agreed $4,000 for 500 miles, and the company keeps 35% ($1,400). No other costs | gets $1,000 | gets $2,600 | gets $1,400 | 1,000 + 2,600 = 5,000 − 1,400 |
| The same, but Jo stopped after 200 miles ($1,600 of the agreed pay, less 35%) and Drew drove 300 for $1,500 | gets $1,900 | gets $1,040, and Drew $1,500 | gets $560 | 1,900 + 1,040 + 1,500 = 5,000 − 560 |
| The broker found a carrier for $1,600; no other costs | gets $3,400 | the broker pays the carrier $1,600 | $0 | 3,400 + 1,600 = 5,000 |
| Nobody took over, the broker takes only $1,000 off, and the $1,500 left goes to the company | gets $2,500 | – | gets $1,500 | 2,500 + 1,000 cut = 5,000 − 1,500 |
| Nobody took over, the broker pays nothing | $0 | – | $0 | 0 + 5,000 cut = 5,000 |
| Jo drove 200 miles for $1,200, nobody finished, the broker pays nothing | owes $1,200 | gets $1,200 | $0 | −1,200 + 1,200 + 5,000 cut = 5,000 |

- **A second recovery driver:** the first one's agreed pay becomes the part for the miles they drove (the manager can change it), and the miles left are split again.
- **Approving moves no money.** Whoever pays the drivers does it as today, from Copy amounts.
- **Each approval is numbered and its amounts never change.** It holds the price, miles, every line with its payer and reason, the broker's money, the receipts it was based on, the results, who approved and when. After Reopen the page shows the old amount, the new one and the difference for each person, and the list says "Approved again" to those who see amounts.
- **Driver told** (when and how) and **Disputes it** belong to one approval, as on a claim's driver charge. A new approval starts at "Not told yet".
- **Copy amounts** is only on a Finished recovery, not on a draft or while reopened. It copies the recovery and load number, each person's amount, the costs with who pays them, who approved and when. Never reasons, notes or phones.

### Miles from the map
The manager types the load's price and the whole trip's miles from the rate confirmation. **Estimate miles** fills in the rest from three places: origin, stopped at, and delivers to.
1. The API asks openrouteservice (HeiGIT, a German nonprofit; OpenStreetMap data; free up to 2,000 routes a day) for the truck route from the origin to the stop, and from the stop to the delivery.
2. **The rate confirmation's miles stay the whole trip.** The map only splits them: miles driven = whole trip × the map's driven miles ÷ (its driven + left miles), to a whole mile. The rest is miles left, so the pay always adds up. With no whole trip typed, the map's total is offered. A route of 0 miles is refused.
   **The route is drawn on a map** in the Price and miles dialog, and in a Route card on the recovery's page from Finding a driver to On the way: driven as a full line, left as a dashed one, with the three places named. It can be zoomed and moved. It shows after an estimate; without one there is no map. When a number is changed by hand the route stays, its legend shows the saved miles, and it says "Miles changed by hand". The route line is kept with the estimate, so opening the page asks openrouteservice nothing, and it is removed with the places. On a touch screen one finger scrolls the page and two move the map; with a mouse the wheel scrolls the page and Ctrl + wheel zooms. The arrow keys move it, and "Show whole route" puts it back. Recovery managers, the GM and administrators see it, Dispatch, team leads and Safety don't. After a second stop each driver's stretch is named on the map and in the list under it, not told apart by colour alone.
3. The dialog shows the places it found, the map's own miles and the split. When the map's total and the whole trip differ by more than 10%, it says so: a place or a number is probably wrong. Nothing is saved until the manager presses Save, and every number can be changed. The page says "Estimated by map" or "Typed", with who and when.
4. **The map's miles are kept, so a new whole trip splits them again.** Changing a place marks the estimate out of date: "The places changed. Estimate again, or type the miles." It can't be saved as "Estimated by map" until then.
5. **Later stops split only the last stretch.** When a recovery driver stops too, or the first driver stops again, the map measures from the previous stop to the new one and on to the delivery, and splits only the miles that were left. Earlier drivers' miles never change. Both dialogs have the same button.
6. **On Edit amounts** Estimate miles opens the same dialog for the last stretch, and changes the form only on "Use these miles".
7. **Empty miles:** the same button beside "Where are they now?" on a driver asked. It shows the place found and the miles.
8. **Open map** opens Google Maps in a new tab with the three places: an ordinary link, no Google account or contract, to look at the route. Its miles can differ, as it uses car routes.

- **Only a city and state, or a ZIP, can be sent.** The API accepts "City, ST" (one comma, no digits, a real state) or a 5-digit ZIP and refuses anything else before calling. So a street, a hospital or a truck stop never leaves the workspace. The same check covers City and state on the report, which goes to the Telegram group. Never sent: the exact place, a name, a truck, the load number, the broker or an amount. openrouteservice's terms allow no personal data.
- **The map picture** comes from OpenFreeMap (free, business use allowed, no account or key; drawn with MapLibre, a new web dependency loaded only with the map). The person's browser asks it for the pieces of map on screen, so it can tell which area is looked at and the browser's address, never a name, load or driver. The route line comes from our API. When it doesn't load: "The map can't be shown right now. The miles are not affected." Its credit shows under the map.
- **Google** gets the three places only when someone presses Open map, from their own browser, where they may be signed in to Google. The link holds only the checked places.
- **Kept:** the miles, "Estimated by map" and the places. Its terms let us keep results with credit: "© openrouteservice by HeiGIT | Data from OpenStreetMap" shows beside every estimate.
- **It is an estimate:** the usual truck route, not the road the driver took. The service promises neither accuracy nor being up. Miles are typed as before when it doesn't answer in 10 seconds, isn't set up, or can't find a place.
- **Set-up:** the user makes the free account; the key is a server-only host setting (ROUTING_API_KEY), its own for staging and production, sent in a header and never in the address. Logs hold a failure code only, never places or the answer. 30 estimates an hour for each person. The demo answers fixed miles and calls nothing.
- **Before staff rely on it:** compare it with 10 trips the user knows. Confirm there that its truck setting works in the US.
- HERE was the first choice (Dec 28), but its standard plan excludes routes for vehicles, people or cargo, and keeps results only about 30 days. Google's paid routes may not be kept.

### A carrier found by the broker
The manager chooses **The broker found a carrier** instead of a driver of ours: the carrier's name, its price, when it is expected, and a phone (optional).
- **The broker pays it, not us.** Its price is what the broker takes from the load's pay. It counts in the check like a recovery driver's pay, and what is saved against pay by miles goes to the first driver as in rule 3. Copy amounts says "Granite Haul: $1,600.00, paid by the broker. Nothing to pay." The dialog says not to add it as a rate cut too.
- No checks for hold, CDL, hours or another recovery, no empty miles, no percent and no Driver told. It can't be chosen under Who pays or get the broker's added money.
- **It can't be used to get round those checks:** a name that is one of our MCs (from slice 8 also a current driver) is refused, and a tick says "This isn't one of our drivers or MCs".
- "Carrier stopped too" and "Carrier didn't go" work as for a driver, and the page says "carrier" wherever it would say "driver".
- **Readers** see the broker's and the carrier's names, never the carrier's phone or price.

### Refused, and why
The same words on the page and from the API. A refusal shows inside the open dialog and says what to do next.
| When | What the person sees |
|---|---|
| Giving the load to a typed driver without asking Safety | under the tick: "Ask Safety if Jo can drive this truck, then tick this." |
| A typed driver looks like a record (slice 8) | "Jo Kim is in the workspace. Choose their record, so holds and licenses are checked." |
| The driver is on hold | "Jo Kim is on hold. Ask Safety, or choose another driver." (never why) |
| A driver without a CDL would take over a semi | "Pat Vale can't drive Truck 112. It is a semi, and Pat has no CDL. Choose another driver." |
| Taking over a truck that is out of service | "Truck 112 is out of service. Ask Safety, or have the driver bring their own truck." |
| The driver is the one who stopped, isn't cleared, or left | not offered |
| The driver is busy on another recovery | "Drew Patel is already on LR-0013. Choose another driver." |
| Giving the load without the ticks | under each tick: "Ask Jo about driving hours, then tick this."; for another MC or truck, "Ask the broker, then tick this."; for a truck owner's truck, "Ask the owner, then tick this." |
| The first driver is already on an open recovery | "This load is already reported: LR-0014. Open it and add what you know as a note." |
| Approving while something is missing | the Amounts card lists each missing thing with a link to its field, and "—" for amounts that can't be worked out: the load number, price, miles, miles that don't add up, a moved line's reason, money left that goes to nobody (the broker's, or miles nobody drove) |
| Approving while the broker hasn't answered | asks first: approve without it, or wait |
| Approving before the load is delivered or marked as not delivered | the button isn't there; 409 |
| Someone changed it meanwhile | 409, "This changed since you opened it. Reload the page and try again." |
| A place the map can't find | "We couldn't find Lincon, NE. Check the spelling, or type the miles." |
| A place that isn't a city and state, or a ZIP | "Type a city and state, like Lincoln, NE, or a ZIP." |
| The map's route is far from the whole trip | a warning, not a refusal: "The map's route is 1,600 miles, but you typed 1,000. Check the places and the miles." |
| A carrier's name is one of our drivers or MCs | "Jo Kim is one of our drivers. Choose Add a driver you asked." |
| The map service doesn't answer, or isn't set up | "Miles can't be estimated right now. Type them, or use Open map." |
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
- **Kept:** the driver, truck, trailer, load number, broker's name, places, due time, miles, drivers asked and their answers, amounts, what the broker was asked and answered, receipts and history. They are never deleted from here, like claims.
- **Remove** on a cost or a driver asked hides it and keeps who, when and the amount. A receipt or a note's text that shouldn't be there (medical, a card number) can be cleared for good with a reason, even after approval; it then says "Note cleared by Riley Stone". Clearing a receipt is refused while the linked claim is on hold.
- **When Keeping records deletes a driver's file,** history and approvals point to the driver's row here and never store the name, so it becomes "A former driver" everywhere. A carrier's phone goes with the first driver's file; its name and price stay, as a company's. For a recovery driver or a driver only asked, their own row and the typed text about them go, nothing else. For the first driver, the recovery's typed reasons, notes, places and receipts go too, approvals' included. The amounts always stay. A linked claim on hold holds the first driver's deletion. An amount owed doesn't.
- **Asked not to be typed or uploaded:** medical details, bank or card numbers, broker papers. The reason is one word from a list ("Health or family").
- **Never sent** to Claude or any outside service except the Telegram messages and the checked places above: to openrouteservice for an estimate, and to Google Maps when someone presses Open map. OpenFreeMap sees only which area of the map is looked at. It isn't added to Co-driver.
- **Receipts:** a PDF or photos (JPEG, metadata removed, saved as one PDF), 4.4 MB, up to 5 for a cost and 20 costs for a recovery, in their own private folder that the file sweeper knows. Opening is recorded and limited per person, as on claims.

### Messages and alerts
To the recovery group (a new group purpose, linked by an administrator like the others):
- **Reported** (or started directly): "New load recovery LR-0014. Truck 112, Lincoln, NE. Delivery due Dec 29, 8:00 AM."
- **Delivered:** "LR-0014: the load was delivered." **Not delivered:** "LR-0014: the load was not delivered."

Truck, city and state only: never a name, the exact place, the reason, amounts or phones. This keeps the workspace's rule that department groups get no names **(default, confirm)**. "City and state" is its own field on the report; "Exact place" stays inside. The outbox holds only the recovery's id and the kind. A recovery ended as Not needed before the message went is skipped.

While no group is linked, or the bot was removed from it, recovery managers get them in Telegram instead **(default, confirm)**. No email. The GM gets nothing by message. The group is linked with IT help off and its purpose is left out of IT keyword reading, so nothing written in it is kept or sent to Claude.

### Migration and rollback
Additive, one migration per slice that needs one. Tables: recoveries; their drivers (first, recovery and asked, with when each became busy and free); costs; receipts; approvals; history. A unique index on the driver of a busy row stops double booking; a clash answers "already on LR-…", never 500. A carrier is a row with its name and no driver, and a typed driver is a row with the typed details and no driver. The database refuses a row with a driver and either of those, but allows neither, because Keeping records empties a driver later; the unique index covers only busy rows with a driver.

Rollbacks refuse while anything of theirs exists:
- **Slice 1:** a recovery; anyone with the role, turned-off accounts too; a recovery group, linked or not; a link code for one; a saved alert route; rows of the message kinds in either outbox. The role's enum value stays, as with earlier roles.
- **Later slices:** any row in the tables and columns that slice added.

Each slice that points at drivers, trucks or dispatchers adds that to Keeping records in the same slice, or the nightly job stops. Slice 1 points at the first driver's dispatcher: when that dispatcher's record is deleted the link empties, and it says "A former dispatcher".

### During the deploy
The API goes first. An older API answers 404, so the page and the Report button hide. The message kinds and their words ship in slice 1 but are first queued in slice 4, so an API that doesn't know them is long gone; slice 4 must not reach production in the same deploy as slice 1. The role can't be given and nobody has a menu item until slice 4.

### Live demo
A Recovery manager in the role switcher; one recovery in each state; one with a second recovery driver; one where the first driver owes; one approved again; one accident linked to a claim; typed drivers throughout, and one carrier found by the broker. The map is a still drawing, so nothing reaches the network.

### What the workspace can't do here
- It doesn't know where drivers are or who is free: Samsara and DataTruck aren't connected. The manager calls, and types how far each driver is; the list then sorts by it.
- It doesn't know hours of service, or the load's price and whole miles. They are typed. The miles driven are estimated from places, not taken from the truck.

### Not included
Load management, broker contacts and rates outside a recovery (the broker's name is only a word typed here); writing to the broker (the manager calls or emails them as today); paying anyone, payroll and following what a driver owes; bringing back the truck or the driver; booking tickets or tows; importing the old spreadsheet; messages to drivers; live truck positions on the map; reports. Each needs its own approval.

### Slices
Staff see nothing until slice 4.
1. The role, the list, the page, typed drivers, states, notes and history; the message kinds and their words (3 days).
2. Price and miles, drivers asked, giving the load, a second driver, the first driver going on, a carrier found by the broker. Miles are typed (3 days).
3. The amounts: costs and who pays, the percent the company keeps, the broker's money, approve, reopen, copy, driver told (3 days).
4. Reporting, readers' pages and the group messages. **It opens to staff here** (2–3 days).
5. Miles from the map and the map itself, with their line in AGENTS.md (2–3 days). It can come before slice 4 if the user wants it from the first day.
6. Receipts, with their line in AGENTS.md's list of authorized uploads (1–2 days).
7. The Claims row and linking (2 days). Default: after the first month's use; until then the claim's number is typed on the recovery.
8. Drivers with records: searching them, the workspace's checks, Choose their record, the driver's menu and Safety card (3 days). **It must be live before Safety adds the drivers**, so it moves up if they start sooner.

### Decisions for the user, with the suggested default
1. **Company lawyer first.** Taking money from a driver who was sick, out of hours or refused to drive unsafely may break US rules on pay, leases and pressuring drivers. Default: build it as you said, with a reminder on every "Driver can't continue", and don't use the amounts for real until the lawyer agrees **(default, confirm)**.
2. **A recovery driver agrees to less than pay by miles.** Default: the saving goes to the first driver, who also pays any extra; the manager can move it **(default, confirm)**.
3. **A broker's rate cut after an accident.** Default: damage on the claim, lateness or non-delivery on the recovery **(default, confirm)**.
4. **The group message.** Default: truck, city and state, no driver names **(default, confirm)**.
5. **While the group isn't linked,** recovery managers get the messages themselves **(default, confirm)**.
6. **Another driver takes a truck owner's truck.** Default: allowed with a tick, "The owner agreed" **(default, confirm)**.
7. **Empty miles** start at the load's price per mile, and can be changed **(default, confirm)**.
8. **Dispatch, team leads and Safety** see the recovery but no amounts **(default, confirm)**.
9. **The Claims row** (slice 7). Default: after the first month's use **(default, confirm)**.
10. **openrouteservice** is a new outside service that gets only cities, states and ZIPs. **OpenFreeMap** gives the map picture and sees which area is looked at. **Open map** sends the same places to Google when pressed. Default: use all three, with typed miles whenever the service doesn't answer **(default, confirm)**.
11. **When the company keeps a percent, who bears it?** Jo agrees $4,000, the company keeps 35%, Jo gets $2,600. By miles it is $2,500. Default: the first driver pays the extra on the whole $4,000, so Sam gets $1,000 and the company gets $1,400. The other way counts only what Jo really gets: Sam gets $2,400 and the company gets nothing **(default, confirm)**. The percent starts empty and is typed for each recovery.
12. **Drivers are typed until Safety adds them.** Default: yes. The other way is to add the drivers first, from a file, in Safety › Drivers › Add existing drivers; then the workspace checks holds and licenses itself **(default, confirm)**.
13. **A typed driver gets a load only after Safety says yes.** At night, somebody in Safety must answer. Default: no load without it; the GM can't answer instead **(default, confirm)**.
