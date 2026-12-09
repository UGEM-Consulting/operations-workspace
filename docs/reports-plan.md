# Reports and metrics: design plan

Approved by the user on Dec 9, 2026 and built on branch claude/reports-design-82fbac. Drawn in the Design System as section 62 (screens Reports*Screen, generator gen/pages71.cjs in the shared Design System scratchpad; preview at harness/index.html). Fictional numbers only in the drawings.

## Reports and metrics for every department — designed Dec 8, 2026, revised after review, approved by the user Dec 9, 2026, built Dec 9, 2026 (claude/reports-design-82fbac)

After the GM's staging review the user asked for metrics and agreed: every department gets them, each sees its own, the GM and administrators see all. One Reports page (/reports) with a tab per department; each person sees only the tabs their role allows. Counts and totals only: no names in a chart, a tooltip or a CSV. Screens: ReportsOverviewScreen, ReportsGmHomeScreen, ReportsHiringScreen, ReportsPeopleScreen, ReportsDriversLeaveScreen, ReportsTeamLeadScreen, ReportsSafetyScreen, ReportsSafetyManagerScreen, ReportsSafetyLeadScreen, ReportsItScreen, ReportsInsuranceScreen, ReportsTableViewScreen, ReportsCustomDatesScreen, ReportsStatesScreen, ReportsLeavingReasonScreen, ReportsOverviewPhoneScreen, ReportsGmHomePhoneScreen, ReportsHiringPhoneScreen, ReportsSafetyPhoneScreen, ReportsInsurancePhoneScreen, ReportsLeavingReasonPhoneScreen.

**The user's decisions (Dec 9, 2026)**
1. No rankings of people (dispatchers by drivers, IT specialists by speed, drivers by claims): the charts show the spread without names.
2. The Safety lead gets the Safety tab for leads and screening, with test results Restricted; a team lead gets the Onboarding and Dispatch tab for the teams they lead, with counts of who joined and left but no hiring numbers, leaving reasons or time worked (on a small team those name the person).
3. The leaving-reason list as drawn. People who left before aren't asked about; they show as Not categorised, and a manager who knows may add one. A rehire or an undone leaving keeps the reason with that leaving (on the return record), so an earlier quarter never loses it.
4. No weekly Telegram summary for now (it would be a new message kind needing authorization).
5. Reports open on This quarter. Rates (turnover) show only from 10 people; counts always show.
6. Everyone with a tab may download CSVs; they hold only the counts that person already sees.

