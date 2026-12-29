# Testing section 98, slice 5a (Estimate miles) on staging

**Deployed:** dev at the merge commit; it needs the API (Render, migration 1794060000000) and the web (Vercel).
**Before you start:** `OPENROUTESERVICE_API_KEY` set in the staging API's settings on Render. Do the list for slices 1a to 4 first. Use made-up drivers, loads and brokers, and real cities.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Recovery manager | On a load in Finding a driver, Edit price and miles: $5,000, 1,000 miles, Denver, CO to Chicago, IL, stopped at Lincoln, NE. Press Estimate miles | About 490 driven and 510 left, the three places with their states, and the miles filled in | Computer |
| 2 | Recovery manager | Change the whole trip to 1,100 | The miles driven change by themselves | Computer |
| 3 | Recovery manager | Save | "Estimated by map" with your name and the time under the miles, and the © openrouteservice line | Computer |
| 4 | Recovery manager | Add a driver you asked, now in Omaha, NE, and press Estimate miles | About 55 empty miles | Phone |
| 5 | Recovery manager | Give the load, then Recovery driver stopped too in Des Moines, IA, and press Estimate miles | Only the miles that were left are split; the pay for them follows | Computer |
| 6 | Recovery manager | Edit amounts, Estimate miles, Use these miles | The last driver's miles change, nobody else's | Computer |
| 7 | Recovery manager | A trip you know, with its rate confirmation's miles | The split is close to what you know. Tell me the trip and both numbers | Computer |
| 8 | Dispatch manager | Open the same load | No miles and no estimate | Phone |

**Edge cases from the rules sheet**
- [ ] Stopped at "Lincon, NE" → "We couldn't find Lincon, NE. Check the spelling, or type the miles."
- [ ] Type 600 as the whole trip in step 1 → a warning that the map's route is much longer, and Save still works
- [ ] Change a place after estimating → "The places changed. Estimate again, or type the miles."
- [ ] Type other miles after estimating, and save → "Miles changed by hand"
- [ ] Take the key out of the settings → "Miles can't be estimated right now. Type them. Save as usual."

**Not on staging:** the drawn map (slice 5b) and receipts (slice 6).

**Send back:** the step number and what you saw, one line each.
