# Section 87, Accounts register, act from the row: design review (Dec 22, 2026)

Rules sheet: docs/workflow/sheets/section-87-register-actions.md. Screens: Design System section 87 (8 Register*Screen; source copy docs/register-actions/pages98.cjs).

## Pass 1
- **Reviewers:** UX, accessibility, wording and architect (always); security (new routes); database (a migration). Not privacy: nothing goes outside, and security and database raised what is kept.
- **Judge:** 43 findings merged into 15 Should fix and 6 Later. No Blockers, none dropped. All 21 were fixed in the design:
  - The dialog promised that a compare page catches a live account, also for accounts nothing reads.
  - An open removal that doesn't list the account had no row.
  - Accounts at another company already have their own Record as closed.
  - Held by 2 people gave advice that can't work for IT setups.
  - Which answer wins: mailbox, closed, or a later removal.
  - Closed answers outlived the deleted person.
  - The API decides the reason and the button; what slice 1 shows before slice 2.
  - After a refusal the same button was still offered.
  - Recording again kept the old checker and note.
  - Focus, and a lasting line saying what was recorded.
  - The phone screen, wording, an empty message above a match, Over by 1, and the missing alert.

## Pass 2
Each reviewer checked its own findings: all fixed, no Blockers. The fixes brought new points, fixed in the design without a third pass, as review-panel.md says:
- An account at another company holds an email and a number with one status: the dialog names both (four reviewers).
- Its own note is never touched, and it is opened again only on the person's page.
- A closed record there never makes someone who changed company a holder.
- What "a read covers it" means, for an email and for a number.
- The order of the Held by 2 people lines, and one for accounts at another company.
- Focus and the note after a refusal, the "Not checked" lines on the phone, the emergency administrator's links, Open setup in slice 3.

## For the build
- Look for any closed answer no record names when a leaver is deleted, not only their current values.
- When one save closes several people's records, lock the members in id order.
- Section 88 closes the same record when a removal finishes: share the rule.

## The user's choices (defaults on the sheet)
1. Two finished IT setups with one number: shown, not counted (recommended), or counted, so the count may never reach 0.
2. Record as company mailbox on a row whose open removal lists the account: removed (recommended), or kept with a warning.
3. Record as closed: note optional (recommended), or required.
4. Record as closed: IT specialists and administrators (recommended), or administrators only.
