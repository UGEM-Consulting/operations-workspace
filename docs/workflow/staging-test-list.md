# Staging test list (template)

Approved by the user 2026-12-14 (workflow review, item 7). The session that built a slice writes this list when the review is done, and puts it in its final report (and in the PR, when there is one). The user works through it on staging and sends back one list of findings.

Rules:
- Name the role to sign in as, never a password or an email: the accounts are in the git-ignored `.env.staging-accounts`.
- Use fictional people and records only. Say which ones to make first if staging has none.
- Take the edge cases from the section's rules sheet: each refusal and each "never" should have a step.
- Keep it to what a person can see in about 15 minutes. Anything longer is split by role.
- Mark each step as Computer or Phone.

---

## Testing <section NN, slice N> on staging

**Deployed:** dev at `<commit>`; it needs the API deployed (Render) and the web (Vercel).
**Before you start:** <records to make, Telegram group to use, settings to turn on>

| # | Sign in as | Do | You should see | Where |
|---|---|---|---|---|
| 1 | Claims manager | Open Insurance › Claims › New claim, choose Accident | "Save the footage" reminder on the claim | Computer |
| 2 | GM | Open the same claim | Every card, no Edit button | Phone |
| 3 | Dispatch manager | Try the claim's address | "You can't open this page" | Computer |

**Edge cases from the rules sheet**
- [ ] <refusal> → <what the page says>
- [ ] <message that must not go> → nothing arrives in Telegram

**Not on staging:** <what can't be tested there, e.g. no bucket, no Claude key, and how it was checked instead>

**Send back:** the step number and what you saw, one line each.
