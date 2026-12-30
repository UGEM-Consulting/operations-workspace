# Section 99 slice 5, Extensions, Company and Not in the workspace: review

Range 873013ed..fff34f96, Dec 30, 2026. Reviewers: engineer, architect, database, privacy, tests, ux, accessibility, wording; then the judge. Database and privacy found nothing.

**Verdict:** no Blockers, 7 Should fix, 10 Later. Every Should fix is fixed, and most of the Later ones.

1. S99-5-1 missing-state (Should fix; accessibility, ux): Google’s tiles landed on a list still filtered to Not in the workspace. Now: fixed.
2. S99-5-2 missing-state (Should fix; ux): Searching a former worker’s name said nothing matches. Now: fixed (also someone who moved).
3. S99-5-3 wording (Should fix; wording): An account closed here on a move was badged Not in the workspace. Now: fixed (Closed here, still enabled or active).
4. S99-5-4 wording (Should fix; wording): A former worker’s search title contradicted its text and the sheet. Now: fixed.
5. S99-5-5 duplicated-rule (Should fix; architect, engineer, tests, database): A handed-over number could show a closed account’s extension over IT’s setup. Now: fixed.
6. S99-5-6 test-gap (Should fix; tests): The no-count assertion couldn’t fail and the home rows weren’t asked. Now: fixed.
7. S99-5-7 test-gap (Should fix; tests): A load board account’s and a leaver’s own user’s company were untested. Now: fixed.
8. S99-5-8 test-gap (Later; tests): The demo test passed without companies, places or outside. Now: fixed.
9. S99-5-9 duplicated-rule (Later; architect, engineer): An MC with the main company’s name would be listed twice. Now: fixed.
10. S99-5-10 accessibility (Later; accessibility): Show all was 32px high on phones on both compare pages. Now: fixed.
11. S99-5-11 test-gap (Later; tests): Smaller cases untested: the nobody tile, In all companies, extension search, a marked RingCentral row, the one MC with their email, the main company’s Google. Now: fixed but the last two.
12. S99-5-12 missing-state (Later; engineer): A number nobody has in two RingCentral accounts is in neither the card nor the search. Now: accepted: the compare page lists it; in the sheet.
13. S99-5-13 demo-gap (Later; ux): The demo’s (202) 555-0166 wasn’t under Bluebird. Now: fixed.
14. S99-5-14 wording (Later; wording): A search result marked as known didn’t say so. Now: fixed.
15. S99-5-15 wording (Later; wording): The RingCentral area doc still said Nobody here. Now: fixed.
16. S99-5-16 missing-state (Later; ux): The compare pages’ breadcrumb loses the chosen company. Now: later: the browser’s Back keeps it.
17. S99-5-17 scope-value (Later; architect): Split accounts-register.tsx. Now: later: when slice 6 starts.

Dropped: focus after RingCentral's show all (the page already handles it); the date of an old read in a search answer (it is above the lists); the search judged on the open tab only (true whatever another tab holds; in the sheet).

## Pass 2 (fff34f96..51448f39)
Tests (with architect and engineer) and ux (with accessibility and wording): every finding is fixed and no caller broke. Two new points, both fixed: the new extension test also passed with the old code (Should fix; now shown to fail on it), and a screen reader heard a former worker's result without "still active in Google" (Later).
