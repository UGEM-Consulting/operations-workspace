# Section 98 slice 5b, the route on a map: review

Dec 29, 2026. Range a5f4587e..26ed0a50 (the kept route line, the map in Price and miles, the Route card, the demo's still drawing). Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** Privacy found nothing. All eight are fixed in the commit “Section 98 slice 5b: fixes from the review”.

## Should fix (all fixed)
1. **What went wrong with Estimate miles stood under the map, out of sight on a phone** (ux, accessibility). The refusal, “The places changed” and Reload are beside the button; the answer stays under the map.
2. **Every save on the page put a moved map back to the whole route** (engineer). It is drawn again only when a line's points change.
3. **The picture's own city names doubled ours** (ux). Towns are hidden until zoomed in; states stay.
4. **A map opened in a background tab said it can't be shown** (engineer). The 15 seconds count only while the tab is looked at.
5. **A first driver who stopped twice had all their miles beside their last stretch's line** (ux, wording, engineer). The API says so (`inAll`) and the list reads “700 miles in all”.
6. **A carrier's name was cut to its first word, and no name was “A”** (wording). Each stretch has its `kind`; “The carrier” or “A former driver” without a name.
7. **“Press Estimate miles” beside a failed map, or after an estimate without a line** (engineer, database, ux, wording). Its own words, and the credit shows with any estimate.
8. **Two branches of `routeOf` had no test** (tests): only the origin corrected, and the first driver stopping last.

## Later
Fixed with the rest: one rule for miles left (`leftOf`, also without a price); “Loading the map…”; a failed map is announced and keeps focus; map requests held to OpenFreeMap; the theme from next-themes; the page shows the card whenever the API gives a route; an unreadable route tested; the staging list; the sheet's line on what OpenFreeMap sees; the © in the credit.

Open: the detail works out the last stretch twice (two small queries); no Try again after a failed map (reloading the page does it).

## Dropped
MapLibre's own labels instead of `placeNames` (it is tested and works); “Miles changed by hand” for one stretch of two (the price and miles card names each); Google Maps links in two approved screens (decision 16 came later); an unestimated earlier driver left out (the sheet says so).

## Second pass (range 26ed0a50..f04303a5: engineer, UX with accessibility and wording, tests)
All eight are fixed. Two new Should fix, both fixed in the commit that merges dev:
1. **A map that arrived after “can't be shown” took the message away and left an empty box** (engineer). A failure is final, and missing icons no longer count as one. Checked in a browser: a style after 15 seconds, no icons, no list of pieces.
2. **The demo's test didn't know the miles left** (tests), so the web tests failed at f04303a5.
