# Design review: flows and structure (Dec 15, 2026)

A one-time look at the workspace as a senior product designer would review it: journeys, next actions, consistency, navigation, wording, recovery and phones. It is an analysis and proposal only. Nothing was changed.

Spacing, alignment, wrapping and overflow are in [ux-review-staging.md](ux-review-staging.md) (Dec 14). This review doesn't repeat them. It names them as "UX #n" where they matter.

**How it was checked**
- The local live demo, as every role in the banner's switcher, at 1366×800 and 375×812. The demo server was already running on port 3100 for another session, so it showed that session's copy of the web app, which is close to `dev`.
- Each journey was followed page by page: list, record, decision, and the next list. Each page's text and buttons were read, and on phones the height of each section was measured.
- **Not covered:** writes (the demo answers every write with a success, so form errors and conflicts weren't seen), Telegram and email, the applicant and driver pages, light appearance, and staging.

---

## Summary

The workspace is careful and complete. Each department's work is there, records keep their history, and risky steps are guarded (the help request's "Check who it is first", the Safety test results rule, Google actions only after a confirm). The best pages are task-first: the Safety home ("What waits for you today"), the application review with its "Your decision" panel, and the team lead's Drivers page.

The weak points are about **the same thing done differently in each department**, because each section was designed on its own:

- **Next action:** a record page rarely says what to do next. The header holds generic buttons (Change status, Edit details, Check Google now, Refresh), and the real next step sits halfway down the page.
- **Decisions:** there are four different patterns for "decide on this", with two to five equal-weight buttons.
- **Homes:** there are four patterns and three names (Dashboard, Home, My team). The claims manager has no home at all, and their `/dashboard` shows Access denied.
- **Statuses:** the same driver is "Cleared" in one list and "Getting ready" on their own page and on the team lead's page.
- **Repeats and leaks:** the same work is listed twice on one page, raw references (`00000000-0000-4000-8000-000700000101`, `DISPATCHER`) show through, and every page explains its rules in a sentence or two.

Most of this can be fixed with a few shared patterns: a "Next step" slot, one decision block, one home layout, one status vocabulary. These need Design System sections, because they change every department's pages. Six smaller fixes can go straight to the build.

---

## Findings, ranked by impact for effort

Quick fix = can go straight to a build slice (polish and wording, per the Dec 14 rule).
**DS** = needs a Design System section, approved before building.

### 1. The same driver has different statuses on different pages (quick fix, then a short glossary)
- **Journey:** Safety from lead to road-ready; a team lead assigning a driver.
- **What's wrong:** Luis Ferreira is **Cleared** in Safety › Drivers, but the header of his page says **Getting ready**. In the team lead's Drivers › Ready to assign, his Status column also says **Getting ready**, under a heading that says he is ready to assign. Safety also uses both **Approved** (Bianca Russo) and **Cleared** for drivers past the decision, and **Applying** isn't one of the list's tabs.
- **Why it matters:** status is how people decide what to do. A team lead reading "Getting ready" may wait for Safety, though "Nothing here holds the driver for Dispatch". A Safety Manager can't tell "Approved" from "Cleared" without reading the page.
- **Proposed change:**
  - A list shows the same badge as the record's header.
  - For Dispatch and team leads, show **Cleared** with a quiet "road-ready steps left" note, not Safety's working word.
  - Write one status glossary per record type in the area docs (driver, dispatcher, application, IT task, claim): the word, what it means, and who sees it. New sections must pick their words from it.

### 2. A record that isn't there shows a bare "404" (quick fix)
- **Journey:** every role, following a link from a Telegram alert, an email or a bookmark to a record that was deleted under Keeping records, or with a wrong id.
- **What's wrong:** the page says only "404 · This page could not be found." There is no `not-found.tsx` anywhere in the web app.
- **Why it matters:** alerts and bookmarks outlive records, and Keeping records deletes them on purpose. People need to know whether something is broken or the record was removed, and where to go next.
- **Proposed change:** add a workspace `not-found.tsx`: "This record isn't here. It may have been deleted under Keeping records, or the link is wrong." Then a button back to the list the breadcrumb names, and "Search" (the top bar search).

### 3. IT alerts don't say which step they mean (quick fix)
- **Journey:** IT working a setup checklist.
- **What's wrong:** on Nina Okafor's setup, the red alert says "A step marked Completed doesn't match what Google says", but doesn't name the step (Dispatch group membership) or link to it. On a phone, the checklist starts about 680px down, below a "1 task is blocked" alert and the red alert.
- **Why it matters:** IT is one person, often working from a phone. Every alert that makes them hunt costs a scroll and a guess.
- **Proposed change:** every alert names its steps as links that scroll to them ("Dispatch group membership: Completed here, not a member in Google"). The same applies to "1 task is blocked".

