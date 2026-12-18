## Testing section 81, slice 3 on staging (Thinking Quick or Careful, Ask again, more carefully)

**Deployed:** dev at `<commit after merge>`. Staging deploys the API (Render) and the web (Vercel) from dev on its own. The API runs one migration on start (CoDriverEffort1793820000000).
**Before you start:** Settings › Claude › Co-driver on, with the Claude key connected (sign in as Administrator). You need one open help request. Each question here costs a little (Careful about twice Quick).

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Settings › Claude › Co-driver | "Thinking" with Quick chosen, and Careful explaining about twice the cost, with the month at the limit both ways | Computer |
| 2 | IT specialist | Open a help request, open Co-driver, ask "What might be wrong?" | An answer; under it, "Ask again, more carefully" | Computer |
| 3 | IT specialist | Press Ask again, more carefully | The same question again, labelled "Asked again, more carefully", answered a few seconds slower; the day's count goes up by one; no Ask again, more carefully under this one | Computer |
| 4 | IT specialist | Mark the careful answer Useful | Noted | Computer |
| 5 | Administrator | Settings › Claude › How Co-driver did | "The Thinking test: first answers only": Quick with the first answer, "Asked again, more carefully" apart with "helped 1 of 1" | Computer |
| 6 | Administrator | Settings › Claude › Co-driver › Thinking: Careful, Save | Saved; reload shows Careful | Computer |
| 7 | IT specialist | Ask Co-driver anything | Answered (a few seconds slower) | Phone |
| 8 | Administrator | How Co-driver did | A Careful row with today, apart from Quick | Computer |
| 9 | Administrator | Thinking back to Quick, Save | Saved (staging keeps Quick until the 2-week test is planned) | Computer |

**Edge cases**
- [ ] At the day's limit, Ask again, more carefully is refused like any question ("You’ve asked today’s …").
- [ ] On IT tasks › Help (patterns), no Ask again, more carefully.
- [ ] Ask again after removing the page chip reads the page the first answer read, not the new state of the chip.
- [ ] The IT specialist never sees a cost on answers; the administrator does.

**Not on staging:** nothing; every step can be tested there.

**Send back:** the step number and what you saw, one line each.
