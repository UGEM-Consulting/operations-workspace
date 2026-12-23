# Section 88, Closing emails at other companies: design review (Dec 22, 2026)

Rules sheet: docs/workflow/sheets/section-88-other-company-emails.md. Screens: Design System section 88 (19 OtherEmails*Screen; source copy docs/other-company-emails/pages99.cjs).

## Pass 1
- **Reviewers:**
  - always: UX, accessibility, wording and architect;
  - security: two new routes; database: locks, activity entries and the deploy overlap; privacy: who sees why an email is kept.
- **Judge:** no Blockers. 21 Should fix and 5 Later.
- **The Should fix findings, all fixed in the sheet and screens. The main ones:**
  - Another company's result could be read as the main email's. It now has its own activity event with the account's id.
  - A kept email stayed open to the leaver, who may know its password. IT now records that it was changed.
  - The alias wording could lead IT to close a staying person's account.
  - The last row completed the step on its own. Rows now only record, as section 84's seats do.
  - Who keeps an email open is one rule, by address.
  - The rows, phone layout and slice 2 screens now follow the built pages.
  - That MC's Dispatch group moved to slice 2.
- **Later:** three fixed too. Two are older and on the Later list: long addresses in dialog titles, and Co-driver's masking of bare extensions.

## Pass 2: the fixes
Two reviewers, not seven: UX (also for accessibility and wording) and architect (also for security, privacy and database). No separate judge; the author checked the findings.
- No Blockers, 8 Should fix, all fixed in the sheet and, where they show, the screens. They cover the forwarding and hand-over lines, undoing "password changed", an address changed while Google works, a hand-over that falls through, emails shared but not handed over, a real Suspend against nobody asked, the register's state for a kept email, and slice 2's route.
- These last fixes were not reviewed again: a third pass is only for a Blocker.

## For the user
1. One choice for all emails, or one each? Recommended: one.
2. Completed waits for every email, or may IT complete with some open? Recommended: waits.
3. A kept email waits for "password changed", or only a reminder? Recommended: waits.
4. Restore at another company by hand, or by button? Recommended: by hand.
