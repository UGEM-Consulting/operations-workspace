# Section 88 slice 2, Around it: code review (Dec 23, 2026)

Range 8aa9b175..3cec9e0a. All nine reviewers, then the judge. Should fix 1 to 13 are fixed in the commit "Section 88 slice 2: fixes from the review", with Later 7 to 11.

VERDICT: Ready to merge after the Should fix items. No Blockers. Everything was checked by reading 3cec9e0a; nothing was run.

BLOCKERS
None.

SHOULD FIX
1. [missing-state] A leaver's old closed account is blamed for someone else's live user (engineer): `it/accounts-register.ts:114,150-155`, `ringcentral-compare.ts:118-152`, `google.service.ts` compare()
   - **Problem:** closed accounts now go through the compares' first loop, which skips the "only while the user is still theirs" check at `ringcentral-compare.ts:173-174`.
   - **Scenario:** Blake left. The number closed years ago is now frontdesk@'s. The row changes from "Nobody here" to "Left, still enabled", naming Blake, so IT may disable a live user. In Google, the same happens when the closed address is now another person's alias.
   - **Fix:** in both compares, skip rows that exist only because of CLOSED_THERE, before `recorded.add`, so `closedElsewhere` handles them as before. Extend the frontdesk test with Blake as LEFT. (CONFIRMED)
2. [missing-state] The request's button can close an email the person still uses (security): `account-requests.ts:42-52`
   - **Problem:** `emailKeepers` leaves out the request's own person, and `checkEmailFree` skips their own records.
   - **Scenario:** their main email is also recorded as an account at another company, and a manager asks to close the duplicate. Or a move records the same address as the new email. The button suspends a working mailbox.
   - **Fix:** in `emailToClose`, refuse when the address is their main email (CLOSE), or is `newCompanyEmail` or an open account of theirs (MOVE). Test for 409 with no writes. (CONFIRMED)
3. [missing-state] The Google line and button stay stale after Update or Refresh (engineer, ux): `web/features/it/accounts.tsx:62,78`
   - **Scenario:** IT marks Close the email Completed while another task is open. "Active in Google" and "Suspend in Google" stay, and pressing the button gives a 409.
   - **Fix:** call `router.refresh()` after every successful update and in `refresh()`, as `removal.tsx:114,129` does. (CONFIRMED)
4. [missing-state] Opening a closed account again during a notice makes no removal (engineer, architect, database): `company-accounts.service.ts:85`
   - **Scenario:** a support on notice has only a Closed account, and it is set back to Active. No removal opens and IT isn't told.
   - **Fix:** pass `this.alerts` and dispatch the result after the commit, as `add` does. Test it, including that IT's alert is queued. (CONFIRMED)
5. [missing-state] Undo leaving ignores a number IT already turned off beside an email that isn't closed (engineer): `other-emails.ts:189`, `closedOtherEmails:176`
   - **Scenario:** the email is kept and the RingCentral step is done, then the leaving is undone. The page shows the number as Active, and nobody is told it is dead. The sheet asks for the split here too.
   - **Fix:** with `onlyClosed`, still split off a number that is off, and name it in "Doesn't come back by itself". (CONFIRMED)
6. [audit-accuracy, new type] History names the wrong person for a close (privacy): `other-emails.ts:206`, `history.ts:268`
   - **Scenario:** Taylor archives on Monday and manager Morgan undoes the leaving on Wednesday. History says Morgan closed the account on Monday.
   - **Fix:** return the actor's id with `done` and save it as `closedBy`. Assert it. (CONFIRMED)
7. [missing-state] No button and no reason, while the note names a button (ux, wording): `google-actions.ts:250-257`, `accounts.tsx:113`
   - **Scenario:** the company's checks are on but its buttons are off. The page shows "Active in Google" and no button, yet says "Only the Google button changes an account". The note is also wrong beside a refusal, a Delete or a finished task.
   - **Fix:** show that note only when `offers.close` exists. Return the by-hand reason the removal's rows already give. (CONFIRMED)
8. [wording] Undo and Rehire tell IT to do something IT can't (wording, ux): `web/features/dispatch/bring-back.tsx:59-60`
   - **Problem:** IT specialists have no Dispatchers page (`policy.ts`), so they can't "open it again on their page". The approved screen and sheet have the same mistake.
   - **Fix:** "IT can restore it in …'s Admin console. Then an administrator opens it again on their page." Correct the screen, sheet and google.md too. (CONFIRMED)
9. [wording] "Google refused the change" when Google wasn't asked (wording): `other-emails.tsx` groupLine
   - **Scenario:** the leaver manages the group, so the workspace stopped before trying. IT looks for a permission problem that isn't there.
   - **Fix:** "Still in {group}: the workspace couldn't remove {first}. Remove {first} from the group in …'s Admin console." (CONFIRMED)
