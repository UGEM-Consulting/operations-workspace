# Section 102: Can also run load recoveries

Drawn Dec 31, 2026, for approval; design review: docs/reviews/section-102-design.md. Screens: docs/run-recoveries/pages113.cjs.

**Why:** a staff account holds one role. The company's recovery manager is also a team lead (the user, Dec 31, 2026). As a Team lead they can only report a stopped load and read it without amounts; as a Recovery manager they would lose their team's pages.

**What:** a tick on a staff account, "Can also run load recoveries". They keep their role and everything in it, and in Load recovery they are a recovery manager. Not a second role: no other two jobs can be joined.

### Who can see and do what
| Role | The tick | With it |
|---|---|---|
| Dispatch manager, Team lead, Safety Director, Safety lead, Safety Manager | offered in Staff accounts | everything a recovery manager sees and does in Load recovery |
| GM, everyday administrators, Recovery manager | not shown | they already have it |
| IT, View only, Insurance and claims manager, the emergency administrator | not shown, and refused by the API | nothing changes: they have no Load recovery **(default, confirm)** |

- **Only an administrator** gives it or takes it away, in Staff accounts › Edit or Add staff member. Accounts IT creates start without it, and IT can't bring it back (see States).
- **Every recovery, not only their team's,** with the price, the drivers' pay, phones, the exact place, receipts and the broker's answer.
- **Why a driver can't continue** (health or family, quit…) is hidden from Dispatch and team leads today. With the tick they see it, as every recovery manager does, also on finished recoveries from before the tick **(default, confirm)**. Two sentences in docs/areas/load-recovery.md that say "never" change with the build. The hint under the reason says "Dispatch and team leads who don't run recoveries see only…".
- **The map:** the Route map loads in their browser, so OpenFreeMap sees their internet address, the workspace's web address, the area and zoom, and the time; and they can use Estimate miles. No new kind of data is sent, but the authorization names recovery managers, the GM and administrators only, so approving this adds "or someone who can also run load recoveries" to AGENTS.md and docs/areas/load-recovery.md **(default, confirm)**.
- **They approve amounts themselves**, as every recovery manager does (the user, Dec 28, 2026), also for a load of a team they lead **(default, confirm; the other choice is below)**.
- **Menu:** the same Load recovery item in the same place, now with the number (New plus Amounts to approve). A team lead still lands on My team.
- **Staff accounts' list** says "Also runs load recoveries" under the role. The role filter offers Recovery manager when anyone has the role or the tick, and finds both.

### Two rules, side by side in user.entity.ts
- **isRecoveryManager:** the Recovery manager role, or an active, non-emergency account with one of the five roles (`LOAD_RECOVERY_READERS`, no second list) and the tick. It decides alerts, the alerts listed in Account security, two-step, and who can't clear text in an approval of their own.
- **runsLoadRecovery:** the first, or the GM or an everyday administrator. It decides access, the menu's number, and the manager's or the reader's page. So the GM still gets no alert.
- The alerts' SQL form is tested to agree with the first.
- **The guard:** the controller keeps its roles and gets one marker of its own, which makes the guard also accept the tick. The roles are not widened; `requireLoadRecovery` stays as the second check; docs/workflow/route-roles.json lists the marked routes. `POST report` also takes a report from someone given the tick while its window was open.
- **Places that decide by role alone and must read the tick:** `mfaRequired` in both `state()` and Security's list, `alertsFor`, `publicUser`, `isReader`, `mine` in approved.ts, `HISTORY_KINDS`, the web's history words, and "Every recovery manager" in Telegram's alert list.

### States
Off (as now) → on → off.
- **The role changes:** between the five roles the tick stays. To any other role it goes off, recorded; the window says so in the tick's place before saving, and sends it as off.
- **They stop leading a team, or leave:** IT turns a team lead's account off then, and the tick goes off with it, recorded. If they lead again, IT turning the account on doesn't bring it back **(default, confirm)**. If they stop leading but still run recoveries, an administrator changes their role to Recovery manager first; IT's window for turning the account off says "Also runs load recoveries".
- **On leave, or an administrator turns the account off and on:** it stays as it was.

