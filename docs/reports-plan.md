# Reports and metrics: design plan (not built)

Drawn in the Design System as section 62 (screens Reports*Screen, generator gen/pages71.cjs in the shared Design System scratchpad; preview at harness/index.html). Design only: nothing is built until the user approves it. Fictional numbers only.

## Reports and metrics for every department — designed Dec 8, 2026, for approval (not built)

After the GM's staging review the user asked for metrics and agreed: every department gets them, each sees its own, the GM and administrators see all. One Reports page (/reports) with a tab per department; each person sees only the tabs their role allows. Counts and totals only: no names in a chart, a tooltip or a CSV, and every number opens its filtered list, which keeps its own access rules. Screens: ReportsOverviewScreen, ReportsGmHomeScreen, ReportsHiringScreen, ReportsPeopleScreen, ReportsDriversLeaveScreen, ReportsTeamLeadScreen, ReportsSafetyScreen, ReportsSafetyManagerScreen, ReportsSafetyLeadScreen, ReportsItScreen, ReportsInsuranceScreen, ReportsTableViewScreen, ReportsCustomDatesScreen, ReportsStatesScreen, ReportsLeavingReasonScreen, ReportsWeeklySummaryScreen, ReportsOverviewPhoneScreen, ReportsGmHomePhoneScreen, ReportsHiringPhoneScreen, ReportsSafetyPhoneScreen, ReportsInsurancePhoneScreen, ReportsLeavingReasonPhoneScreen.

