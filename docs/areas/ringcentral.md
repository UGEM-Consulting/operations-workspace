# RingCentral

Read this file before working in this area, and record changes to this area here. AGENTS.md keeps the rules that apply everywhere.

## RingCentral read-only checks
Section 85, option A with C, approved by the user on Dec 21, 2026, for the main company's account first. The rules sheet is docs/workflow/sheets/section-85-ringcentral.md; the screens are Rc*Screen in the Design System, section 85; the design review is docs/reviews/section-85-ringcentral-design.md.

**What is decided:**
- **Reading only.** Nothing writes to RingCentral.
- **The app.** A private, server-only JWT app, made by a dedicated integration user ("UGEM Workspace", no number) with a custom view-only role, never a Super Admin. Its credentials are RINGCENTRAL_CLIENT_ID, RINGCENTRAL_CLIENT_SECRET and RINGCENTRAL_JWT, in host settings only.
- **What is kept.** A named allowlist pick keeps each user's id, extension, name, email, status and type, and their direct numbers, keyed with phoneKey. The rest of the contact block is dropped before saving. Only the latest read is kept. It is emptied when the checks go off or the credential is removed, and after 30 days without a good read.
- **Shared rules, not copies.** Who holds a number comes from the Accounts register (one accountHolders()); line verdicts use one stepVerdict() shared with Google.
- **Staging** reads only the test users in RINGCENTRAL_ONLY_EMAILS, and refuses to start without that list. An unfiltered read of a real account never happens on staging.
- **Each MC has its own RingCentral account** (the user, Dec 21). Each MC is option D, which needs its own approval.

**Still open:**
- which RingCentral plan the main account is on (Core, Advanced or Ultra);
- what slice 1 checks before the checks go on (listed in the sheet's "To verify in slice 1").

**Slices:**
1. Connection and Settings.
2. Checklist lines.
3. Compared with RingCentral, with Use these.

Each slice is recorded below as it is built.
