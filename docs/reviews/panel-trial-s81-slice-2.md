# Panel trial: /review-code on section 81 slice 2

**Change:** section 81 slice 2, IT guides for each kind of help request and Save as a guide from Co-driver (ad21b64..a08df71, 15 files, +265/−45). The trial reviewed the code **before** its own review fixes (b0ba414), so the panel's findings can be compared with what the earlier review found.

**Reviewers run (all 9, picked by path):** engineer and architect (always), database (migration), security (BFF policy), privacy (Co-driver), tests (code), UX, accessibility and wording (pages). Then the judge. No screenshots, so the page reviewers read the code only.

**Verdict:** ready to merge after the Should fix items. 0 Blockers, 13 Should fix, 8 Later, 7 dropped by the judge.

## Compared with the earlier review (b0ba414)

| What b0ba414 fixed | Found by the panel? |
|---|---|
| No guide saved from a restore step | yes (engineer) |
| The removal's own email choice | yes (engineer, UX) |
| 409 reloads the guides in the dialog | yes (UX, wording) |
| Saving over a checked guide says it will be Not checked | yes (engineer, UX, wording) |
| "From the Co-driver" label | yes (wording, UX) |
| Added steps carry on the guide's numbering | **no** |
| One test assertion tightened (the help guide sent exactly once) | yes (tests) |

**Found by the panel and still open on dev today** (checked against origin/dev b0ba414):
- **Privacy:** a guide saved from a Co-driver answer isn't masked when it is saved. Names the workspace doesn't know, and text Claude read in a screenshot, can end up in a checked guide that goes to Claude on every later ticket of that kind and that the GM can read.
- **Tests:** the "never an unchecked guide" test can't fail, because its unchecked guide is a different kind from the ticket's. The HelpGuides rollback refusal has no test. Nothing tests the 3-guide cap together with a kind's guide.
- **Wording:** the kind is lower-cased in its description ("…about ringcentral"). A mark is explained as "a name Co-driver never saw", but marks also cover emails, codes and numbers. The demo says "Sign-in" where the API says "Sign-in or password".
- **Phone:** the two IT guides tabs have no shortLabel at 390px (needs a screenshot to confirm).

## Ranked findings (the judge's list)

### Should fix
1. **[privacy-scope]** Save as a guide stores and later sends Claude's steps with no scan for unknown names or text read from a picture. Fix: run the body through maskForCoDriver with the known names when it is saved from an answer, and say plainly what isn't hidden. *(plausible)*
2. **[missing-state]** Saving over a checked guide silently unchecks it. *(fixed in b0ba414)*
3. **[missing-state]** A restore step's answer is saved into the new-account setup guide. *(fixed in b0ba414)*
4. **[missing-state]** The removal email step's guide choice defaults to Archive. *(fixed in b0ba414)*
5. **[stale-version]** A 409 in Save as a guide loses the steps IT edited. *(fixed in b0ba414)*
6. **[accessibility]** The IT guides tabs have no shortLabel at 390px. *(plausible)*
7. **[wording]** "Drafted by Claude" doesn't match the sheet's "From the Co-driver". *(fixed in b0ba414)*
8. **[wording]** A mark is explained as a name only.
9. **[wording]** The kind label is lower-cased.
10. **[demo-gap]** The demo labels SIGN_IN "Sign-in".
11. **[test-gap]** The kind-guide test can't fail without the HELP exclusion or the checked filter. *(half fixed in b0ba414)*
12. **[test-gap]** The HelpGuides rollback refusal is untested.
13. **[test-gap]** The 3-guide cap with a kind's guide is untested.

### Later
- The mark regex is in 3 copies, and the 4,000 limit is written out again (duplicated-rule).
- SaveGuide repeats part of GuideDialog.
- An older API reads a HELP guide as a step guide during the overlap.
- The mark check runs outside the versioned UPDATE.
- Smaller test additions.
- No link to ?tab=help.
- Small wording points.
- 32px answer buttons on phones.

### Dropped by the judge
- A hand-written "[email]" can't be checked: intended.
- Paraphrased marks: speculative.
- Keeping records for guides: company text.
- The sheet's migration wording.
- toMatchObject on `can`.
- Unsorted tickets have no button: correct.
- A role="status" nitpick.

## Cost and time
9 reviewers and 1 judge, about 1.1 million subagent tokens, about 2 minutes of wall time for the reviewers and 2 for the judge.
