# Section 99 slice 4, the home page: review

Range 6742ce6d..c8795008, Dec 30, 2026. Reviewers: engineer (with the architect's angle), tests, ux (with accessibility and wording). No separate judge: the findings didn't overlap or disagree.

**Verdict:** no Blockers, 3 Should fix, 4 Later. All fixed but the last.

1. S99-4-1 missing-state (Should fix): A home row focused its list without scrolling there itself, so with a loading screen it could land off screen. Now: fixed.
2. S99-4-2 test-gap (Should fix): RingCentral’s home count had no test for marked as known or for checks turned off. Now: fixed.
3. S99-4-3 test-gap (Should fix): The older API’s fallback had no test. Now: fixed.
4. S99-4-4 deploy-overlap (Later): Any failure, not only an older API, asked a second slow route. Now: fixed.
5. S99-4-5 wording (Later): Still on counted accounts marked as known without saying so, unlike the home row. Now: fixed.
6. S99-4-6 test-gap (Later): Google on an open removal wasn’t tested in the home count. Now: fixed.
7. S99-4-7 test-gap (Later): The order and colour of Needs you’s rows have no automated test. Now: later: needsYouRows is in a page file the web’s tests can’t load.

## Pass 2 (c8795008..fb2ef4db)
Engineer and tests: every finding is fixed, nothing new broke. One Later, fixed: the "marked as known" words were tested for a leaver's own user only, now for an email too.
