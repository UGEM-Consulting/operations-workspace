# Section 101 slice 2 review: Add one person and Add one existing driver (Dec 30, 2026)

Range 4aae1685..626fc0f8. Reviewers: review-engineer (with the architect's questions) and review-ux (with the accessibility checks). No judge: both found the same main problems and agreed.

**Verdict:** no Blockers, 3 Should fix, 3 Later, all fixed. The fixes were checked by the building session in the live demo, not by a second pass of the reviewers.

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Should fix | After a same-name refusal, Enter in any field pressed "They're different people, add them", so a duplicate could be added | the button no longer submits by itself; Enter always means the main button |
| 2 | Should fix | An unanswered question about an email or number was said at the top, away from the question | said beside the question, which takes the focus |
| 3 | Should fix | Whose an email or number is or was wasn't read out when it appeared | a status line that is always there |
| 4 | Later | "They're different people" could stand under a refusal it doesn't answer | cleared with the refusal |
| 5 | Later | The answer button was 32px high on a phone | 40px |
| 6 | Later | A group's description wasn't linked to the group | linked |
