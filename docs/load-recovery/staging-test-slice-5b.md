# Testing section 98, slice 5b (the route on a map) on staging

**Deployed:** dev at the merge commit; it needs the API (Render, migration 1794070000000) and the web (Vercel).
**Before you start:** the key from slice 5a's list set on Render. Use made-up drivers, loads and brokers, and real cities.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Recovery manager | On a load in Finding a driver, open Edit price and miles | An empty map of the country and "Press Estimate miles to see the route here." | Computer |
| 2 | Recovery manager | Denver, CO to Chicago, IL, stopped at Lincoln, NE. Press Estimate miles | The road on the map: driven as a full line, left dashed, the three places named, the miles under it | Computer |
| 3 | Recovery manager | Type other miles driven | The list under the map follows; the map stays | Computer |
| 4 | Recovery manager | Save | A Route card on the load's page, "Miles estimated by map" or "Miles changed by hand" | Computer |
| 5 | Recovery manager | On the card: +, -, Show whole route; the wheel; Ctrl and the wheel; Tab to it and the arrow keys | The buttons work; the wheel alone scrolls the page | Computer |
| 6 | Recovery manager | Open the same load on a phone; one finger, then two | One finger scrolls the page, two move the map | Phone |
| 7 | Recovery manager | Change the theme with the button at the top | The map changes with it | Computer |
| 8 | Recovery manager | Give the load, then Recovery driver stopped too in Des Moines, IA, with Estimate miles | Two lines, each driver named in the list | Computer |
| 9 | Dispatch manager | Open the same load | No map and no miles | Phone |

**Edge cases from the rules sheet**
- [ ] A load whose miles were estimated before this slice → no Route card until you estimate again
- [ ] A second stop saved without Estimate miles → the Route card goes
- [ ] Change a place in Price and miles after estimating → the route goes, and the map asks you to estimate again
- [ ] The first driver drives on after another driver stopped, and stops again with Estimate miles → their last stretch is drawn, and the list says their miles "in all"
- [ ] In the browser's developer tools block tiles.openfreemap.org, reload the load's page and open Edit price and miles → "The map can't be shown right now. The miles are not affected." within 15 seconds, the list is still there, and Save works
- [ ] Open a load in a background tab and look at it a minute later → the map is there
- [ ] Zoom in on the Route card, then add a note → the map stays where you left it
- [ ] Load delivered → no Route card

**Not on staging:** receipts (slice 6).

**Send back:** the step number and what you saw, one line each.
