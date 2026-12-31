# Section 98 slice 5a, Estimate miles: review

Dec 29, 2026. Range 4fce281e..c0511ccc (openrouteservice, the split of the miles, where miles come from, the button in four dialogs). Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** Security found nothing. All fifteen are fixed in the commit “Section 98 slice 5a: fixes from the review”.

Before the review, one real call found that the service calls “Denver, CO” a guess and puts Kaneohe before Honolulu; both are handled and tested.

## Should fix (all fixed)
1. **A late map answer overwrote what was typed meanwhile** (engineer). `useEstimate` reads the form again: other places, nothing is filled in; miles typed meanwhile stay.
2. **Price and miles refused Save as “still being split” when nothing was asked** (ux, engineer). Try again beside the field, the whole trip compared as a number, and a price that can't be read is what is said.
3. **A first driver's unknown miles counted as 0 at a second stop** (engineer). Fixed differently from the advice to refuse: with no miles typed before, the stretch is measured from the origin, so “in all” is right.
4. **“Estimated by map” or “Typed” on miles that weren't** (engineer, database, wording, ux). `settleMiles` also looks at earlier drivers and runs after Put back; an estimate typed over is always “Miles changed by hand”.
5. **The API guessed another stop from the places** (architect). The dialog says so (`about: 'STOP'`).
6. **Edit amounts asked the map again instead of splitting the kept miles** (ux). Its dialog opens already split.
7. **Edit amounts' hint stayed “Estimated by map” after an earlier driver's miles changed** (wording).
8. **Advice to add a place where it can't be added** (wording). It names what is missing and where, or says to type the miles.
9. **0 miles read as “no truck route”** (wording, database). Its own words.
10. **The map's own total was called the rate confirmation's** (wording). “Of the 1,010 miles of the whole trip”; noted in the sheet, as the approved screen's words changed.
11. **A place's error wasn't on its field, and focus was lost** (accessibility, wording).
12. **Miles filled in by the map closed without the Discard question** (ux, accessibility).
13. **A refusal for the day spent one of the person's 30** (engineer, tests).
14. **Rules whose tests couldn't fail or were missing** (tests): redirects, the whole address, no key, an approval, the hourly clean-up, the production host, too far and odd names.
15. **LR-0013's second stop contradicted its page in the demo** (ux). Each load on the way has its own split and pay, checked by a test.

## Later
Fixed with the rest: where an unsaved stop begins is in one place; Reload after a 409 from Estimate miles; the clean-up looks only at the same recovery; the deploy note; AGENTS.md and the client say what the check can't tell; slice 8 also empties the estimates' places; staging step 7; the “Use these miles” sentence; the button's name starts with its words; tests for a first driver who delivers and for the demo's estimates.

Open: Save pressed during “Estimating…” drops the answer; “too old” repeats until a reload (Save then says the miles are still being worked out; typing or estimating again gets out of it); Edit amounts asks the map before its form can be read; “today” is 24 hours from the first use; “Miles changed by hand” can stay on the map's number after Put back; one short spoken status; `startMiles` and `beforeMiles` are sent and not used.

## Dropped
“Changed by hand” with the saver's name when only the trip changed (that save made the change); history when only the source changes (the page shows it); a refused key only in the log (nothing more is asked for).

## Second pass (c0511ccc..288518fc)
The seven reviewers who raised a Should fix checked their own findings: all fifteen are fixed. Two new Should fixes, both fixed with tests in the commit “Section 98 slice 5a: fixes from the second pass”:
1. **Price and miles refused every save after a place was corrected** (engineer, ux). The old estimate stayed behind the miles as “changed by hand”, and the page went on naming it. The API now gives the page an estimate only while it is of the places saved.
2. **“Estimated by map” stayed on earlier drivers when the first driver drove the rest** and the whole trip was corrected in Edit amounts (database, engineer).

Later, all fixed in the same commit: Reload keeps its reason while someone types, and is there when Edit amounts' first split is refused; the failed split is said to a screen reader; in Finding a driver the advice names the card “What to offer”.
