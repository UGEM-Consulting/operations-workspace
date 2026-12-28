# Visual check reliability: code review (Dec 25, 2026)

**Range:** 2f28b283..25674747. **Reviewers:** engineer, architect, then the judge (one script, a development-only setting and a CI time limit: no page, API or data).
**Verdict:** ready to merge after the Should fix items. No Blockers. All six are fixed in the commit after the review.

**After the review:** the user took the check out of CI (Dec 25), so item 2's time limit went with the job; its early stop stays. The browser connection became a pipe after pass 2.

## Should fix
1. **test-gap:** a page that hangs was measured as the page before it and passed; the menu read could take the previous role's menu. Fixed: `open` uses the browser's answer to the navigation, and a menu is read only from a page that opened.
2. **deploy-overlap:** the 20-minute limit sat on the job, where `continue-on-error` doesn't cover it. Fixed: 18 minutes on the step, 30 on the job; the check stops after 4 pages that never opened and says what it had found.
3. **test-gap:** on staging a page that never drew was only printed and its browser errors dropped. Fixed: it is a problem there too, with its first error.
4. **test-gap:** two runs started together could choose the same port. Fixed: when this run's own demo ends, the run ends.

## Later (fixed too)
5. **test-gap:** links that recovered weren't named, and a server error could be reported as no answer.
6. **test-gap:** a lost answer to the dead-page question counted as a live page.

## Dropped
None. The reviewers' four overlapping pairs were merged.
