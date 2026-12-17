## Testing section 80, slice 1 (Co-driver for claims) on staging

**Deployed:** dev with branch `claude/section-80-slice-1` merged; it needs the API deployed (Render, which runs the ClaimsCoDriver migration) and the web (Vercel).
**Before you start:** as Administrator, turn on Settings › Claude › Claims › **Co-driver for claims** and save. In the staging Telegram test bot's driver group, send `/claim` with a short message in Russian that names a fuel stop, a load number of 6 digits, a phone number and a plate, for example: `/claim Задел столб задом на заправке Love’s в Амарилло. Груз 447655, звони 555-0142, номерной знак TX 7KR 221`. Add one photo.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Claims manager | Open Insurance › Claims | A Co-driver button at the bottom right | Computer |
| 2 | Claims manager | From Telegram › the new report › Start a claim, then open Co-driver | "Reading R-… · the report on this form", and a button "Fill in the form from R-…" | Computer |
| 3 | Claims manager | Press "Fill in the form from R-…" | An answer, then a card "Fills in on New claim" with Kind, Where, What happened and Load number; under the load number the words of the message it came from. No dollar amount anywhere | Computer |
| 4 | Claims manager | Press What Claude read | The driver as a role, the load number as [number 1], the phone as [number 2], the plate as [code 1]; no name, no phone, no plate, no group name | Computer |
| 5 | Claims manager | Press Fill in the form | The form fills: Kind, Where, What happened, Load number, each marked "From Co-driver"; a blue note above the form. Driver, truck and MC are as the report gave them | Computer |
| 6 | Claims manager | Change Where by hand | Its "From Co-driver" mark goes; the others stay | Computer |
| 7 | Claims manager | Press Start claim, then look at the claim's timeline | "Claim started · filled by Co-driver, checked by <you>: kind, what happened, load number" (not where, which you changed) | Computer |
| 8 | Claims manager | Open Co-driver again on that report's New claim (from the browser's back button) and ask anything | "R-… is already in C-…", with Open C-… | Computer |
| 9 | Claims manager | On a phone, open New claim from another report and its Co-driver | The chat is full screen; the card says "Open on a computer to fill in" with no button | Phone |
| 10 | GM | Open Insurance › Claims | No Co-driver button | Computer |
| 11 | Administrator | Open Insurance › Claims, then IT tasks | The claims Co-driver on Insurance ("Claims · fills in, you save"), IT's Co-driver on IT tasks; each keeps its own conversation | Computer |
| 12 | Administrator | Ask the claims Co-driver anything | The answer shows "about $0.0…" (administrators only) | Computer |
| 13 | Administrator | Settings › Claude › Claims | The Co-driver for claims row with this month's questions and cost; IT's Co-driver count unchanged by the claims questions | Computer |

**Edge cases from the rules sheet**
- [ ] A report with only a photo (no words) → "R-… has only photos or files…"; no question is counted.
- [ ] A report marked Not a claim → "A report marked Not a claim can’t start one."
- [ ] Type a password in the question (for example "my password: Xy7!pq9Lm") → "This looks like a password…"; not kept in the chat.
- [ ] Set "Each person a day" to 1, ask twice → "You’ve asked today’s 1…"
- [ ] Ask "change the status to closed" or "set the amount to 20,000" → the answer says it can't; no such field is filled.
- [ ] Turn Co-driver for claims off → the button goes from Insurance pages; IT's Co-driver is unaffected.

**Not on staging:** nothing; Claude's key and the Telegram test bot are on staging.

**Send back:** the step number and what you saw, one line each.
