# Section 102: Can also run load recoveries

Approved by the user Dec 31, 2026, with the defaults and choice A: they approve the amounts of their own team’s loads too (choice B, someone else approves those, was dropped). Slice 1 is built; design review: docs/reviews/section-102-design.md. Screens: docs/run-recoveries/pages113.cjs.

**Why:** a staff account holds one role. The company's recovery manager is also a team lead (the user, Dec 31, 2026). As a Team lead they can only report a stopped load and read it without amounts; as a Recovery manager they would lose their team's pages.

**What:** a tick on a staff account, "Can also run load recoveries". They keep their role and everything in it, and in Load recovery they are a recovery manager. Not a second role: no other two jobs can be joined.

### Who can see and do what
| Role | The tick | With it |
|---|---|---|
| Dispatch manager, Team lead, Safety Director, Safety lead, Safety Manager | offered in Staff accounts | everything a recovery manager sees and does in Load recovery |
| GM, everyday administrators, Recovery manager | not shown | they already have it |
| IT, View only, Insurance and claims manager, the emergency administrator | not shown, and refused by the API | nothing changes: they have no Load recovery |

- **Only an administrator** gives it or takes it away, in Staff accounts › Edit or Add staff member. Accounts IT creates start without it, and IT can't bring it back (see States).
- **Every recovery, not only their team's,** with the price, the drivers' pay, phones, the exact place, receipts and the broker's answer.
- **Why a driver can't continue** (health or family, quit…) is hidden from Dispatch and team leads today. With the tick they see it, as every recovery manager does, also on finished recoveries from before the tick. Two sentences in docs/areas/load-recovery.md that say "never" change with the build. The hint under the reason says "Dispatch and team leads who don't run recoveries see only…".
- **The map:** the Route map loads in their browser, so OpenFreeMap sees their internet address, the workspace's web address, the area and zoom, and the time; and they can use Estimate miles. No new kind of data is sent, but the authorization names recovery managers, the GM and administrators only, so approving this adds "or someone who can also run load recoveries" to AGENTS.md and docs/areas/load-recovery.md.
- **They approve amounts themselves**, as every recovery manager does (the user, Dec 28, 2026), also for a load of a team they lead.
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
- **They stop leading a team, or leave:** IT turns a team lead's account off then, and the tick goes off with it, recorded. If they lead again, IT turning the account on doesn't bring it back. If they stop leading but still run recoveries, an administrator changes their role to Recovery manager first; IT's window for turning the account off says "Also runs load recoveries".
- **On leave, or an administrator turns the account off and on:** it stays as it was.

### What the window says
| When | Under the tick |
|---|---|
| never ticked | the list of what it adds, nothing more |
| just ticked, no two-step yet | "Two-step verification is required for this. After you save, Taylor is asked to sign in again and set it up." |
| ticked, two-step on | "Two-step verification is required for this. Taylor already uses it." |
| Add staff member | "Two-step verification is required for this. They set it up when they first sign in." |
| a saved tick taken off, or Inactive chosen | "When you save, Load recovery shows Taylor only what a team lead sees." (Inactive: "When you save, Taylor can't sign in.") With open recoveries: "Taylor is still named on 2 open recoveries. Another recovery manager, the GM or an administrator can press Become its recovery manager on each." |
| a role that can't have it | in the tick's place: "Taylor will no longer run load recoveries.", and the same line about open ones |
| Recovery manager, GM or administrator chosen | "Load recovery is included in this role." |

- The list depends on the role. All five: the price, what each driver is paid, phones, the exact place and receipts; running recoveries and approving the amounts. Team lead also: every team's recoveries. Team lead and Dispatch manager also: why a driver can't continue.
- The two-step sentence shows once when Also view is ticked too. The changing line is in an always-present `role="status"` and is linked to the tick.

### Refused, and why
- The tick sent as on for a role it isn't offered for: 400, "This role can't also run load recoveries. Reload the page and try again, or choose another role."
- Not an administrator: 403, as for the rest of Staff accounts.
- After it is taken away, their next change is a 403 at once: "You can no longer run load recoveries. Reload the page.", with Reload in the window. A form they had open isn't saved.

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
1. Can also run load recoveries, API and web. Built Dec 31, 2026.
2. View Load recovery, API and web: 1 day. Approved Dec 31, 2026, with the amounts hidden (below).

