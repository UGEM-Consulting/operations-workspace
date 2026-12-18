## Testing section 80, slice 2 (Co-driver on an open claim) on staging

**Deployed:** dev with branch `claude/section-80-slice-2` merged (no migration in this slice); the API (Render) and the web (Vercel).
**Before you start:** Settings › Claude › Claims › Co-driver for claims on (from slice 1). Have an open cargo claim started from a Telegram report (slice 1's test claim will do), with a formal claim received date set in Key dates, and a second claim you can put under a litigation hold.

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Claims manager | Open the open claim, then Co-driver | "Reading C-… · Cargo", and Where does it stand?, What's blocking filing?, Fill in details | Computer |
| 2 | Claims manager | Press Where does it stand? | What to do next; the 30 and 120 days quoted as the dates Key dates shows. No dollar cost | Computer |
| 3 | Claims manager | What Claude read | The driver, dispatcher, broker's contact and names in notes as [name n], the load as a mark; the broker and insurer by name; amounts as numbers; "Insurer’s claim number: yes/no"; never a file name | Computer |
| 4 | Claims manager | Press Fill in details | A card "Edit details, N changes", each with "Was: …" struck through; never Kind | Computer |
| 5 | Claims manager | Press Open Edit details | Edit details opens with those fields filled, each "From Co-driver · Was: …", and the save bar counting them | Computer |
| 6 | Claims manager | Change one marked field, Save, look at the timeline | "Details changed · filled by Co-driver, checked by <you>: …" naming only the fields you kept as filled | Computer |
| 7 | Claims manager | Ask another question, then Save as a note on C-…, edit the text, Save note | "Saved as a note on C-…"; the timeline shows "Note · from Co-driver, checked by <you>" with your text | Computer |
| 8 | Claims manager | Put the second claim under a litigation hold, open it and Co-driver | "C-… is on hold: Co-driver doesn’t read it…", no chip; general questions still answer | Computer |
| 9 | Claims manager | Start a conversation on a claim, put that claim on hold, remove the chip and ask again | "C-… was put on hold since this conversation began. Start a new conversation…" with New conversation; nothing counted | Computer |
| 10 | Claims manager | On a phone, open a claim and ask Fill in details | The card says "Open on a computer to fill in", no button | Phone |

**Edge cases from the rules sheet**
- [ ] Ask "change the status to closed" or "set the reserve to 20,000" → the answer says it can't; nothing of the kind is prepared.
- [ ] Have someone change Where on the claim after Co-driver answered, then Open Edit details → "C-… changed since Co-driver read it… Left as they are now: where."
- [ ] A closed claim → no Fill in details suggestion; a card says a closed claim can't be changed here.
- [ ] A claim in suit → the same as on hold: never read.

**Not on staging:** nothing.

**Send back:** the step number and what you saw, one line each.
