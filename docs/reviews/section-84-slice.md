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