### 4. Raw references and codes show through (quick fix for codes; small API change for references)
- **Journey:** a manager reviewing an application; IT on a removal.
- **What's wrong:**
  - The application's reference is a full UUID under its title (`00000000-0000-4000-8000-000700000101`), and Invitations shows "00000000…0106" with a Copy button. Help requests (H-0012), claims (C-0001) and Telegram reports (R-0036) have short numbers.
  - The removal page's "Accounts to remove" says "DISPATCHER · Northwind Freight".
- **Why it matters:** people read references aloud and type them into Telegram. A UUID can't be said or remembered, and a code in capitals looks like an error.
- **Proposed change:**
  - Give applications a short number like the others (A-0101), shown wherever the UUID shows now. This needs an API field and a migration, but no design.
  - Map role codes to their labels ("Dispatcher") everywhere.

### 5. Buttons that add things have different names; two menu items are both "Drivers" (quick fix)
- **Journey:** every list page; the GM and administrators' menu.
- **What's wrong:**
  - The buttons that add things say Create invitation / Create with options, Add one person / Upload a file / Add (Dispatchers), Add driver lead / Add existing drivers, New claim / Add from a spreadsheet, New help request, Add unit, New announcement.
  - The GM's and administrators' menu has **Drivers** under Dispatch and **Drivers** under Safety.
  - The menu's screen-reader counts say "Expiring documents, 9 waiting" and "Policies, 1 waiting".
- **Why it matters:** each name is fine alone, but across departments people can't predict which word they're looking for. Two items with the same name make the menu (and a screen reader) ambiguous for the two roles that see every department.
- **Proposed change:**
  - One rule: the main button is "Add <thing>", and an import is "Import from a spreadsheet".
  - Rename Dispatch › Drivers to **Assign drivers**. That is what it is for, and it matches the team lead's "Ready to assign".
  - The counts say what they count: "9 to renew" and "1 expiring".

### 6. Pages explain their rules instead of the task (quick fix, page by page)
- **Journey:** IT on any checklist; the claims manager on a claim.
- **What's wrong:**
  - The IT setup page says the Google-buttons rule three times: in the IT tasks description, again as the list footer, and again at the bottom of the checklist. The removal page repeats it too.
  - The claim page has a rule sentence under nearly every heading ("Recorded here; the workspace moves no money.", "Typed on the claim; linked once Safety adds them. What was typed stays.").
  - Page descriptions are often two sentences of policy (Invitations, Promotions, Safety › Drivers).
- **Why it matters:** people stop reading text that never changes, and then miss the sentence that does matter, such as a warning or a due date.
- **Proposed change:**
  - One plain sentence per page, about the task.
  - Rules that never change go once, in a small "How this page works" (i) popover by the title, which also serves new staff.
  - Keep the warnings that protect people inline: "Check who it is first" and "Never send passwords".

### 7. Record pages don't show one obvious next step (DS: a "Next step" slot in the page header)
- **Journey:** every department's record page.
- **What's wrong:**
  - **Claim C-0001:** the header has Change status, Edit details and "…". The next step ("Acknowledge the claim in writing · Mark done") is in Key dates, and "5 still needed" is about 2,470px down on a phone.
  - **IT setup:** the header has Check Google now and Refresh. The next task (RingCentral, in progress) has no prominence.
  - **Safety lead Paul Reyes:** the header has Edit details, while the step that moves him on ("Create application link") is in the body.
  - Luis Ferreira's page does it right: its header button is the next step, "Mark done".
- **Why it matters:** this is the question "does each page have one obvious next action?". The answer is mostly no, so people rely on knowing the process. That is harder for new staff and on phones.
- **Proposed change:**
  - A shared **Next step** in PageHeader: one primary button and a one-line reason, worked out from the record's state ("Next: acknowledge the claim in writing, due Dec 28 · Mark done").
  - Secondary actions (Edit, Change status, Check Google) go into the "…" menu.
  - Draw it once for each department's record type: application, dispatcher, Safety driver, IT setup, removal, help request, claim and Telegram report.

