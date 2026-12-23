# Section 88 slice 1: code review (Dec 22, 2026)

Range bdeac42c..8c128292. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording; then the judge. The two approved screens with the flaws in items 11 and 13 (OtherEmailsPartlyScreen "Google answered 503", OtherEmailsAllRecordedScreen "Change …'s password first") are built with the corrected words.

VERDICT: Ready to merge after the Should fix items. All judged by reading code; nothing was run.

BLOCKERS
None. Item 1 comes closest: it needs two shared emails with different users, and Archive can be reversed.

SHOULD FIX
1. [db-integrity] After the last day, a kept email can get an Archive button (engineer) — it/other-emails.ts:56, dispatch/shared-accounts.ts:201-211
   `sharingOnLeft` moves other sharers' rows to the new owner whatever the address, so `emailKeepers` (rows owned by the leaver) misses them. Scenario: Jordan shares the main email, Alex the Lakeside one, and the hand-over goes to Jordan. Once Casey is Left, Alex's mailbox can be archived.
   Fix: when `emailHandedOver(profile, address)`, always add the chosen person, if still here, as keeper; also read open rows for that address owned by them. Test past the last day. (CONFIRMED)
2. [wording] Texts say a shared email closes, but IT keeps it (wording) — it/removal.tsx "Someone else still uses…", it/email-choice.tsx `also`, dispatch/shared-accounts.tsx:113 (found while checking)
   IT reads "they stop working for them too" above a row saying "Keep open", and may close it by hand.
   Fix: leave other-company emails out of the alert; end the `also` line with "unless someone here still uses it"; don't promise closing in "Close it". (CONFIRMED)
3. [missing-state] No removal for a support whose only account is at another company (engineer, ux) — dispatch.service.ts:551, member-profile.tsx:189
   Nobody is asked, IT hears nothing and the mailbox stays open. Older cause, but slice 1 promises this case.
   Fix: count open company accounts in `removes` and `removesAccess`; test it. Also covers ux's sharing-only question when there is such an email. (CONFIRMED)
4. [duplicated-rule] Hand-over still compared by kind in three places (architect, wording) — dispatch.service.ts:232, it/follow-ups.ts:123, member-profile.tsx:548
   With only the Lakeside email handed over, the person's page says the main email is "Kept for Jordan" after it was archived. The leaving dialog offers forwarding and also says there's nothing to forward. The catch-up skips the forwarding follow-up.
   Fix: compare the address in all three; assert the member profile. (CONFIRMED)
5. [missing-state] Record what I did preselects the wrong answer (ux) — it/other-emails.tsx:55
   A row says "Record it as Suspended" or "Nothing to close", but the dialog opens on Archived.
   Fix: start from Google's state when reachable, NOTHING for an alias, no selection for Not in Google. (CONFIRMED)
6. [duplicated-rule] A sharing change at another company erases the main email's result (architect, database) — shared-accounts.ts:229-238, 264
   Main recorded as Archived; Jordan, who was to get the Lakeside email, leaves; `emailDone` becomes null.
   Fix: reopen by kind as now, but clear `emailDone` only when the address is `profile.companyEmail`. (CONFIRMED)
7. [db-integrity] Undo leaving can skip restoring the main email (database) — bring-back.ts:418
   A reopened PENDING step without notes is ignored even when `emailDone` says Archived. Item 6's fix makes this commoner, so do both.
   Fix: `removal.emailDone || await googleClosed(…)`. (CONFIRMED)
8. [accessibility] The main email's button moves no focus and says nothing (ux, accessibility) — google/actions.tsx:104-162
   The sheet asks for both. The button disappears after the refresh, losing focus.
   Fix: with `others`, announce the result and what is left, focus the next open email, else Update; add `role="alert"` to this dialog's error. (CONFIRMED)
9. [missing-state] Stale status line (ux) — it/other-emails.tsx:49, 60, 138
   After the main email is closed it can read "1 email left to record. Everything is recorded."
   Fix: keep only the row's words in state; derive the count from `emailsLeft`; clear once Completed. (CONFIRMED)
10. [accessibility] Focus jumps back to "Sign out and set a new password" (accessibility) — google/actions.tsx:194
   It carries `data-email-next` and comes before the rows, so it always wins.
   Fix: remove the attribute there. (CONFIRMED)
11. [wording] Raw codes, and a false "didn't work" (wording) — it/other-emails.tsx:121
   A timeout shows "Archiving didn't work (Google answered TIMEOUT)", though it may be archived.
   Fix: "Archiving isn't confirmed: Google didn't answer" (TIMEOUT, NETWORK) or "…had a problem" (5XX, BAD_ANSWER); otherwise "Google refused it". (CONFIRMED)
12. [missing-state] Check now says "Google matches." when a company didn't answer (engineer) — google/checks.tsx `googleSummary`
   Fix: name what wasn't reached; "matches" only when everything connected was reached. (CONFIRMED)
