# Section 98 slice 6, receipts: review

Dec 29, 2026. Range 6b7b4e05..fffb8a2e. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility and wording, then the judge.

**Verdict: ready to merge after the Should fix items. No Blockers.** Database found nothing. All six are fixed in the commit “Section 98 slice 6: fixes from the review”.

## Should fix (all fixed)
1. **Receipts opened and downloaded through raw links** (security, ux, accessibility). The web server passes on only inline file names, so Download replaced the page. A receipt opens in the shared document window, and company documents' Download button is shared (features/documents/download-button.tsx): a refusal is said in words.
2. **A receipt was renamed when its cost's kind changed,** also inside an approval (engineer). The kind is kept on the receipt's row.
3. **An add saved without its answer lost its file** (engineer). The file goes only when there is no row.
4. **Clear dropped a chosen file without a word** (ux, engineer, accessibility). Clear can't be pressed while a file is chosen, and the dialog says why.
5. **The hints named the wrong card and left out bank numbers and broker papers** (wording, privacy).
6. **Storage failures, Reopen, Not needed and the limits had no test** (tests).

Found while checking the fixes: **Escape in the document window also closed the dialog under it** (React passes a cancel up through a portal), on driver documents too. The shared window now stops it.

## Later
Fixed with the rest: receipts are numbered within a recovery and kind, so two tows have different names; one rule for when costs can change (`requireCostsOpen`, store.ts), so a refusal says the same everywhere; closing an approval's receipts goes back to the approval; the amount in the link's label; two sentences; the area doc says that refusing Clear during a claim's hold comes with linking; the administrator and older-API tests; a taller file button on phones.

Open: the dialog closes after each receipt; a team lead's page isn't in the “nothing about receipts” check; other upload forms check PDF or photos by hand, and the file response helper is copied into five modules.

## Dropped
Slice 6 released alone after 3b (the slices go out together); whether the bucket keeps deleted files (a set-up question for every file); an unreadable file counted against the limit (deliberate, as elsewhere).

## Pass 2 (fffb8a2e..34ff713e)
Engineer, security, UX, accessibility, wording, privacy and tests: every Should fix is fixed. One new Should fix, found by three of them and fixed: **a refused download was said in a toast, which lies under the open dialog.** The dialog says it itself now. Two Later notes went into the area doc and the staging list: saving from the document window counts as the open already recorded. No Blocker, so no third pass.

## Afterwards: who agreed at the broker can be cleared (198ec69a..2808f8a1)
The user's decision of Dec 29, 2026. Engineer, architect, security, privacy, tests and UX (with wording and accessibility); security and engineer found nothing. **No Blockers.** Should fix, all fixed: the page offered Clear name only once there was an approval, and never on a load marked Not needed, which kept the name (privacy), and the API’s own `clearAgreedBy` was false until an approval (found by the new test); no web test that Edit amounts stops asking for a cleared name, and no test of a name only an earlier approval holds (tests). Later, fixed with them: a hint in Edit amounts, Cancel goes back to the approval, truer words for who can't clear it, the readers' check covers a clearing, and the release note says not around the start of a Monday. Left as it is: after a clear, Reopen and a new approval, the newest approval shows no name and no “Name cleared”; the earlier ones and the history do.

Pass 2 (2808f8a1..904fd958): UX, privacy and tests say every one is fixed. One Later, fixed: the readers’ test cleared the name before looking for it, so it couldn’t leak there; it is typed again first.
