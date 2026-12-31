# Section 104, sign-up links for new staff: design review

Dec 31, 2026. `/review-design` on the rules sheet (docs/workflow/sheets/section-104-sign-up-links.md) and the screens (docs/sign-up-links/pages115.cjs), drawn again after the user chose one link per person that the person fills in. Reviewers: UX, accessibility, wording, architect, security, database, privacy; then the judge. Nothing is built.

**Pass 1:** no Blocker, 26 Should fix, 9 Later (S104-D-38 to S104-D-72 in docs/workflow/review-log.md). All are fixed in the sheet and screens; slice 1 is cut in two parts.

**Pass 2 (the fixes only):** the same seven reviewers. No Blocker; the fixes left or caused 8 Should fix and 3 Later points (S104-D-73 to S104-D-83). All are corrected. They were small and agreed, so the design session checked them itself, without a second judge or a third pass.

What changed most:
- The person gets a short code after signing up and gives it to the administrator. Approve needs it, so a stranger who typed the right name can't be approved by mistake.
- An IT specialist can't start from a link. The roles a link can be for are named, in one list in the API.
- When sending fails, what the person typed stays, and sending again never signs them up twice.
- Names, emails and password hashes go when a link ends, by a job that runs whatever Keeping records says.
- No Telegram message: the person's code is the notice, and Needs you shows who waits.

## Judgement calls for the user
| Question | Options | Recommended |
|---|---|---|
| Approve with the person's code? | yes, or a plain Approve | yes: the name and email alone prove nothing |
| May a link be for an IT specialist? | no, or yes | no: IT can make other people's accounts |
| A Telegram message when someone signs up? | no, or yes | no: the person sends you their code |

---

# The first drawing (replaced)

## Section 104, setup links for staff accounts: design review

Dec 31, 2026. `/review-design` on the rules sheet (the sheet at 71e1ef49) and the screens (pages115.cjs at 71e1ef49). Reviewers: UX, accessibility, wording, architect, security, database, privacy; then the judge. Nothing is built, so every finding is a gap in the design.

**Pass 1:** no Blocker, 22 Should fix, 9 Later. All 22 were fixed in the sheet and screens, and 8 of the 9 Later points too. The rows are in docs/workflow/review-log.md (S104-D-1 to S104-D-31).

**Pass 2 (the fixes only):** the same seven reviewers. 21 of the 22 were fixed and one had a gap; the fixes caused 5 new Should fix points. No Blocker. All 6 (S104-D-32 to S104-D-37) are corrected in the sheet and screens; they were small and agreed, so the building session checked them itself, with no second judge and no third pass.

What changed most:
- What an account may do while a link waits is now written down, Sign in with Google included.
- Saving is refused when someone else is signed in in that browser, and it ends every other session.
- New link is in Edit only, and not while something there is unsaved. Cancel link is gone: New link, or turning the account off, already ends a link.
- Copy message is the one main button of the link window.
- Drawn since: checking and unreachable, passwords that don't match, what New link shows, reset links in each state, and IT's window.
- Slice 1 is split in two: the link and its page, then Staff accounts.

**Left for later (S104-D-25):** nothing outside the list tells an administrator that a link expired.

### Judgement calls for the user
| Question | Options | Recommended |
|---|---|---|
| Tell administrators when a new administrator uses their link? | when it is made and when it is used, or only when it is made | both: whoever opens the link also sets up the authenticator |
| IT's team lead sign-ins | keep the password for now, or build slice 4 | for now, keep it: an expired link would need an administrator |