13. [wording] "Change …'s password first" stays after it was changed (wording) — it/other-emails.tsx:136
   IT may reset twice, and Jordan's password stops working. The approved screen has the same flaw; note it there.
   Fix: "If you haven't yet, change …'s password. Then mark…". (CONFIRMED)
14. [test-gap] Role snapshot missing both new routes (security, tests) — docs/workflow/route-roles.json
   CI's route-roles suite would fail on the committed range. Already regenerated in the working tree, not committed: four added lines, the two routes under two roles each.
   Fix: commit it. (CONFIRMED)
15. [test-gap] Untested guards on who is protected (tests) — other-company-emails.integration.spec.ts
   Nothing tests an OWN keeper, a press or by-hand close of a handed-over email, sharing ended earlier, or a finished or cancelled removal. Losing one would close a staying person's mailbox with tests green.
   Fix: add these with item 1's test. (CONFIRMED)
16. [demo-gap] The demo test can't fail for the new fields (tests) — demo-records.test.ts, api-schemas.ts:351-355, 605
   `.catch(undefined)` drops malformed rows silently.
   Fix: parse removals …20 and …21 and assert rows, keepers, count and `others`. (CONFIRMED)
17. [db-integrity] A close request's finish takes locks in the other order (database) — account-requests.ts:183-190
   It locks the account, then its event insert needs the person through the foreign key; `lockOtherEmail` does the reverse. A deadlock can lose the record of a Google close. The sheet says this is covered.
   Fix: lock the person first in the CLOSE branch. (PLAUSIBLE; rare)

LATER
1. [stale-version] Two overlapping presses both succeed, though the sheet says the second is told; harm is a repeated sign-out and a duplicate entry. Check `done` under the lock, or correct the sheet (tests). CONFIRMED
2. [missing-state] After NOT_FOUND or ALIAS, Reload can show the saved read for up to 5 minutes (engineer, ux). CONFIRMED
3. [stale-version] A cancelled removal credits an old address's record to the corrected one (engineer). CONFIRMED
4. [accessibility] Focus lost after Reload removes the button, and after Cancel in a dialog opened from ⋯ (accessibility). PLAUSIBLE
5. [wording] "Check now" vs "Check Google now"; "after the last day" for someone already gone; "password changed taken back" (wording). CONFIRMED
6. [privacy-scope] Bring-back sends an unused address against its own comment; those roles already see it (privacy, security). CONFIRMED
7. [test-gap] The shared 30-an-hour limit, a handed-over main email beside an open one, `emailsToClose`, and FAILED, archived and missing rows (tests). CONFIRMED
8. [db-integrity] No `dispatch_events` index on memberId; add with the next migration (database). CONFIRMED
9. [deploy-overlap] google.md should say API first (an older API stores the choice as Suspend when there is no main email) and that closed accounts stay Active until slice 2 (database, architect). CONFIRMED
10. [duplicated-rule] Page repeats `mayCloseShared`; use `mayClose` (architect). CONFIRMED

DROPPED
- accessibility-3: already on the Later list (S88 design); add the radio legend to that row.
- architect-4: tidying, no wrong output.
- engineer unsure (limit spent on refusals): same as every Google action; the sheet keeps it.
- engineer unsure (failed Drive transfer): the gap is real, but transfers are turned off. Recheck if turned on.
- privacy unsure (bare extensions): already on the Later list.
- wording unsure ("Google didn't do it"): existing title, and true for refusals.
- ux and accessibility unsure (leaving screenshots): not a finding; take scrolled 390px and 1366px shots for pass 2.

## After the review
Every Should fix is fixed in "Section 88 slice 1: fixes from the review". From Later, also fixed: 5 (words), 6 (address dropped), 9 (deploy order and the Active note), 10 (mayClose), the tests for the 30-an-hour limit and a handed-over main email (part of 7), and focus after Reload (part of 4). The rest stay in the log.

## Pass 2: the fixes (8c128292..cce37a37)
Seven reviewers checked their own findings; security's one item (14) was checked by tests. No Blocker, so no third pass. No separate judge this time: the session checked each finding in the code and fixed every Should fix, so none was dropped or lowered.

All 17 were confirmed fixed, 2, 8 and 12 with gaps. Fixed after this pass:
- 12: a connection with checks on and buttons off that didn't answer still gave "Google matches."; the main email at an MC's own Google was called "our Google" (engineer).
- 8: focus was lost when the main email was the checklist's last work, when the save failed, and after Delete (ux, accessibility).
- 2: "Close them" beside a kept email said everyone stops; "open again" for an email that never closed (wording).
- The step stayed Completed when only the main email lost its hand-over (architect, database).
- From Later: a kept email lost its keeper when the person chosen left too (engineer, tests); the follow-up test (tests); the keep-open line with no main email (wording); no count on an old page (ux).

Later, in the log: a close request's task locks its request before the person (database); the dialog and Activity still show a raw code for a part that isn't confirmed (wording); a support already on notice who then gets an account at another company has no removal (engineer, for slice 2); the leaving card doesn't name an account with only a number (ux); dropHandOver keeping the main result has no test of its own (tests).
