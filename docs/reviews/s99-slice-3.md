# Section 99 slice 3 (Confirm it's off, Close the record): review

Pass 1, Dec 29, 2026, range f1d8b157..3c40dd43. Reviewers: engineer, architect, database, security, privacy, tests, ux, accessibility, wording; then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** Privacy had no findings.

## Should fix
1. S99-3-1 wording: The window said an account can’t be checked when what the reads say didn’t load. Now: fixed: no Confirm it’s off without that answer.
2. S99-3-2 wording: An own-user row could be confirmed because the number was released. Now: fixed.
3. S99-3-3 duplicated-rule: The save missed that the other half was on, on a row a removal closed or a company mailbox. Now: fixed: worked out inside the save.
4. S99-3-4 wording: A company mailbox or line was worded as someone else’s, or as free to give. Now: fixed.
5. S99-3-5 wording: What to check read as a fact. Now: fixed; the sheet’s sentence changed.
6. S99-3-6 accessibility: A long address in a window’s title couldn’t wrap. Now: fixed in the shared window.
7. S99-3-7 test-gap: "Saves no answer" test couldn’t fail. Now: fixed.
8. S99-3-8 test-gap: recordOnly over HTTP and the mixed save were untested. Now: fixed: 409 and 400 over HTTP, the save in the service suite.
9. S99-3-9 design-mismatch: The approved screen shows a note that record can’t keep. Now: fixed: sheet; the screen is corrected with the checks-off window.

## Later
10. S99-3-10 missing-state: No Close the record on a removal-closed row opened again. Now: fixed.
11. S99-3-11 wording: The other half’s refusal said number, not own user. Now: fixed.
12. S99-3-12 wording: Two refusals didn’t say where to go. Now: fixed; the sheet’s sentences changed.
13. S99-3-13 wording: Close the record named one half of two. Now: fixed.
14. S99-3-14 test-gap: Three refusals untested with recordOnly. Now: fixed.
15. S99-3-15 accessibility: A window’s key warning wasn’t linked to it. Now: fixed for these windows.
16. S99-3-16 scope-value: covered was required, with no end date. Now: fixed: optional; it.md says when to remove it.
17. S99-3-17 test-gap: Demo row and three wordings untested. Now: fixed.
18. S99-3-18 missing-state: A typed note is lost on Cancel (since section 87). Now: later.

## Dropped
- Close the record sent by hand for an account that is someone else's now: only a hand-made request reaches it. The save refuses it anyway since the fixes.

## Pass 2 (range 3c40dd43..262cede1)
Engineer, architect, tests, ux, accessibility and wording, each on its own findings: all fixed, no Blocker. Tests and accessibility had nothing new. The fixes themselves caused two, and one was only partly fixed; all three are fixed since:
19. S99-3-19 Without the reads, Record as company mailbox was the main button of a leaver's row. It is in the menu again.
20. S99-3-20 Close the record said "off already" of a half that is someone else's now. It says whose read it is.
21. S99-3-21 "It isn't enough that this number was released" showed only from the number's row. It shows from the email's too.

Later: S99-3-22, a row a removal closed, whose record was opened again and whose other half can't be checked, has no button. An administrator can close it on the person's page.
