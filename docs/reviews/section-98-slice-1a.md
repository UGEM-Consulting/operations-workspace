# Section 98 slice 1a, load recovery: code review (Dec 28, 2026)

Rules sheet: [section-98-load-recovery.md](../workflow/sheets/section-98-load-recovery.md). Range reviewed: ba2c7a2c..78efad64. Reviewers: engineer, architect, database, security, privacy, tests, wording, UX and accessibility, then the judge. Page reviewers had screenshots at 1920, 1366 and 390px; sideways overflow was 0px on all of them. Every finding is a row in the [review log](../workflow/review-log.md).

**Verdict:** ready to merge after the Should fix items. No Blockers, 15 Should fix (all fixed) and 12 Later (most fixed too). Security found nothing.

## Should fix, all fixed
1. **Old values over new ones.** Edit details now sends the version it opened with, and nothing on the page can be pressed again until the saved version has arrived.
2. **A half-typed due time** is said beside its field, instead of being dropped or erasing the stored one.
3. **A typed name with a period** reaches Claude's masking list whole.
4. **The form's checks match the API's** (states, names, numbers), with the API's words for a place.
5. **A change someone else made first** offers Reload in place of a Save that would fail again.
6. **Mark as not needed and Clear note** open on their title and read their warning.
7. **Cancelling Mark as not needed** puts the focus on the page's title.
8. **On phones** the call link is 44px high and the small buttons 40px.
9. **The phone list** shows who reported a recovery, or who works on it.
10. **Call first** has Add phone when no phone was given.
11. **Dispatcher** says that their team lead sees the recovery only with a dispatcher.
12. **Edit details' warning** no longer says "start this one".
13. **The busy-driver warning** is announced.
14. **The auth tests** clear their accounts, so another suite can roll back.
15. **An SSN** is tested in every typed text.

## Later, still open
- Warnings in Edit details can appear below the visible part.
- Slice 2a: the API says whether Mark as not needed can be offered; one name comparison and one phone link helper for the whole workspace.
- Before slice 4: ask the user whether Exact place can be cleared once a recovery is over, and run `SELECT initcap('нурбек')` on staging (Cyrillic names are masked only if it answers with a capital; tested here).

## Dropped
- Keeping a replaced driver's name only to mask it: it would keep more personal data than the sheet asks.
- Clearing a Clear reason: not on the sheet's list, and the hint says not to repeat the note.
- Opening the new recovery after someone left the form: the claims form does the same.

## Pass 2 (fix commit 9fb339ba)
The eight reviewers who raised something checked their own findings: all 15 Should fix items are fixed, nothing nearby broke, nothing new. IT's DialogRefusal and this section's Refusal can become one helper when either next changes.
