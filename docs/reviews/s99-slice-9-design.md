# Section 99 slice 9, Mark as known for a replaced account: design review (Dec 30, 2026)

Rules sheet: docs/workflow/sheets/section-99-register-says.md, item 9. Screens: 5 RegisterKnown*Screen (docs/register-says/pages110.cjs). Nothing is built.

- **Reviewers:** UX, accessibility, wording, architect, database and security, then one judge.
- **How it ran:** the author fixed the reviewers' findings before the judge, so the judge checked the findings and the fixes in one pass. The judge's own six points (1 and 18 to 22) were fixed afterwards by the author; no reviewer looked at those again.
- **No Blockers, 13 Should fix and 9 Later.** All are fixed except number 17.
- Screens looked at in 1920, 1366 and 390px, and two of them in dark.

## Findings
1. S99-9-1 A mark was said to outlast an open setup or move, but the clean-up would have deleted it (Should fix; missing-state; judge): fixed.
2. S99-9-2 An ended Google mark was only hidden and could come back; its fingerprint held no holder or main email (Should fix; db-integrity; security, architect, database): fixed.
3. S99-9-3 RingCentral’s clean-up would delete marks of the new kind within the hour (Should fix; db-integrity; database): fixed.
4. S99-9-4 What an older web shows and the deploy order weren’t stated (Should fix; deploy-overlap; database): fixed.
5. S99-9-5 Who writes the marks wasn’t said (Should fix; duplicated-rule; architect): fixed.
6. S99-9-6 Not known any more was the row’s visible button (Should fix; design-mismatch; ux): fixed.
7. S99-9-7 A marked row lost its link to the compare page (Should fix; design-mismatch; ux): fixed.
8. S99-9-8 No saved line, focus rule or failure state (Should fix; missing-state; ux, accessibility, wording): fixed.
9. S99-9-9 The icon said not read and the badge said off, for an account read as on (Should fix; design-mismatch; ux): fixed.
10. S99-9-10 One mark worded three ways (Should fix; wording; wording): fixed.
11. S99-9-11 The window didn’t cover drivers calling, or say where the row stays (Should fix; wording; wording): fixed.
12. S99-9-12 The refusal didn’t say what to do next (Should fix; wording; wording): fixed.
13. S99-9-13 The compare pages’ help text became untrue (Should fix; wording; wording): fixed.
14. S99-9-14 A typed reason could be lost on closing (Later; missing-state; ux): fixed.
15. S99-9-15 The window’s text wasn’t linked to it; "accounts marked as known" wasn’t true of every mark (Later; accessibility; accessibility, wording): fixed.
16. S99-9-16 Two RingCentral accounts, one shared window, a hash that fits the column, the other endings (Later; db-integrity; architect, database): fixed.
17. S99-9-17 Nothing lists the marked replaced accounts (Later; missing-state; ux): the user’s choice.
18. S99-9-18 The phone window was drawn small, the sheet says full height (Later; design-mismatch; judge): fixed.
19. S99-9-19 Google’s mark takes no lock today, the sheet said it does (Later; db-integrity; judge): fixed.
20. S99-9-20 Approved screens still showed the old mark sentence and "differences" (Later; wording; judge): fixed.
21. S99-9-21 An email marked twice would count as 2 emails (Later; wording; judge): fixed.
22. S99-9-22 The last case on the states screen was cut off (Later; design-mismatch; judge): fixed.

## Proposed test
One table over every way an account stops being replaced, against whether its mark stays, in both services.

## Left for the user
Should Needs attention say that some replaced accounts are marked as known? A: no, as drawn. B: one grey line that opens their tab. Recommended: A, because a mark means nobody has to act; B can be added later.