**1. Who sees which tab**
1. Overview and every tab: the GM and administrators.
2. Onboarding and Dispatch: dispatch managers; team leads as in decision 2 (ReportsTeamLeadScreen).
3. Safety: the Safety Director (all drivers), a Safety Manager (the drivers they're Safety Manager for, ReportsSafetyManagerScreen), a Safety lead (ReportsSafetyLeadScreen).
4. IT: IT specialists. Insurance: the claims manager, the GM and administrators.
5. View only accounts and view-only grants get no Reports; /reports opens the no-access page (ReportsStatesScreen).

**2. How numbers are counted** (ReportsOverviewScreen, ReportsTableViewScreen, ReportsCustomDatesScreen)
1. Period: This month, This quarter, This year or Custom dates, against the period before of the same length (Custom dates may compare with the same dates a year earlier, or nothing). Days are US Eastern; the dates stay in the address.
2. Two kinds of number, and each chart says which it is:
   - **In the period:** things that happened between the dates (approvals, decisions, people leaving, drivers cleared, checklists finished). Compared with the same days of the period before.
   - **Right now:** a state today (working now, open claims, on hold, overdue). Its label says "now", and it is compared with the same day of the period before (Sep 8 for this quarter). Nothing else.
   - One chart follows a group instead: From invitation to approval follows the invitations created in the period to today, and says so. Its approvals (11) are therefore fewer than the period's approvals (14); the card says the other 3 came from earlier invitations.
3. Every duration is a median. Where a duration is split into parts (waiting for IT, IT working), each part is its own median and the card says they don't always add up.
4. Colour of a change: green or red only where the direction is clearly good or bad (approvals and drivers cleared up, days to a decision down, turnover down). A change that isn't clearly either, or mostly follows workload (open claims, changes requested, drivers per dispatcher, headcount, checklists finished, drivers sent for a decision), is grey, with its arrow and signed number.
5. Every chart has Chart and Table and a CSV of counts only, with the period and filters at its top. One scale per chart: two measures of different sizes get two charts. Each category keeps its colour everywhere (Insurance blue, Driver orange, Broker aqua, Company yellow; Dispatchers blue, Supports orange, Updaters aqua; Joined yellow, Left magenta), from the Design System's chart-1 to chart-5, checked for colour-blind separation in light and dark. One money format per chart, in full dollars.
6. A number that couldn't be loaded is never shown as zero.

**3. What opens a list**
1. Counts open their list, filtered to what was counted. Days, rates, shares, and counts in bands (time worked, leave length, drivers per dispatcher other than None, drivers with repeat claims) are plain text.
2. Lists that need new filters for this (to build with section 62): Invitations by date created; Applications by decision and date decided; Dispatchers by joined between dates and left between dates (the Left tab), and the Left tab by leaving reason and whose decision, and the Onboarding tab split by kind (new hire, rehire, promotion, first day ahead); Safety Drivers by "over 14 days at this step" and "cleared between dates"; IT tasks by finished between dates and "finished after the last day" (removals); Claims by age band and "opened between dates". Existing filters cover the rest (dispatchers without drivers, MC and team, Expiring documents, blocked tasks, claims with no change in 30 days).

**4. Overview and the GM's home** (ReportsOverviewScreen, ReportsGmHomeScreen, ReportsOverviewPhoneScreen, ReportsGmHomePhoneScreen)
1. Four rows of tiles, one per department (phone: the same four plus Starting work), each linking to its tab.
2. The GM's home opens on every department: a This quarter row from Reports, then Insurance (new), Dispatch, Safety, Onboarding and Waiting on IT, on a phone too. It no longer opens on Onboarding.
3. Waiting on IT counts only what waits on IT (setups open, removals due, other checklists); finished checklists aren't counted, so the old 33 is gone.
4. Starting work: one count for Dispatch and IT of people approved or rehired and not working yet, split into new hires with an IT setup open, rehires IT is restoring, promotions IT is adding, and rehires with nothing for IT whose first day is ahead. (Before, the Dispatch card counted these people, 11, while the IT card counted new-hire setups only, 6.) Drivers waiting for a decision on the GM's home is the same count as the Waiting for a decision step on the Safety tab.

**5. Onboarding and Dispatch** (ReportsHiringScreen, ReportsPeopleScreen, ReportsDriversLeaveScreen, ReportsHiringPhoneScreen) — three parts: Hiring, People, Drivers and leave; MC and team filters on People.
1. From invitation to approval (follows a group): invitations created, claimed, sent for review, approved. Source: invitations (createdAt, consumedAt), dispatcher_applications (submittedAt), application_reviews (APPROVED). Catch-up links are left out.
2. Days to a decision (median, by the week decided) and What decisions were (approved, changes requested and how many came back, rejected), from the decisions made in the period. Source: application_submissions and application_reviews.
3. From approval to working (median), for the people who started working in the period: new hires, promoted, rehired, with the medians of waiting for IT and IT working. Source: the approval, it_onboarding_activity (first task change) and it_onboarding_requests.completedAt; a rehire with no checklist counts to their first day back (member_returns).
4. People working at the end of each month by position. Working means Active, including on leave and on notice; people starting work (Onboarding) are left out and shown in Starting work. Built from joinedAt, leftAt, position and support links, never from MC periods, so people with No MC yet count. Joined (hires and rehires, on the day approved or rehired) and left each month with the net change; promotions are counted apart since they change position, not the count. Source: dispatch_members, member_support_links, member_returns, promotion_requests.
5. Turnover: people who left ÷ average people working in the period (also on a team lead's tab, from 10 people), by MC (where people work now or last worked; an earlier leaving under the MC they left). Time worked by people who left: joinedAt to leftAt in bands; someone with no recorded start date (startDateKnown false) is left out; each stay of someone rehired counts apart.
6. Why people left: **needs new data** (see 9).
7. Drivers per dispatcher (None opens the dispatchers without drivers), the average, dispatchers per support or updater, and a by-team table with a total row. Source: open driver_assignments (covers count for whoever covers), member_support_links.
8. Leave: people away now, the median leave, leaves started in the period by length, counted from the first day away to the day they worked again (or today). Source: member_leaves.

**6. Safety** (ReportsSafetyScreen, ReportsSafetyManagerScreen, ReportsSafetyLeadScreen, ReportsSafetyPhoneScreen)
1. Where drivers are now: open drivers by step, the median days there and how many over 14 days, counted from when the driver reached the step; the hover names what clearance most often waits on. Source: drivers.status, driver_events, driver_clearance_items.
2. Days from lead to cleared: the median for the drivers cleared each month; the table splits it at the decision. Source: drivers.createdAt, driver_reviews (APPROVED), drivers.clearedAt; drivers added from their paper file are left out.
3. Documents: up to date means not expired and not expiring within 30 days, the same on the tile and the chart (93% = 314 of 339); expiring and expired by kind in the table; yearly reviews overdue now; drivers on hold now (reasons stay on each driver's page). Source: the Expiring documents queries and onHoldSql.
4. Incidents each month: preventable accidents and out-of-service inspections side by side. Source: driver_incidents (voided left out; an accident counts as preventable once settled).
5. Drug and alcohol tests as totals only, for the people who may see results (safety/results.ts): the Safety Director, the GM, administrators, and a Safety Manager for their own drivers. Everyone else sees Restricted. Source: driver_tests (voided left out).

**7. IT** (ReportsItScreen) — it measures the process, never a person.
1. Checklists finished each week (setups and removals); median days to finish by checklist, counted from when IT could act: a new hire's setup from approval; support, rehire and account requests from when asked; a leave's suspend checklist from the first day away (leave can be recorded up to 30 days ahead); a load board seat from when it was sent to IT (a team lead's ask waits for a manager first). Source: it_onboarding_requests, it_removal_requests, it_leave_requests and member_leaves, it_account_requests, load_board_seat_requests and their activity; cancelled ones left out.
2. Removals done by the last day, as a share against the period before (92% vs 100%): finished on or before dueOn (or the day a manager asked for now, removeNowAt), finished after, and open and past the day now. Source: it_removal_requests.
3. Removals past their day now and blocked tasks now. Source: the task tables' statuses. No other "overdue" rule.

**8. Insurance** (ReportsInsuranceScreen, ReportsInsurancePhoneScreen)
1. Open claims now and their age, and claims with no change in 30 days. Source: claims.status, createdAt, lastChangeAt.
2. Paid and claimed, by MC and by kind, for claims that happened in the period: each bar is what was paid, split by who paid (insurance, driver, broker, company), over a lighter bar of what was claimed, labelled "$16,850 of $26,400". Source: claims.amountClaimed and claim_payments by payer (removed left out).
3. Days to settle (median, from claim_events: opened to settled), drivers with two or more claims in 12 months (plain text), driver charges in the period with the year so far. Source: claims.chargeAmount where chargeDecision is CHARGE.
4. COIs and policies expiring within 30 days, and expired, counted the way the reminders count them. Source: mc_documents (current COI), insurance_policies.

**9. Leaving reasons** (ReportsLeavingReasonScreen, ReportsLeavingReasonPhoneScreen) — needs new data
1. Marking someone as leaving or as left asks "Whose decision was it?" (They chose to leave, The company ended it, Not known) and "Main reason" (Another job, Pay or schedule, Personal or family, Moving away, Didn't suit the role, Something else, Not known), beside the free-text details. Both start with nothing chosen and are required, so a reason is never recorded by default; Not known is there for anyone who doesn't know. The email choice that follows is the existing one, unchanged (Archive, Suspend or Delete, and forwarding for 30 days), on a phone too.
2. A file's Left rows take two optional columns, left_decision and left_category. More actions › Leaving reason sets them later.
3. New data: the decision and reason on dispatch_members and member_notices (two short columns each); events hold field names only.

**10. CSVs** hold one line per month (or week) of the whole period, with the period and filters at the top (ReportsTableViewScreen).

**11. States** (ReportsStatesScreen): loading, nothing in the period, an older API (Reports aren't available yet; other pages work), one part failed (Try again; the rest still loads), too few for a rate, Restricted, and no Reports for view only.

**Not included:** rankings of people, the weekly Telegram summary, money other than claims (no finance department yet).

**As built** (Dec 9, 2026)
- Weekly columns cover up to 93 days, so This quarter shows weeks (the drawings showed weeks too); longer periods show months. The first week is labelled with the period's first day.
- The list filters in part 3 were built on Dec 9, 2026: each list takes the report's filter in its address and shows it as a chip with a way to remove it. Invitations and Applications counts link only for the GM and administrators (a dispatch manager's lists hold their own); Safety's per-step and cleared counts link only on the all-drivers report; Changes requested stays plain (one application can have several); claims link by when they happened (the incident's day, else the day opened), as the report counts them.
- On a phone the department tabs are a Report select and the period buttons wrap; the charts keep hover as a tap.
- The Leaving reason dialog is in More actions for someone on notice or who left; the dispatcher page shows the reason above the details.
- The GM's home shows Blocked tasks as its own line under Waiting on IT.
- After the code review (Dec 9): counts of what happened in the period (hired, left, promoted, decisions, checklists finished, charges, new leads) are plain text until their list has a date filter, so a link never opens a different number. Days that weren't recorded are never read as the day someone was added, a support being promoted keeps counting as working, a Safety lead's holds leave out failed tests, and a reopened claim counts as open between.
