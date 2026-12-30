# Section 99, before checks go off or a connection is removed: review

Pass 1, Dec 29, 2026, range 1860ea10..1d90c4b0. Reviewers: engineer, architect, security, tests, ux, accessibility, wording. No separate judge: the findings didn't disagree, and each was checked against the code by the session that built it.

**Verdict: ready after the Should fix items. No Blockers.** Security found only the missing line in the route list.

## Should fix
1. S99-off-1 missing-state: A company line whose leaver’s own RingCentral user is on was counted twice and called closed. Now: fixed; tested by doing it.
2. S99-off-2 role-scope: The list of routes and roles lacked the new route. Now: fixed.
3. S99-off-3 wording: With more than 5 still on, the text pointed only at the lines shown. Now: fixed: points at the register.
4. S99-off-4 wording: A leaver’s own user row didn’t always say which user to disable. Now: fixed.
5. S99-off-5 accessibility: The announced text said an old read’s account is on now, and nothing when only off ones move. Now: fixed.
6. S99-off-6 accessibility: Checking… disabled the focused button and was never announced. Now: fixed; checked in the browser.
7. S99-off-7 accessibility: The link’s target card landed under the sticky header. Now: fixed; checked in the browser.
8. S99-off-8 missing-state: After Cancel, Save changes showed the old or failed answer again. Now: fixed: it reads again; checked in the browser.
9. S99-off-9 test-gap: The route’s roles, addresses and remove or checks were untested. Now: fixed.
10. S99-off-10 test-gap: The main company’s Google was never tested with an account in it. Now: fixed.
11. S99-off-11 test-gap: Confirmed, marked as known and sign-ins were untested in the API. Now: fixed.

## Later
12. S99-off-12 wording: A user IT can’t confirm was said to wait for IT. Now: fixed: until the checks are on again.
13. S99-off-13 missing-state: A second own user was said to leave the register when it stays. Now: fixed.
14. S99-off-14 wording: Remove’s description didn’t say on checklists. Now: fixed.
15. S99-off-15 test-gap: The count of marks on a Google connection was untested. Now: fixed.
16. S99-off-16 scope-value: The register’s sub-points sat under the wrong bullet; the save bar’s doc lacked waiting. Now: fixed.
17. S99-off-17 wording: Two questions in one window lose their own titles; no page has two today. Now: later.
18. S99-off-18 accessibility: A slow answer pushes Remove’s field down on a phone. Now: later.
19. S99-off-19 test-gap: The save bar’s waiting has no automated test. Now: later: on the staging test list.
20. S99-off-20 missing-state: Checks already off, then Remove: accounts last seen on aren’t named. Now: later: told to the user.

Found while checking the fixes in the browser: after Cancel, the second Save changes opened an empty window with another title. Fixed: the bar waits until the new read has started.

## Pass 2 (Dec 30, 1d90c4b0..c1053adf)
Engineer, accessibility, wording, tests and ux: every Should fix is fixed. No Blockers.
21. S99-off-21 wording (Should fix): A screen reader heard that no account is on when the workspace can’t know. Now: fixed.
22. S99-off-22 accessibility (Should fix): After Checking…, an old Saved could be announced again. Now: fixed.
23. S99-off-23 late-response (Later): A window whose question went away could open by itself later. Now: fixed.
24. S99-off-24 test-gap (Later): A second own user under one number is untested. Now: later: needs a person with two company emails.
25. S99-off-25 wording (Later): Two own users of one number read as 1 of these 2 goes. Now: later.