10. [accessibility] Focus is lost and nothing is announced after a successful close on a request (accessibility): `google/actions.tsx:87,90,168-170`
    - **Problem:** the focus move runs only with `others`, and a clean success leaves no note.
    - **Fix:** focus the task's Update button after the redraw, and say the result in an always-mounted status line. (CONFIRMED)
11. [accessibility] The open dialog and its error vanish after a 409 (accessibility): `google/actions.tsx:90,92,171`
    - **Scenario:** a colleague starts using the email, IT confirms, and the 409 shows. The refresh then turns the offer into a refusal, and the dialog disappears mid-read. The same happens if the task was completed meanwhile.
    - **Fix:** keep the dialog until it is closed, then focus Update. (CONFIRMED)
12. [role-scope] The emergency administrator is offered "Check Google now", which answers 403 (engineer): `it/tasks/accounts/[id]/page.tsx`, `accounts.tsx:93`
    - **Fix:** pass `emergency` and hide the button, as the other three checklists do. (CONFIRMED)
13. [test-gap] New branches never run (tests): `other-company-emails.integration.spec.ts`. Add:
    - a MOVE request: offered, closed, main email changed, forwarding;
    - a request done in part, then Try again;
    - Undo with a number still on, and with `number: true`;
    - a group refusal before Google is tried (they manage the group). (CONFIRMED)

LATER
1. [test-gap] (tests) View only never gets `keptBy`; alerts from the file import; alias, Delete, buttons off and the hourly limit on the request route; old finished removals in the register; drop `expect(harbor).toBeTruthy()` and assert the group step and entry.
2. [missing-state] (engineer, database) "Kept for" from sharing without a hand-over never ends while that person works here, because nothing ends an OWNER_LEFT row. The spec reaches KEPT_OPEN with an SQL change the app can't make (line 565). Closing the account on the page is the way out. Correct the comment and record the limit.
3. [missing-state] (ux, wording) KEPT_OPEN gives no next step, and its only button is Record as company mailbox. Section 87's sheet already allows Record as closed there.
4. [duplicated-rule] (architect, database) `keptAccounts` repeats the "record counts" rule in SQL and runs the keeper queries once per kept email.
5. [duplicated-rule] (architect) `removalOnNotice` and `correctRemoval` are two copies; closing and splitting an account is written in three modules.
6. [role-scope] (security, database) A late removal names whoever recorded the notice as manager and actor, even if deactivated.
7. [deploy-overlap] (database) OTHER_EMAIL_GROUP has no `key`, so an older web shows "undefined". The sheet promises "Google Workspace". One line; worth adding to the fixes commit.
8. [scope-value] (architect, privacy) dispatch-accounts.md needs a pointer to google.md. The sheet's "Messages and alerts: None" omits the on-notice removal's alert.
9. [accessibility] (accessibility) The request's Google button is 32px high on phones.
10. [wording] (wording) "no open Close the email task" has no next step; "step" should be "task" in two dialog lines; the group address gets a capital letter; "Ask them first, then close it by hand" doesn't cover a yes.
11. [missing-state] (architect) An account with only a number stays Active on the page after its number is turned off. This is outside the sheet's words; note it in google.md.
12. [missing-state] (tests) If the group test lapses between page load and press, the entry has no group and the row says nothing after a reload.

DROPPED
- engineer unsure 1 (handed over and has a seat): stays Active with both reasons shown; fits the sheet.
- engineer unsure 2 (group entry after an address change): needs three rare events together, and a known read clears it.
- architect unsure 1 and ux unsure (a move closing an email a seat uses): the sheet says refused while a seat uses it; by hand still works.
- database unsure 2 (no `requestId` index): small table, no measured problem.
- tests unsure 2 (lock order): consistent in the code; the proposed lock-order helper covers it.
- wording unsure (raw codes in Activity): already in the Later list from slice 1.

## Fix check (Dec 23, 2026)

Engineer, security (with privacy's finding), tests, UX, accessibility and wording checked d9ccedc8: every kept finding is fixed. One new Should fix: a request said "Already suspended. Record it with Update to finish." when Delete was chosen or a forwarding rule was still to set. Fixed in the next commit, with three small Later items (an open move's new email, older finished removals, two missing assertions). Focus after a request that closes behind an open dialog stays on the Later list.

The judge's verdict on 1537096d: ready to merge, no Blocker and no Should fix; its one Later item (say who still needs a suspended email when Delete was asked) is fixed too. Then dev was merged in (section 87 slice 2): Record as closed refuses an account whose email IT kept open for someone.
