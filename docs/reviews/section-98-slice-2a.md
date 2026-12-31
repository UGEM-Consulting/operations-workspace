# Section 98 slice 2a, Load recovery: review

Dec 29, 2026. Range 6b01aae5..0b6d51c9 (price and miles, drivers asked, giving the load, delivered and not delivered). Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** All nine Should fix items are fixed in the commit "Section 98 slice 2a: fixes from the review".

## Should fix (all fixed)
1. **Safety's answer stayed when the truck changed** (ux, engineer). The person and the ticks start again when the truck or how the driver takes the load changes. Driving hours stay: they are about the driver.
2. **Not delivered could save the pay for earlier miles** (ux, engineer). The worked-out pay goes as soon as the miles change, and an empty pay is asked for.
3. **"Answer changed" for any save** (wording, engineer, privacy). Nothing changed writes nothing; a corrected detail is said as what it is, a replaced name too.
4. **Busy warnings in Amounts to approve** (engineer). None there: its drivers are free. The same-load warning stays.
5. **One recovery warned about twice** (engineer). One line for each recovery.
6. **Lost focus after cancelling from a driver's menu** (accessibility). It goes back to that menu.
7. **Nine routes missing from route-roles.json** (security). Added; the difference is only these nine for the three roles.
8. **Tests that couldn't fail** (tests): older versions of the three drivers asked changes, archived and accounts-only MCs, the group's messages.
9. **Untested refusals** (tests): the broker for another truck alone, Delivered before anyone has the load, another driver asked after the load is given, an SSN in the reason.

## Later
Fixed with the rest: four wordings, a delivery time still to come, errors another field puts right, trucks compared one way ("a7" is "A7"), Safety's people in one place, the area doc on amounts in the history, LR-0011 in the demo, dialogs keep the version they opened with, on-time delivery tested, all seven forms in the shared table.

Open, for slice 2b:
- Correcting the stopped truck's number in Edit details doesn't change it on a recovery driver who drives that truck, and nothing says so.
- Tick cases in the shared form table; one version of the busy check request and of the errors beside fields.

## Dropped
- Radio and tick rows under 40px on phones: shared components from before this change, already a proposed check.
- The Not needed rule written twice: already open from slice 1a, and no difference until 2b adds carriers.
- A 2a page with an API that has only 1a and 1b: can't happen, since they ship together.

## Pass 2 (Dec 29)
All seven reviewers who raised a finding checked the fixes: every one is fixed and nothing else broke. Two wordings in Mark as not delivered were new, and are fixed: the pay hint said "By miles", which means something else beside Pay by miles, and the miles hint didn’t say it was what was agreed.
