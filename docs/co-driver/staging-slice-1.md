## Testing section 76, slice 1 (IT guides and the Settings › Claude cards) on staging

**Deployed:** dev at the merge of `claude/ai-assistant-design-83ee79`. Deploy the API (Render) first, then the web (Vercel): the IT guides links answer 404 until the API has its routes.
**Before you start:** staging needs its Claude key for step 5. Have one removal checklist open, with the email choice Archive (any fictional person who left).

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Administrator | Admin › Settings › Claude | "Every use" table first (Keyword checks, Translations and drafts, help sorting "On Settings › IT", Draft IT guides, Co-driver); an IT and admin card; a Co-driver card with the steering-wheel icon, both Co-driver switches off; How Anthropic handles what is sent | Computer |
| 2 | Administrator | On IT and admin, turn on Draft IT guides with Claude, set 5, Save; then change the limit to 6 and Save again without reloading | Both saves succeed (no "changed since you opened them") | Computer |
| 3 | IT specialist | IT tasks › IT guides (button at the top of IT tasks) | 15 steps; removal's Google Workspace three times (Archive, Suspend, Delete); every one "No guide" | Computer |
| 4 | IT specialist | Write on Google Workspace · Removal · Archive: type two lines, Save | "Guide saved, not checked yet"; state Not checked | Computer |
| 5 | IT specialist | Open Google Workspace · Removal · Delete, press Draft with Claude, open What Claude read | Numbered steps in the box; What Claude read shows only the checklist, step and "Delete the account", no names | Computer |
| 6 | IT specialist | Open the removal checklist from Before you start | No "How to do it" on the email step yet (not checked) | Computer |
| 7 | IT specialist | Back in IT guides, open the Archive guide, press Mark as checked; reload the removal checklist | "How to do it · Checked by …" on the Google Workspace step; it opens to your two lines | Computer |
| 8 | IT specialist | Edit the Archive guide (add a word), Save; reload the checklist | The guide is Not checked again and gone from the checklist | Computer |
| 9 | GM | IT tasks › IT guides | Read only note; every button says Read; no Save, no Draft | Phone |
| 10 | Dispatch manager | Open /it/guides | "Access denied" | Phone |

**Edge cases from the rules sheet**
- [ ] Administrator sets the IT and admin limit to 1, IT drafts once → the next draft shows no Draft with Claude button (reload), or "This month's 1 IT and admin uses of Claude are used"
- [ ] Two windows on the same guide: save in one, then save in the other → "This guide changed since you opened it. Reload the page and try again."
- [ ] Draft with Claude switched off → no Draft button on any guide
- [ ] Co-driver switch on → nothing else changes in the workspace (the chat comes in slice 2)
- [ ] Emergency administrator → can't save or check a guide (403); was covered by the API test, check only if the account is set up on staging

**Not on staging:** a failed or timed-out draft (its use is given back) and the rollback refusals are covered by apps/api/test/it-guides.integration.spec.ts in CI.