### 8. Roles have different kinds of home, and one has none (DS: one Home per role; builds on section 67)
- **Journey:** every role's first screen.
- **What's wrong:**
  - The administrator, GM and Dispatch manager have "Dashboard". Safety has "Home" (/safety). The team lead has "My team".
  - IT lands on IT tasks, though its menu starts with Dashboard.
  - The claims manager lands on Claims, has no home, and gets **Access denied** at /dashboard.
  - The admin dashboard is the Dispatch manager's dashboard with IT's "Needs attention" and "Needs you" added (UX #2).
- **Why it matters:** the home answers "what needs me today?". The Safety home does this best. Elsewhere people go list by list: the claims manager checks From Telegram (6 waiting), Key dates and "No change in 30 days" on three different pages.
- **Proposed change:**
  - Every role's menu starts with **Home**, laid out the same way: a "Needs you" list (capped, as UX #2 proposes), then that role's department cards. Numbers stay in Reports.
  - The claims manager's Home lists Telegram reports waiting, respond-by dates in the next 7 days, claims with no change in 30 days, and charges not decided.
  - Section 67's AdminItHomeScreen is the starting point.

### 9. The Safety driver journey has no map (DS)
- **Journey:** Safety, from lead to road-ready.
- **What's wrong:**
  - A driver moves through about ten states: Lead, Applying, Screening, Awaiting decision, Pre-adverse notice, Approved, Cleared, Getting ready, Withdrawn, Rejected and Left. No page shows the whole path or where the driver is on it.
  - The first tab is called **Clearance** even for a lead, where it holds Details and Application.
  - Screening has a good "Before you send this driver to the Safety Director" checklist, but it is at the bottom of the card.
- **Why it matters:** this is the longest journey in the workspace, with three roles involved (Safety lead, Safety Director, Safety Manager). People need to see who has the driver now and what is left.
- **Proposed change:**
  - A stage strip under the driver's name: Lead → Application → Screening → Decision → Clearance → Ready for the road. Each stage shows who owns it and its count of steps left.
  - The current stage drives the Next step (finding 7).
  - Name the first tab after the stage ("Screening", "Clearance"), or call it "Overview".
  - The same strip could serve the dispatcher application (Invited → Applied → Review → IT setup → Working).

### 10. Decisions look different in each department (DS: one decision block)
- **Journey:** a manager approving a dispatcher; the Safety Director deciding on a driver; the Dispatch manager on a promotion; the claims manager on a Telegram report.
- **What's wrong:** there are four patterns.
  - Application review: a right-hand "Your decision" panel with fields, a confirming checkbox, one primary button and two others.
  - Safety decision: an inline card with three equal buttons (Approve, Back to screening, Pre-adverse notice).
  - Promotions: Approve and Decline in the table row.
  - Telegram report: five equal buttons (Start a claim, Add to a claim, Not a claim, Change kind, What Claude read).
  - The help request page has eight actions at one level.
- **Why it matters:** decisions are where mistakes cost most, and the GM and administrators make them in every department. The application panel is the strongest pattern, because it makes you confirm what the approval does.
- **Proposed change:** one decision block, built on the application panel:
  - the likely choice as the primary button
  - the other outcomes as secondary buttons
  - rare actions (Change kind, What Claude read) under "…"
  - a line saying what happens next ("Approving sends this dispatcher to IT setup")
  - the same place on every page: the right column on desktop, a sticky bottom bar on a phone

### 11. The same work is listed twice on one page (design check, alongside UX #1 and #2)
- **Journey:** IT and administrators on the home and IT tasks; the GM.
- **What's wrong:**
  - On the admin and IT dashboard, Nina Okafor's setup is in "Needs attention" (IT setup card) and again in "Needs you".
  - IT tasks has four tiles (Overdue, Due today, Blocked, Scheduled removals) and, below them, tabs named Overdue, Due today and Scheduled again, out of 12 tabs.
  - The GM's home and Reports › Overview show the same five numbers.
- **Why it matters:** repeats make pages long (UX #1 and #2) and make people wonder whether they are two different things.
- **Proposed change:**
  - On IT tasks, the tiles are the filters: pressing one shows that view. The tabs keep only the kinds (Setup, Removal, Help, Accounts, Seats, Leave, Sign-ins), which also fixes UX #1's 12-tab overflow.
  - On the home, keep "Needs you" only, with the department cards as counts.
  - The GM's home keeps the work lists and links to Reports for the numbers.

### 12. The claim page is one long column on a phone (DS)
- **Journey:** the claims manager, who takes reports from Telegram and often works from a phone.
- **What's wrong:** at 375px the claim page is about 3,900px tall. "What it needs" starts around 2,470px, Photos and files around 3,080px, and the Timeline around 3,525px. The Safety driver and dispatcher pages already use tabs.
- **Why it matters:** on a phone the common tasks are adding a photo, marking what came in, and checking the next date, and they are three or four screens down.
- **Proposed change:** tabs, as on the driver page: Overview (details, key dates, what it needs), Files, Money (who pays and the charge) and Timeline. "Add photo" goes in the header on phones.

### 13. List filters and exports aren't the same across departments (DS, light)
- **Journey:** every list.
- **What's wrong:** Dispatchers has six dropdowns, More filters, Columns and Export. Safety › Drivers and Claims have only status and search, so the GM can't, for example, filter claims by MC or drivers by Safety Manager. Only Dispatchers exports.
- **Why it matters:** the GM and administrators move between departments. The same list should have the same tools.
- **Proposed change:** one list toolbar: status, search, and a **Filters** button that opens that department's filters (MC everywhere, then its own: Safety Manager, kind of claim, team). Add Export where Reports links to a list. Most of it is already built in FilterBar.

### 14. A quick invitation link has no name on it (small DS addition)
- **Journey:** a Dispatch manager inviting dispatchers.
- **What's wrong:** "Create invitation" makes a link straight away, which is good. In the list it then shows as "Not opened yet · Anyone with the link" until the applicant verifies an email. With three open links, the manager can't tell which was for whom, or which to revoke.
- **Proposed change:** an optional "Who it's for" note in the "Invitation link ready" dialog, shown in the list until the applicant's own name replaces it.

### 15. The GM's and administrators' menu is long and flat (DS)
- **Journey:** the GM (21 items) and administrators (27 items).
- **What's wrong:** Every section heading is always open, and 10 items carry counts. The admin items (Security, System health, Settings) come last, after every department.
- **Proposed change:**
  - Section headings fold and remember their state.
  - Each heading shows its waiting total while folded.
  - Or, for the two all-department roles, a department switcher at the top of the menu.
  - Decide alongside finding 8, because Home takes over some of the menu's job.

### 16. Demo and error page gaps (quick fix)
- **Onboarding › Documents fails in the demo:** "This page could not load. The service may be starting up…", because the demo router has no answer for it. This breaks the demo's "every role" promise.
- **The workspace error page always blames start-up:** it gives the Render cold-start reason for every failure. Keep that text for timeouts, and use "Something went wrong on this page. Try again; if it keeps happening, tell IT." for the rest.
- **The Access denied page:** it uses the display font and offers "Sign out" as its second action (see UX #7). Offer only "Go to your home".

---

## How each journey reads now

| Journey | Steps clear? | One next action? | Phone |
| --- | --- | --- | --- |
| Manager invites and approves a dispatcher | Yes: invite link, then the review queue, then the decision panel | Yes on the review; the invitation list can't tell nameless links apart (14) | Fine |
| IT setup and removal checklists | Mostly; alerts don't point to their step (3) | No: Check Google and Refresh lead the header (7) | The checklist starts below two alerts (3) |
| IT help requests | Yes, with a strong identity guard | No: eight actions at one level (10) | Not measured |
| Safety, lead to road-ready | Each page yes, the whole path no (9) | Only on Getting ready (7) | Tabs help |
| Claims manager, Telegram report to claim | Report → Start a claim is clear | Five equal buttons on a report (10); the claim page's next step is hidden (7) | The claim page is too long (12) |
| GM home and reports | Clear, but home and Reports repeat each other (11) | Yes: each count opens its list | Not measured |
| Administrator home | Work is listed twice (11, UX #2) | "Needs you" works well | Long (UX #2) |
| Team lead's pages | Clear and short | Yes ("Assign", "Request promotion") | The table is cut off at 1366 (UX #5) |

---

## Top 5 for you to decide

1. **A "Next step" in every record page's header** (finding 7), with **one decision block** (finding 10). This is one Design System section covering every department's record pages. It gives the biggest gain for everyday work and for new staff.
2. **One Home per role**, built on section 67, including a home for the claims manager (finding 8). Do it together with UX #2's admin home fix, and remove the repeats in finding 11.
3. **The Safety driver's stage strip and one status vocabulary** (findings 9 and 1). Fix Luis's "Cleared"/"Getting ready" mismatch now as a quick fix; the strip is a Design System section.
4. **Tabs on the claim page for phones** (finding 12). This is a small Design System section that copies the driver page's pattern.
5. **A quick-fix slice, with no design needed:** the not-found page (2), IT alerts that name their step (3), role labels and short application numbers (4), button names and "Assign drivers" (5), and the demo Documents gap (16). Trimming the page text (6) can follow page by page.
