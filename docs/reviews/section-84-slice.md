# Section 84 slice code review (load board seats in the Business software step), Dec 19, 2026

Range c9f0e2e..19f976e on claude/seats-in-software-step-d76547. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording; judge. Screenshots: live demo at 1920, 1366 and 390 (setup, removal due today, scheduled removal, finished removal, suspend for leave), sideways overflow 0px everywhere. The first set was taken while the demo had stopped and showed a connection error; it was retaken and the reviewers' notes about it were dropped.

**Verdict:** no Blockers; 9 Should fix, fixed in "Section 84 slice: fixes from the review"; 10 Later (in the review log).

## Should fix, and the fix
1. **An earlier leaving counted** (architect, database, engineer): leavingSince took any notice not cancelled, so a rehired person leaving today listed seats from their first leaving and held Completed. Now only a notice after their newest return (member_returns) counts, and "since" is never before that return, the bound Rehire's endedSeats already used.
2. **They're staying after a seat was recorded** (engineer): cancelNotice now counts a SEAT_RECORDED row as IT having started.
3. **Their page for IT** (engineer): the dispatcher page is closed to IT specialists. The API sends canOpenMember (administrators and the GM) with the setup and leave details; IT reads "Change a seat from its account in Lists › Load board accounts" instead of a link.
4. **A seat already ended when they left** (UX, wording): the row says "Seat ended when they left. Their access may still be open."; the dialog says "Already ended on their page. This changes only the record."; the caption says so too.
5. **Timeline** (wording, engineer): SEAT_RECORDED reads "Load board seat ended in DAT · <account>" instead of "Task updated · Undefined".
6. **Status line** (wording): "<account>: recorded. …".
7. **Announcement** (accessibility): the role=status line is in the page from the start (empty), so it is announced when it fills.
8. **No seats** (wording): the step's words drop "including the load board seats below" when there are none.
9. **Tests** (tests): the earlier-leaving 404 on a removal due today, a seat already ended (no second event, endedAt kept), the cancelled 409, sharing that starts and ends mid-removal, a removal finished before the deploy, the finish and seat request races, the shared leaving bound, and They're staying refused.

## Later (review log)
Seat button 32px on phones (the step's own Update is the same); an already-Completed Business software from before the deploy; an imported seat on a removal without the step; two sharers finishing at once; demo for the "not a step" card and empty leave step; restore empty-state words and the GM caption; sharedSignIns still sent; the lock order written twice; the overlap deadlock with the older API.

## Dropped
The first screenshot set (retaken); a brief row lock on another member's seat before the 404 (same roles may change seats); the status line not cleared on Refresh (nitpick); FOR NO KEY UPDATE (codebase-wide).

## Testing section 84 on staging

**Deployed:** dev at the merge commit, once merged (the API on Render, the web on Vercel; staging deploys itself).
**Before you start:** as an administrator, add two fictional dispatchers (Riley Test and Sky Test) and a load board account in Lists › Load board accounts (for example "Test DAT"). Give Riley two seats there: one with riley.test@example.test, one with shared.test@example.test; give Sky a seat with shared.test@example.test. Give Riley a DAT sign-in on their record the older way (Edit recorded details), so it shows as "DAT account not recorded".

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Dispatch manager | Mark Riley as leaving with today as the last day | The removal opens in IT tasks | Computer |
| 2 | IT specialist | Open Riley's removal, Business software | "Load board seats · 3": the own seat with Record ended in DAT, the shared one with "Nothing to do: leave it in DAT for Sky Test", the older sign-in with its button; no separate seats card, no yellow "change its password" alert | Computer |
| 3 | IT specialist | Update on Business software | Status has no Completed; the hint says how many seats are left | Computer |
| 4 | IT specialist | Record ended in DAT on Riley's own seat, confirm | The row reads "Ended in DAT · you · time"; "…: recorded. 1 seat left to record."; focus on the next seat's button; Activity: "Load board seat ended in DAT · Test DAT" | Computer |
| 5 | IT specialist | Record the older sign-in too, then complete every step | The removal finishes; Riley's page shows the seats as ended when they left; Sky keeps theirs | Computer |
| 6 | IT specialist | Open the same removal on a phone | The rows stacked, each done line readable, no sideways scroll | Phone |
| 7 | GM | Open a removal with seats | The same rows, no buttons | Phone |
| 8 | IT specialist | Open a setup for someone with a seat | The seats in Approved business software; "Change a seat from its account in Lists › Load board accounts" (no link) | Computer |
| 9 | Administrator | Open the same setup | "Change a seat on their page" links to the dispatcher page | Computer |

**Edge cases from the rules sheet**
- [ ] A removal before their last day → each seat says "Record from <day>, their last day"; no button
- [ ] Two tabs: record a seat in one, then try it in the other → "This request changed. Reload before saving." in the dialog, with Reload
- [ ] Sky starts sharing Riley's own sign-in while the removal is open, then press Record → "Sky Test now also uses this sign-in…", and the row turns into "Nothing to do" after Reload
- [ ] Record a seat on the last day of a notice, then the manager presses They're staying → "IT has started removing their access… Talk to IT."
- [ ] Someone with no seats → "No load board seats recorded" with what to check by hand, and the step doesn't say "below"
- [ ] Suspend for leave → seats in Business software, a shared one "leave the sign-in as it is"

**Not on staging:** a rehired person leaving again and a removal finished before this deploy are covered by the API tests (load-boards.integration), not by hand.

## Pass 2 (fixes check), Dec 19
Engineer, tests, database (with the architect's finding) and UX (with the accessibility and wording findings) checked a4b71007: every pass-1 Should fix is fixed. New Should fix, fixed without another review: the "Their access may still be open" line showed on seats already recorded and on shared ones (now only on a seat still to record); the demo didn't send canOpenMember, so administrators and the GM never saw the link there; the seat request race could skip itself (the request is now required). Later: notBack checked through Undo/Rehire over HTTP; a test for canOpenMember. No Blocker, so no third pass.
