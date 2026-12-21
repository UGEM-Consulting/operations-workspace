# Review: check 2, versions, concurrency and refusals (Dec 18, 2026)

Branch `claude/check-versions-7b8bf8`, range b1e7730..ea34f93. Reviewers: engineer, architect, tests, security; judge. No pages changed, so no screenshots.

**Verdict:** ready to merge once the two Should fix items are committed (done in the review-fix commit). No second pass needed.

## Should fix (fixed)
1. **test-gap:** the "taken MC or domain" Google contract stopped at the MC check, so the domain and shared-account refusals were never reached. Now an MC with no connection on Harbor's domain (asserts "That domain is already connected.") and a free MC and domain with Harbor's service account (400), each checked to spend no code.
2. **test-gap:** Replace key's new early 404 on a removed connection had no test. Now removed, then Replace key: 404, no code spent.

Also fixed from a Later: the versionless scanner fails when a PATCH/PUT body's class name is defined in more than one file (architect-2); contracts.ts says to split a multi-route contract before listing it as a known failure.

## Later
- The scanner counts an optional `version?` as versioned; POST is outside the scan.
- The covered and not-yet-covered lists are kept by hand in contracts.ts and the review log.
- A stale Co-driver note counts against its rate limit (60 per 15 minutes) before its 409.

## Dropped
- The reason for `PATCH /api/users/:id` (security, unsure): matches users.service.ts (row lock, last-active-administrator checks, sessions revoked); stays on the Later list.
- The Google contracts depend on file order (tests, unsure): this suite works that way; the rollback test clears the rows.
