## Testing section 81, slice 1 on staging (Co-driver: streaming, ticks and Copy, reasons, How Co-driver did)

**Deployed:** dev at `<commit after merge>`. It needs the API deployed (Render) and the web (Vercel); staging deploys both from dev on its own. The API has a migration (CoDriverReasons1793800000000), which runs on start.
**Before you start:** Settings › Claude › Co-driver on, with the Claude key connected (sign in as Administrator). Have one open help request with a few steps' worth of problem (for example "the RingCentral app says too many attempts"), made by a test staff member in the staging Telegram test group. Use only fictional names.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | IT specialist | Open the request, open Co-driver with its chip, press "What might be wrong?" | The answer fills in as it is written: "What might be wrong" first, then each step one at a time, with "Writing…" and Stop under it. No half sentences. When it ends, the meta line says what was read and shows no cost (an administrator sees the cost after it) | Computer |
| 2 | IT specialist | Tick step 1, then reload the page and open Co-driver again | Step 1 stays ticked and struck through; the heading says "1 of N done" | Computer |
| 3 | IT specialist | Press Copy on step 2, then Copy steps, and paste each into a note | "Step 2 copied", then "Steps copied"; the paste is the step's words, then all steps as numbered lines | Computer |
| 4 | IT specialist | Ask another question and press Stop as soon as the first part shows | What showed stays, with "Stopped: this answer isn't finished. It counts as a question." and Ask again; today's count went up by one. This checks that Stop reaches the API through Vercel mid-answer | Computer |
| 5 | IT specialist | Ask again and press Stop before anything shows | "Stopped. If no part of the answer had shown yet, this question doesn't count."; today's count is back where it was | Computer |
| 6 | IT specialist | On a finished answer press Not useful, tap "Didn't fix it", then type a short note and press Add the note | The five reasons show; the tapped one is marked with a tick and "Noted for How Co-driver did"; the note saves | Computer |
| 7 | IT specialist | Press Useful on the same answer | The reasons go away | Computer |
| 8 | Administrator | Settings › Claude, Co-driver card, How Co-driver did | This month's questions, Useful, Not useful by reason, By page, and the note from step 6 (if you marked Not useful again) | Computer |
| 9 | IT specialist | Steps 1 and 6 on a phone | The answer fills in full screen; each step's checkbox and Copy are easy to tap; the reasons wrap without sideways scrolling | Phone |

**Edge cases**
- [ ] A note that looks like a password ("my password: …") → "This looks like a password or code. Remove it first." and nothing is saved.
- [ ] A question with a password, asked while streaming → refused before anything shows, as before.
- [ ] Any patterns this week? on IT tasks › Help → comes whole (patterns don't stream), as before.
- [ ] What Claude read on a stopped part-answer → shows exactly what was sent.
- [ ] An IT specialist opens /settings/claude/co-driver → not found (administrators only).
- [ ] On a request where the answer says to unlock or reset, "Check who it is first" shows above the steps while they are still being written.
- [ ] The answer arrives part by part on staging (through Vercel), not all at once at the end.
- [ ] The morning plan on the home page shows no cost to an IT specialist; an administrator sees it.

**Not on staging:** nothing; every step can be tested there. An older API (no `can`) was checked in the live demo only.

**Send back:** the step number and what you saw, one line each.
