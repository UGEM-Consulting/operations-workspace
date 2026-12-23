## 90. System health: late and switched-off jobs — drawn Dec 22, 2026, revised after its design review the same day, approved Dec 22 with the defaults and the list limits
Rules sheet: docs/workflow/sheets/section-90-late-and-off-jobs.md. Findings 1, 6 and 7 of the System health review.
- **JobHealthNeedsLookScreen:** the banner names the jobs that need a look, which come first in the list, with what to do beside them. A job turned off is grey and says where.
- **JobHealthWorkingScreen:** green only when every job that is on and set up runs on time.
- **JobHealthAllJobsScreen, JobHealthOutageScreen:** no list grows without a limit: the jobs that need a look, 10 at most, and 10 messages; the rest behind one line.
- **JobHealthLostSetupScreen:** a setting lost in a deploy: No longer set up, in red. Staff alerts still sends its emails and says so.
- **JobHealthStatesScreen:** every state a job can show, with its line.
- **JobHealthHomeScreen, JobHealthNeedsYouRowsScreen:** one row for all jobs at the top of the administrator's Needs you; Keeping records alone sits below overdue work.
- **As built (slice 1):** on a phone the badge sits at the top right of each job, with its lines below, instead of the stacked rows drawn: it reads better (code review, Dec 22).
- **Phones** (JobHealthPhoneScreen, JobHealthPhoneWorkingScreen, JobHealthPhoneListScreen, JobHealthHomePhoneScreen): the jobs that need a look, the rest behind one line; buttons under the text.