### What the window says
| When | Under the tick |
|---|---|
| never ticked | the list of what it adds, nothing more |
| just ticked, no two-step yet | "Two-step verification is required for this. After you save, Taylor is asked to sign in again and set it up." |
| ticked, two-step on | "Two-step verification is required for this. Taylor already uses it." |
| Add staff member | "Two-step verification is required for this. They set it up when they first sign in." |
| a saved tick taken off, or Inactive chosen | "When you save, Load recovery shows Taylor only what a team lead sees." (Inactive: "When you save, Taylor can't sign in.") With open recoveries: "Taylor is still named on 2 open recoveries. Ask another recovery manager to press Become its recovery manager on each." |
| a role that can't have it | in the tick's place: "Taylor will no longer run load recoveries.", and the same line about open ones |
| Recovery manager, GM or administrator chosen | "Load recovery is included in this role." |

- The list depends on the role. All five: the price, what each driver is paid, phones, the exact place and receipts; running recoveries and approving the amounts. Team lead also: every team's recoveries. Team lead and Dispatch manager also: why a driver can't continue.
- The two-step sentence shows once when Also view is ticked too. The changing line is in an always-present `role="status"` and is linked to the tick.

### Refused, and why
- The tick sent as on for a role it isn't offered for: 400, "This role can't also run load recoveries. Reload the page and try again, or choose another role."
- Not an administrator: 403, as for the rest of Staff accounts.
- After it is taken away, their next change is a 403 at once: "You can no longer run load recoveries. Reload the page.", with Reload in the window. A form they had open isn't saved.

### The other choice: someone else approves a load of their own team
**A (default, recommended):** they approve it, as any recovery manager; History names who approved.

**B:** they do everything except approve it. Another recovery manager, the GM or an administrator approves. It needs all of this, deleted from the sheet if A is chosen:
- "Their own team": the recovery's dispatcher is in a team they lead when Approve is pressed. With no dispatcher, someone else approves too. They can't change or empty the dispatcher of their own team's load.
- One sentence on the page and from the API (409, with Reload): "This load is from your team. Another recovery manager, the GM or an administrator approves the amounts."
- The list says "Needs someone else to approve", and their own number leaves those loads out. No message goes to the GM.
- Words that would be untrue for them: "You approve it after delivery" → "Someone else approves it after delivery"; "Add these before you approve" → "Add these before the amounts can be approved"; "Nothing is final until you approve" → "Nothing is final until the amounts are approved"; "Next, you check and approve the amounts" → "Next, check the amounts. Someone else approves them".
- **It can still be got around** by starting a recovery with another team's dispatcher, so it is a reminder, not a lock.

### Kept, and never kept
- One yes or no on the account. Security history keeps a line each time: "Can also run load recoveries: turned on" or "turned off", for whom, by whom and when.
- What they did in Load recovery stays in its history under their name.

### Messages and alerts
No new message. Load recovery's own alerts go to recovery managers while the Telegram group can't get them; people with the tick are now among them, checked when queued and again when sent. Account security lists it for them. Nobody is told that the tick was given.

### Migration and rollback
One new column on users, yes or no, no by default, and one new kind of security event. Additive. The rollback refuses while anyone has the tick, accounts turned off included.

### During the deploy
The API goes first. An older API ignores the column, so someone with the tick would be a reader again and get no alert: give it to nobody until /api/health answers with the new commit and the older API has stopped. An older web doesn't send the field and the API keeps what is stored. The new web hides the tick while the API doesn't answer with the field. If the previous release is ever put back, the ticks stay and the GM or an administrator runs recoveries until the new one returns.

### Live demo
The tick on one team lead in Staff accounts, with the window's states. No new choice in the role switcher: Recovery manager already shows Load recovery's pages.

### Not included
Any other pair of roles; a tick for claims, IT or Safety work; a limit to some teams' recoveries; giving it for a few days only; a message to the person; a My team filter in Load recovery's list, and a line on My team when a load is New (both in the review log's Later list).

### Slices
1. All of it, API and web: 1 to 2 days with A, a day more with B.
