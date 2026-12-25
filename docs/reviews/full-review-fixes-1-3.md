# Review: full review fixes 1–3 (Dec 25, 2026)

REL-2 (leftover-file clean-up), REL-3 (recovery codes without the key) and AIC-1 (names sent to Claude), range 2f28b283..bc674fab. Seven reviewers (engineer, architect, security, privacy, database, tests, and wording covering UX and accessibility) and a judge.

**Verdict:** ready to merge after the Should fix items. No Blockers.

## Should fix, all fixed
1. **Legal names were missing from the known-names list.** Names on hand-added records, corrected details and drivers' applications could reach Claude when typed in someone else's ticket. Added, with Telegram usernames people gave and the capitalised words of what drivers typed as other names. The name as a file wrote it stays out: it can hold a company's words.
2. **Pages still promised more than masking does.** Co-driver, Co-driver for staff, note drafts and Settings › Claude now say the names the workspace knows are hidden and another name can still be in it.
3. **One stop rule was untested.** Three recorded files and four without a record now stop the clean-up; three and three clean it.

## Later
Fixed with them: folder counts in the log, a log line while files wait two weeks, the operator's steps in docs/areas/safety.md, the claims video sentence, the IT help rows, "Many stored files".

Open:
- Keeping records counts a file as deleted when storage refused to delete it. The clean-up used to remove it a day later; now after two weeks, or by hand when more than 20 are left. Keeping records should notice and try again.
- Tests: a missing (not replaced) two-step key; Co-driver for claims with a driver known only to Safety.

## Pass 2 (the fix commit 6acfa057): no Blockers, all fixed
- What drivers type as a middle or other name counts only when it reads as a name, 1 to 3 capitalised words. A sentence is left out whole, so it can't hide ordinary words for everyone. A name typed in small letters or inside a sentence isn't learned.
- Usernames are read from t.me links too, and hidden before codes, so one like aizada_t9 is hidden whole.
- Extensions after "ext" are hidden in questions and tickets too, as the pages already said.
- The leftover-file steps now say to go by the file's id, never its date.
- The last wording: checklist steps, Co-driver for staff, questions, System health.
