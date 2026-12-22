# Review: System health findings 2 and 3 (jobs that fail are no longer recorded as working)

Dec 22, 2026. Range f091dfe2..b1f4b590 on `claude/funny-chandrasekhar-a855d5`. Reviewers: engineer, architect, tests, wording, then the judge. No page reviewers: only words changed, not the layout.

**Verdict: ready to merge after the 3 Should fix items. No Blockers.** All three are fixed in the commit after this range.

## Should fix (fixed)
1. **A second program that keeps its own read open still showed as Working** (engineer, architect, tests). Telegram ends our waiting read when theirs starts, while our short reads keep working. Now 5 minutes of nothing but ended waiting reads is recorded as CONFLICT, even while short reads work. This rests on how the code describes Telegram; it hasn't been tried against real Telegram (staging test list, 2).
2. **An MC's Dispatch group that can't be read showed as Working** (engineer). The MC's line now uses its group failure too.
3. **Words** (wording, engineer): FAILED promised a new try that messages don't get; HTTP_404 left out the domain; UNKNOWN_TABLE read as new people; CONFLICT left out a webhook.

## Later
4. A claim video given up after its 10th try leaves nothing to do, so the next run shows Working. Keeping it Failing could last weeks with no way to clear it: decide with finding 6 (switched-off jobs).
5. A Drive transfer Google no longer knows (404 each time) keeps its job Failing, and a cancelled follow-up is still checked. Whether a lasting 404 counts as a failed transfer is the user's decision.
6. HTTP_429, HTTP_401 and TOO_MANY_MEMBERS showed raw: short words added now; the other codes stay with finding 9.
7. Tests for a video too large and a bot never read: added now.

## Dropped
- Recording a run as skipped while Google actions are off (engineer): it would keep a switched-off job Failing, which is finding 6.

## Staging test list
1. Admin › System health: Reading Telegram, both signed copies jobs, Keeping claim videos and Google: moving leavers’ Drive files show Working as before.
2. With another program reading the staging bot (a second long getUpdates loop with its token) for over 5 minutes: Reading Telegram shows Failing, “Something else is reading with this bot”, with what to do. Stop it: Working again within about a minute.
3. Settings › Google Workspace: give a Dispatch group email that doesn’t exist, then Read Google now. Reading Google Workspace shows Failing, “Not found in Google”. Put the right one back and read again after a minute: Working. The same for a connected MC, on its own line.

## Second pass (the fixes, d746edd6)
All three fixed (engineer). One new Later, fixed at once: a waiting read that failed for another reason kept the conflict’s start time, so an outage could show CONFLICT for a moment.