---
## Slice 2: View Load recovery (approved Dec 31, 2026)
Asked by the user Dec 31, 2026: "can we add view only option for others with tick"; "Approve, build it".

**What:** Load recovery is one more tick in Staff accounts › "Also view, read only", beside Dispatch, Safety and Company documents. It gives reading and nothing else.

| Role | The tick |
|---|---|
| IT specialist, Insurance and claims manager, View only | offered |
| Dispatch manager, the Safety roles, Recovery manager | "Included in their role." |
| Team lead | "Included in their role." Under it, in normal text: "For the loads of their own team only. To see every team's, tick Can also run load recoveries." With that tick: "Every team's, because they can also run load recoveries." |
| GM, administrators | not shown: they have everything |

- **They see:** every recovery and its state; what went wrong, as one of the five kinds (it can be an accident or a police stop; for a driver only "Driver can't continue"); the load, MC, broker and dispatcher; the driver and truck; where it stopped; who has the load now and when it is due; the recovery manager; who reported it; and the history's steps.
- **They never see:** the price, pay or any amount, phones, the exact place, receipts, offers or how many drivers were asked, the broker's answer, why a driver can't continue, or notes and reasons staff typed (the rule for all view-only access). The amounts stay with those who run recoveries (the user, Dec 31, 2026).
- **They can't** report a load, add a note or change anything: there is no such route for them. Someone who should report needs one of the roles that read recoveries today.
- **Two-step verification** is required, as for every view-only tick. No alert goes to them, and the menu shows no number.
- **Menu:** Load recovery under "Load recovery · view only".
- **The window:** the box "Never part of view-only access" gets one line for load recovery. The tick itself says that what went wrong "can be an accident or a police stop". There is no files choice, and the API stores it as off.
- **Staff accounts:** Also views shows one small label per department, on as many lines as it needs. It and Security history say "Load recovery".
- **A recovery's page** ends with "You can look, not change" and Back to Load recovery. **An empty list** says "No open load recoveries. Loads show here when a driver can't deliver them.", never the report button's words.

**How:** `ViewDepartment` gets LOAD_RECOVERY, checked by `requireView` on every request; two reading routes under view/. The readers' service does the reading: its query is split from its role check, and the view service calls `requireView(LOAD_RECOVERY)` first, then keeps only the fields and steps named above, so a viewer never gets more than a reader and there is no second query. It leaves out `note`, `problemReason`, every stop's reason, the number of drivers asked, and the NOTE and NOTE_CLEARED steps; a change of only the pay or a phone doesn't show. `LOAD_RECOVERY_READERS` and the load-recoveries routes don't change. On the web the same two components take a view-only setting: links stay under view/, no buttons, no Note row, no options asked for. The tick is recorded as the others are, and taking it away works at once. A tick left from an earlier role counts for nothing in a role that includes it, Team lead too.

**Tests:** a marker text in every typed field, a shared and a private note, a phone and an amount: neither answer has any of them. With only this tick, load-recoveries, its report and its notes all answer 403.

**Refused:** the tick for a role that includes it, or for an administrator: 400, as for the other departments. Without the tick: 403, the usual page, which says "You can read load recoveries, without amounts." and lists three or more departments properly.

**Migration:** `staff_view_access` accepts one more department. Additive; the rollback refuses while anyone has it.

**During the deploy:** the API goes first, then the web, which shows the tick only when the API says it knows it. Give it to nobody until both are live and administrators have reloaded Staff accounts: an older page takes the tick off when it saves that person. An API with slice 1 ignores a department it doesn't know. One from before slice 1 can't open the workspace for that person, or Staff accounts for any administrator: so if slice 1 and slice 2 reach production together, take the tick off everyone before putting an older release back.

**Live demo:** the tick on the IT specialist, with the list and a recovery (the menu item is a copy in demo/access.ts, and gives the visual check its first view-only pages).

**Not included:** a second tick for the amounts; the route map; an export; reporting for these roles.

**Size:** 1 day, API and web.
