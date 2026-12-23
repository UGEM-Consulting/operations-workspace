# Merge review: sections 89 and 91 as one design (Dec 23, 2026)

> **Archived Dec 23, 2026:** the change buttons this review covers won't be built; section 89 is read only (docs/workflow/sheets/section-89-ringcentral-mcs.md).

**Why:** the user asked on Dec 22 to "merge 89 and 91 and remove any conflicts". They chose one combined design, not a branch merge into dev. Both sections had already passed their own design reviews:
- docs/reviews/section-89-ringcentral-mcs-design.md;
- docs/reviews/section-91-ringcentral-changes-design.md.

**What changed:**
- **One rules sheet:** docs/workflow/sheets/archive/section-91-ringcentral-changes.md, in two parts. Part 1 is each MC's own account (was 89); Part 2 is changes from IT's checklists (was 91).
- **Its head settles the conflicts** in a "How the two parts fit" table and a "Rules for both parts" list.
- **One Design System section 89** holds both groups of screens, the RcMc… and RcAct… screens.
- **The two earlier sheets are removed.** Their reviews now point to the merged one.

**Panel:**
- review-security, review-database and review-ux (with wording), on what the merge changed;
- review-judge, after the fixes;
- screens rendered at 1920, 1366 and 390px, with no sideways scroll on any of them.

**Verdict:** no Blockers. Every Should fix is fixed in the sheet and the screens, including the three left after the judge's check:
- the main checks switch now says it turns changes off;
- the emergency administrator's screen now has its Checks switch, off only;
- the emergency refusal now lists its exact routes.

## Conflicts settled
- **Changes reach every connected account.** Each account has its own change credential: the main company's in the server's settings, each MC's on its connection. Each MC's is added, replaced and removed under Part 1's rules, and is refused if it is the same app as any read or change credential.
- **One Settings layout.** The main company's part, and each MC's page, read: Checks, Technical details, Changes, then the Danger zone. Read-side text speaks only for the read app. The two credentials are always called "read credential" and "change credential". There are new screens for an MC with no change credential yet, for adding one, and for its refusal (RcMcChangesNoneScreen, RcMcChangeCredsScreen, RcMcChangeCredsRefusedScreen).
- **Changes are off** whenever the account's checks are off, its read is refused or untested, or it is removed. Every account's switch says so.
- **The emergency administrator:** on the main account, they may only turn checks and changes off. MCs and every checklist change route are refused, each route named exactly.
- **Choose a number** lists the unassigned numbers of the person's own account (Part 1's expected rule), and the dialog names it (RcActPickerMcScreen).
- **Staging per account:** each MC's test users and test numbers (a new testNumbers column), required on staging, refused in production, enforced before every call.
- **Safety at the joins:**
  - the connection row is reloaded before each RingCentral write;
  - removed rows' change ciphertexts are nulled by the 30-day clean-up;
  - the MC change routes are listed, and removing a change credential happens in one transaction, with its events.
- **One build order** (1a, 1b, 1c, 2a, 2b, then 4–7) and **one rollback rule**: once any account's changes were on, never below slice 2b's code.

## Judgement calls for the user
The merged sheet's 14 decisions, each marked "(default, confirm)". The ones only the user can settle:
- private apps per MC, or one public app;
- whether to ask RingCentral for the NumberLookup permission;
- who is recorded, and whether the SOP says so;
- the plan;
- which MC goes first;
- Render's PostgreSQL version.
