# IT links that opened nothing: code review (Dec 22, 2026)

Change: 3f713a26 (Accounts register names, team lead sign-in cards on the IT tasks board, dead links in the visual check), reviewed as 623ea3a7..83841c1e. No rules sheet: a fix, reviewed against docs/areas/it.md. Reviewers: engineer, architect, database, security, privacy, tests, wording, then UX and accessibility with demo screenshots at 1920, 1366 and 390px (no sideways overflow). Database, security and privacy found nothing.

**Verdict:** ready to merge after the Should fix items. No Blockers.

## Should fix (all fixed)
1. The register told IT to ask the manager to close an account, which only IT does, on the removal. IT now reads: finish the removal in IT tasks; with none, ask the manager to request one. Recording a shared address or number is its own sentence.
2. The new check found dead links in the demo: two notices named another manager's applicants, and owner-operators had ids of their own (the API answers the driver's). The records are fixed and tested, not added to the baseline.
3. A link that crashed or gave no answer was only printed. A server error is now a problem everywhere, also when the page crashed after it began to answer (tried on a page made to fail); no answer is a problem in the demo and only printed on staging. The self-check says so and prints what was found before it stops.
4. The visual baseline still tolerated three fixed problems; removed after a full run (280 page loads and 217 more links: nothing new).

## Later, done with the fixes
The seat line links its account; the End seat sentence is plainer; the demo test checks that the list a sign-in opens shows it.

## Later, in the review log
A finished sign-in card opens the whole Finished list; canOpenMember untested on setup, leave and help answers; two older copies of the "may open a dispatcher's page" rule (keep the emergency administrator's exception); register names look like plain text until hover; and, older than this change, a badge and long emails that spill at 390px, and Create sign-in shown twice on phones.

## Pass 2 (ae4e4cd6)
Engineer, tests and UX (with wording): every fix holds, no new Blocker or Should fix. One Later item, older than this change: an account a finished removal never listed stays "Still open for someone who left", and nobody has a step to record it closed.

## Dropped
The log rows still open (bookkeeping, done with the fixes); the administrators' sentence (older, and they can open the page it names); the deploy overlap (administrators briefly read IT's words; nothing breaks).