**1. Who sees which tab**
1. Overview and every tab: the GM and administrators.
2. Onboarding and Dispatch: dispatch managers. A team lead gets this tab for the teams they lead only, without hiring numbers (ReportsTeamLeadScreen): applications belong to their manager until someone joins the team.
3. Safety: the Safety Director (all drivers), a Safety Manager (the drivers they're Safety Manager for, ReportsSafetyManagerScreen), a Safety lead (leads and screening, ReportsSafetyLeadScreen).
4. IT: IT specialists. Insurance: the claims manager, the GM and administrators.
5. View only accounts and view-only grants get no Reports (ReportsStatesScreen): Reports count things their grant doesn't show.

**2. The page** (ReportsOverviewScreen, ReportsTableViewScreen, ReportsCustomDatesScreen)
1. Period: This month, This quarter, This year or Custom dates, each against the period before of the same length (Custom dates may compare with the same dates a year earlier, or nothing). Days are US Eastern; the dates stay in the address.
2. Each tile shows the number, the change against the period before (green when it moved the good way, red when not, always with an arrow and the signed number) and, where it helps, a 12-point trend.
3. Every chart has Chart and Table (the same numbers, each a link) and a CSV of counts only, with the period and filters at its top. One scale per chart: two measures of different sizes get two charts. Each category keeps its colour everywhere (Insurance blue, Driver orange, Broker aqua, Company yellow; Dispatchers blue, Supports orange, Updaters aqua; Joined yellow, Left magenta), from the Design System's chart-1 to chart-5, checked for colour-blind separation in light and dark. Exact numbers show on hover (tap on a phone).
4. Rates show only from 10 people; smaller groups show counts. A number that couldn't be loaded is never shown as zero.

**3. Overview and the GM's home** (ReportsOverviewScreen, ReportsGmHomeScreen, ReportsGmHomePhoneScreen)
1. Four rows of tiles, one per department, each linking to its tab. It fixes the three things the GM review found:
2. The GM's home opens on every department (a "This quarter" row from Reports, then Insurance, Dispatch, Safety, Onboarding and Waiting on IT), no longer on Onboarding. Insurance now has a card.
3. IT shows only what waits on IT (setups open, removals due, other checklists). The old IT card's 33 was every finished setup; it's gone for the GM, who reads IT but doesn't work it.
4. "Starting work: 11 people" is one count for Dispatch and IT, split by why: new hires with an IT setup open (6, the number the IT card showed, since it counted only new-hire setups), rehires IT is restoring, promotions IT is adding, and rehires with nothing for IT whose first day is ahead.

**4. Onboarding and Dispatch** (ReportsHiringScreen, ReportsPeopleScreen, ReportsDriversLeaveScreen, ReportsHiringPhoneScreen) — three parts: Hiring, People, Drivers and leave; MC and team filters on People.
1. From invitation to approval: invitations created, claimed, sent for review, approved, each with its share of the step before. Source: invitations (createdAt, consumedAt), dispatcher_applications (submittedAt), application_reviews (APPROVED). Catch-up links are left out.
2. Days to a decision: median days from sending to the first decision, each week. Source: application_submissions and application_reviews createdAt.
3. What decisions were: approved, changes requested (and how many came back), rejected. Source: application_reviews.
4. From approval to working: average days waiting for IT to start, then IT working, for new hires, promoted and rehired people. Source: the approval, it_onboarding_activity (first task change) and it_onboarding_requests.completedAt; new hires are Active when IT finishes. A rehire with no checklist counts from the rehire to their first day back (member_returns).
5. People working at the end of each month by position, joined (hires and rehires) and left each month with the net change, promotions counted apart since they change position, not the count. Source: member_assignments and member_support_links (an open period that day), dispatch_members joinedAt and leftAt, member_returns, promotion_requests.
6. Turnover: people who left ÷ average people working in the period, by MC in a table. Time worked by people who left: joinedAt to leftAt in bands; someone with no recorded start date is left out (startDateKnown), each stay of a rehired person counts apart.
7. Why people left: **needs new data** (see 8).
8. Drivers per dispatcher (a histogram, None first, which opens the dispatchers without drivers), the average, dispatchers per support or updater, and a by-team table. Source: open driver_assignments (covers count for whoever covers), member_support_links.
9. Leave: people away now, the average days away, leaves by length. Source: member_leaves (first day to backOn or when it ended).

**5. Safety** (ReportsSafetyScreen, ReportsSafetyManagerScreen, ReportsSafetyLeadScreen, ReportsSafetyPhoneScreen)
1. Where drivers are now: open drivers by step (lead, application, screening, waiting for a decision, approved in clearance), how long they've been there and how many over 14 days; the tooltip names what clearance most often waits on. Source: drivers.status, driver_events (when each step began), driver_clearance_items.
2. Days from lead to cleared, split at the decision. Source: drivers.createdAt, driver_reviews (APPROVED) and drivers.clearedAt; drivers added from paper are left out.
3. Documents: current, expiring within 30 days, expired, by kind in the table; yearly reviews overdue; drivers on hold (reasons stay on each driver's page). Source: the same queries as Expiring documents and onHoldSql.
4. Incidents each month: preventable accidents and out-of-service inspections side by side. Source: driver_incidents (voided left out; undetermined accidents count once settled).
5. Drug and alcohol tests as totals only (recorded, negative, not negative or refused, cancelled), for the people who may see results (safety/results.ts): the Safety Director, the GM, administrators, and a Safety Manager for their own drivers. Everyone else sees Restricted. Source: driver tests (voided left out).

**6. IT** (ReportsItScreen) — it measures the process, never a person.
1. Checklists finished each week (setups and removals), median days to finish by checklist (new hire, support, rehire or restore, leave, account requests, load board seats). Source: completedAt and createdAt on it_onboarding_requests, it_removal_requests, it_leave_requests, it_account_requests, load_board_seat_requests; cancelled ones left out.
2. Removals done by the last day (a security check): finished on or before dueOn (or the day a manager asked for now, removeNowAt), finished after, open and past the day now. Source: it_removal_requests.
3. Overdue now and blocked tasks. Source: the task tables' statuses.

**7. Insurance** (ReportsInsuranceScreen, ReportsInsurancePhoneScreen)
1. Open claims and their age, and claims with no change in 30 days. Source: claims.status, createdAt, lastChangeAt.
2. Claimed and paid, by MC and by kind: what was claimed (the grey track) and who paid (insurance, driver, broker, company). Source: claims.amountClaimed and claim_payments by payer (removed left out).
3. Days to settle (median, from claim_events: opened to settled), drivers with two or more claims in 12 months (a count that opens the claims), driver charges this year (claims.chargeAmount where chargeDecision is CHARGE, with what drivers paid).
4. COIs and policies expiring within 30 days, and expired. Source: mc_documents (current COI) and insurance_policies, as the reminders count them.

**8. Leaving-reason categories** (ReportsLeavingReasonScreen, ReportsLeavingReasonPhoneScreen) — needs new data
1. Marking someone as leaving or as left asks "Whose decision was it?" (They chose to leave, The company ended it, Not known) and "Main reason" (Another job, Pay or schedule, Personal or family, Moving away, Didn't suit the role, Something else), beside the free-text details, which stay staff text on their page.
2. A file's Left rows take two optional columns, left_decision and left_category. More actions › Leaving reason sets them later; people who left before show as Not categorised.
3. New data: the decision and category on dispatch_members and member_notices (two short columns each); events hold the field names only.

**9. Weekly summary in Telegram** (ReportsWeeklySummaryScreen) — needs the user's authorization
1. Optional, off by default, turned on by the GM (or an administrator for themselves) from Overview › Weekly summary. Mondays 8 AM US Eastern, to their own connected chat, skipped when nothing happened. Counts only, never names, amounts per person or test results; a button opens Reports.
2. It would be a new kind of message, which the workspace rules don't allow yet. Nothing is built until the user says yes.

**10. States** (ReportsStatesScreen): loading (tile and chart skeletons), nothing in the period (zero is a real answer; Show this year), an older API (Reports aren't available yet; other pages work), one part failed (Try again; other departments still load), too few for a rate, Restricted, and no Reports for view only.

**Open decisions for the user**
1. Rankings of people (dispatchers by drivers, IT specialists by speed, drivers by claims) aren't included. Say if you want any.
2. Whether a Safety lead gets the Safety tab (drawn: leads and screening only, results Restricted), and whether a team lead gets Reports at all (drawn: their teams only).
3. The leaving-reason list (drawn: six reasons and who decided), and whether to ask managers to categorise people who already left.
4. The weekly summary in Telegram: authorize it, or leave it out.
5. The first period shown (drawn: This quarter), and the 10-person minimum for rates.
6. Whether team leads, Safety Managers and IT may export CSVs too (drawn: everyone with a tab).
