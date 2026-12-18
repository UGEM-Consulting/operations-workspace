# Panel trial: /review-design on section 82 (Refusing applicants who already work here)

**Design:** the rules sheet on `claude/already-here-refuse` (e1ebaa7) and its 20 screens (pages93.cjs), after the section's own design review and two outside reviews. Screenshots were rendered from the Design System preview: phone screens in a real 390px frame, pages at 1440 and 1366, and dialogs at 760.

**Reviewers run (7):**
- UX, accessibility, wording and architect: always run on a design.
- Privacy: applicant data and a phone hash.
- Security: new manager actions and refusals.
- Database: the sheet adds a migration.

The judge ran after them. This was a review only: nothing in the section was changed.

**Verdict:** approve once the sheet and screens take the Should fix items. 0 Blockers, 17 Should fix, 10 Later, 6 dropped.

**What it adds after three earlier reviews.** The top four are about how the build would actually behave, not about how the screens look. Each was raised by two to four reviewers independently, and the judge confirmed each against today's code:
1. A stop would roll back together with its own 409. `verify()` refuses by throwing inside its transaction, so "Earlier stopped" and the 3-phone lock would never happen.
2. The sheet is wrong about the older web during the deploy. It would call a code refusal "You already have an application" and a Submit refusal "changed in another tab", and a STOPPED status would remove Revoke.
3. The HMAC secret for phone hashes isn't named, validated or put in the deploy steps.
4. The let-through is stored on the invitation, not on the stop. The dialog's phone is never checked against the number that was stopped.

## Ranked findings (the judge's list)

### Should fix
1. **[refusal-order]** A stop, the used code and the phone hash roll back with their own 409. They must commit before the refusal, with a test.
2. **[deploy-overlap]** "During the deploy" misdescribes the older web. Keep the status, add an optional `stop` field, and give the 409s reason codes.
3. **[security-boundary]** Name the phone-hash secret (for example PHONE_HASH_KEY), validate it, set it on Render before the API deploys, and say that rotating it resets the counts. *Your choice:* count different matched people instead, which drops the hash and the secret.
4. **[db-integrity]** Keep the let-through on the invitation_stops row and drop the readable letThroughPhone. The server checks that the draft phone's hash equals the stopped one.
5. **[privacy-scope]** The same-name card shows another MC's records (MC, legal name, left date). Apply point 3's scope rule.
6. **[design-mismatch]** Invitations is drawn from the old screen: Submitted instead of Sent, no Expired or Revoked tabs, and cut-off tabs at 390.
7. **[design-mismatch]** Approve is drawn disabled. The built page keeps it enabled and shows a message on the rail.
8. **[wording]** The coming-back tick is reworded, and starts unticked where the built one starts ticked.
9. **[missing-state]** The same-name table loses its Open button at 1366 and 1440.
10. **[missing-state]** Not drawn: the picker for two people who left, and mixed email or phone and name matches.
11. **[missing-state]** The locked let-through dialog, and what the count does after a let-through.
12. **[duplicated-rule]** The approval question is worked out in both the web and the API, and the section adds four branches to both. One predicate for "here now".
13. **[wording]** The earlier stop and the let-through each have several names, and the stop line is unlike today's tag.
14. **[wording]** "Promote" is said of an Active dispatcher.
15. **[accessibility]** The refusals at the code and at Submit aren't announced, and focus is lost.
16. **[accessibility]** Let them send and Undo lose focus and have no screen-reader context.
17. **[role-scope]** The routes, BFF entries and scope check for the new actions aren't stated, and the emergency administrator is missing.

### Later
- invitation_stops foreign keys and its Keeping records entry.
- Approval when an earlier stop's record was deleted.
- The earlier-stopped review at 390.
- Slice 3 as a warning only.
- Dropping Undo.
- Partial unique indexes.
- One migration per slice.
- 32px row actions.
- "Let the latest send" and "belongs to".
- A menu count for stops waiting.

### Dropped by the judge
- Create with options as a lookup tool.
- The readable phone in the draft (covered by 4).
- Taste in a row label.
- A slice estimate.
- A small wording drift.
- Two items merged into 5 and 6.

## Cost and time
7 reviewers and 1 judge, about 0.9 million subagent tokens, about 2½ minutes for the reviewers and 2 for the judge, plus about a minute to render the screenshots.
