# Review: route and role inventory (review-log check 3)

Range b1e7730..7807e4e on `claude/check-route-roles-620417`. Reviewers: engineer, architect, security, tests; judge.

**Verdict:** ready to merge after the Should fix items (both fixed in the fix commit).

## Should fix
1. **test-gap:** the 403 sweep used the emergency account's exemptions (`emergencyMay`) for View only too, so View only was never sent users, settings, retention, Telegram or Claude settings writes. **Fixed:** each account has its own exemption; View only skips only `auth/` (its own sign-in).
2. **role-scope:** the security reviewer's Guard line said CI covers the refusals, which dropped the human read of new PUBLIC lines (applicant and driver prefixes pass CI unreviewed) and new EMERGENCY_ALLOWED lines, and the guides-checked reminder. **Fixed:** the line keeps the agreed sentence and says what to read in `docs/workflow/route-roles.json`.

## Later
3. Snapshot keyed by role conflicts across branches; failure didn't name the rewrite command; not in AGENTS.md. *Partly fixed:* the failure now names `UPDATE_ROUTE_ROLES=1 npm run test:api -- route-roles.integration` and says to rewrite after a merge. Keying by route and the AGENTS.md line stay Later.
4. The guard's "non-GET, strip /api/, emergencyMay" rule is written in the guard and twice in the test: export one `emergencyMayRequest(method, path)`.
5. The sweep accepts any 403; a service's own refusal could hide a guard leak: assert the message.
6. A request-scoped controller (no instance) would drop out silently. *Fixed:* it now shows as a `no roles: UNLISTED <Controller>` problem.

## Dropped
security-2, engineer-3 and tests-1 merged into item 1; the architect's question on the checklist wording is item 2; background jobs during the AppModule boot are no issue (unref'd, stopped by `app.close()`, run in band on the shard's own database).
