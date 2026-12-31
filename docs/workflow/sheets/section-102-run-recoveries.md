# Section 102: Can also run load recoveries

Drawn Dec 31, 2026, for approval. Screens: docs/run-recoveries/pages113.cjs.

**Why:** a staff account holds one role. The company's recovery manager is also a team lead (the user, Dec 31, 2026). As a Team lead they can only report a stopped load and read it without amounts; as a Recovery manager they would lose their team's pages.

**What:** a tick on a staff account, "Can also run load recoveries". They keep their role and everything in it, and in Load recovery they are a recovery manager. Not a second role: nothing else changes, and no other two jobs can be joined.

### Who can see and do what
| Role | The tick | With it |
|---|---|---|
| Dispatch manager, Team lead, Safety Director, Safety lead, Safety Manager | offered in Staff accounts | everything a recovery manager sees and does in Load recovery |
| GM, everyday administrators, Recovery manager | not shown | they already have it |
| IT, View only, Insurance and claims manager, the emergency administrator | not shown, and refused by the API | nothing changes: they have no Load recovery **(default, confirm)** |

- **Only an administrator** gives it or takes it away, in Staff accounts › Edit or Add staff member. Nobody can give it to themselves: administrators already have it. Team lead accounts IT creates start without it.
- **Every recovery, not only their team's.** A team lead with the tick sees and runs all of them, with the price, the drivers' pay, phones, receipts and the broker's answer.
- **Why a driver can't continue** (health or family, quit…) is hidden from Dispatch and team leads today. With the tick they see it, as every recovery manager does. The tick's own words say so.
- **One rule in one place:** `runsLoadRecovery(user)` = a Load recovery role, or an active, non-emergency account with one of the five roles above and the tick. Every place that asks "is this a recovery manager?" uses it: the guard of each route, readers or managers, the menu and its number, two-step, alerts, and who can't clear text in an approval of their own.
- **Menu:** the same Load recovery item in the same place, now with the number (New plus Amounts to approve). Where they land after signing in doesn't change: a team lead still lands on My team.
- **They approve amounts themselves**, as every recovery manager does (the user, Dec 28, 2026), also for a load of a team they lead **(default, confirm; the other choice is below)**.

### The one choice: a load of their own team
A team lead with the tick can work out what a driver of their own team loses.
- **A (default):** they approve it, as any recovery manager. History names who approved, as today.
- **B:** they do everything except approve it. Another recovery manager, the GM or an administrator approves. "Their own team" means the recovery's dispatcher is in a team they lead when Approve is pressed; no dispatcher, no limit. The page says so in place of the button, and the API answers 403 with the same words. The load waits under Amounts to approve, counted beside the GM's Load recovery; no new message is sent. Reopen isn't limited. It is only for the tick: a dispatch manager or Safety has no team of their own.

### States
Off (as now) → on → off. It goes off by itself, and is recorded, when the role changes to one it isn't offered for. Turning an account off stops it with everything else; turned on again, it is as it was.

### Refused, and why
- The tick for a role it isn't offered for: 400, "Their role can't have this. Choose another role, or untick Can also run load recoveries."
- Not an administrator: 403, as for the rest of Staff accounts.
- After it is taken away: their next click on an amount or a change is a 403 at once, and Load recovery shows them what their role sees. A form they had open isn't saved.
- With B, Approve on their own team's load: 403, "Your team's load: another recovery manager, the GM or an administrator approves it."

### Kept, and never kept
- One yes or no on the account. Security history keeps a line each time: "Load recoveries allowed" or "no longer allowed", for whom, by whom and when.
- What they did in Load recovery stays in its history under their name. If they are the recovery manager of an open load when it is taken away, their name stays until someone presses Become its recovery manager. The window says so when the tick is taken off.

### Messages and alerts
No new message. Load recovery's own alerts go to recovery managers while the Telegram group can't get them; people with the tick are now among them, checked when queued and again when sent. Account security lists it for them as for a recovery manager. Nobody is told that the tick was given.

### Two-step verification
Required with the tick, as for a Recovery manager; emailed codes are allowed. Someone who has it goes on working. Someone who hasn't is asked to sign in again and set it up. The window says which.

### Migration and rollback
One new column, `users."runsLoadRecovery"`, yes or no, no by default, and one new kind of security event. Additive. The rollback refuses while anyone has the tick.

### During the deploy
The API goes first. An older API ignores the column, so for those minutes someone with the tick would be a reader again, and it wouldn't send them an alert. Give the tick to nobody until the older API has stopped. An older web doesn't send the field and the API keeps what is stored. The new web hides the tick while the API doesn't answer with the field.

### Live demo
A team lead with the tick, as a choice of its own in the role switcher ("Team lead who runs recoveries"), and the tick on one account in Staff accounts.

### Not included
Any other pair of roles; a tick for claims, IT or Safety work; a limit to some teams' recoveries; giving it for a few days only; a message to the person.

### Slices
1. All of it, API and web, with the choice made above (1 to 2 days).
