# Section 91 design review (RingCentral changes from IT's checklists: numbers, SMS, call recording), Dec 22, 2026

> **Archived Dec 23, 2026:** the change buttons this review covers won't be built; section 89 is read only (docs/workflow/sheets/section-89-ringcentral-mcs.md).

**Panel:**
- **The four reviewers every design gets:** review-ux, review-accessibility, review-wording and review-architect.
- **Three more:**
  - review-privacy: call recording, and new reads of staff details;
  - review-security: a second credential with write rights, and new routes;
  - review-database: a migration and a three-step press.
- **Judge:** review-judge, after each pass.
- **Screens:** rendered at 1920, 1366 and 390px through the DevTools protocol, with fonts loaded.
- **What RingCentral's API allows:** checked twice against RingCentral's public API spec and guides. The second check covered searching and buying new numbers.

**Verdict:** both Blockers are fixed, as are every Should fix from pass 1 (25 after the judge) and from pass 2 (11). There was no third pass, since no Blocker was left. Sheet: docs/workflow/sheets/archive/section-91-ringcentral-changes.md (Part 2). Screens: Design System section 91, gen/pages102.cjs (copied to docs/ringcentral-mcs/; the first draft is pages102.before-review.cjs).

**The user's words during the review (Dec 22), and what they changed:**
- **"RingCentral shows what numbers available based on selection of state, city and area code" and "it should give me the state selection, based on state, cities, based on cities, area codes, based on area code, available number to pick":**
  - The picker now works step by step: Type, then State, City and Area code, then the numbers there.
  - Everything is read live from RingCentral.
- **"I meant setting up area code in the workspace specifically":** Number rules were removed. There is nothing to set up.
- **"we should get data from RingCentral, right? for area based numbers?":**
  - Yes. The states, cities and area codes come from RingCentral's own state and location lists, and the numbers from RingCentral's list of the account's unassigned numbers.
  - RingCentral's pool of new numbers for sale can't be browsed by our app. The search and order calls were removed from its public API, and they needed a permission granted only on request. Buying stays in the Admin Portal.

## Blockers (fixed)
1. **Recording without notice** (privacy, wording):
   - The Turn on dialog promised an announcement that nothing checked. Calls in all-party-consent states could have been recorded with no notice.
   - Now Test changes and every Turn on read the account's announcement settings, never changing them. Turn on is refused while either direction has no notice (RcActRecordingNoNoticeScreen).
2. **"Recorded by hand" on Core** (wording): it read as "calls are recorded". It is now "Checked by hand", with the plan reason.

## Should fix, and what changed
- **Authorization:** a paragraph with the exact AGENTS.md line, added on approval.
- **Staging fails closed:**
  - The change credential is refused on staging without both test lists.
  - A number or user not on the lists is refused before any call.
  - Unfilterable reads don't run on staging.
- **The emergency administrator:**
  - Routes are named one per action, under `ringcentral/changes`.
  - The emergency administrator can turn changes off only (RcActSettingsEmergencyScreen).
  - The main account's switch becomes off-only for them too.
- **Turning on:** needs a passed test with the credential in use (by fingerprint), no admin role and nothing extra, then the code last.
- **Assign:**
  - It runs in three steps: refusals and a lease, then RingCentral with no transaction open, then a short write comparing the number. The lease is cleared on every outcome but UNKNOWN.
  - RC_ACTION is always written, as GOOGLE_ACTION is.
- **Turn off recording** sets the removal's two recording ticks.
- **No MC parts** until section 89 is built.
- **Restores are left out,** since they have no activity log. Their number and recording stay by hand.
- **New kept facts:** the recorded and SMS states are named copy columns, emptied with section 85's copy, and get a Keeping records line.
- **SMS how-to:** IT's own checked guide, not fixed text.
- **Screens:**
  - Outline step buttons.
  - The recorded screen keeps earlier steps.
  - No direction tick boxes.
  - Every missing state is drawn: changes off, no credential, turn-on, emergency, the picker's opening, toll-free, taken (nothing pre-selected), empty with Clear the filters, Core, callers not told, the removal after Turn off, and the Needs you row.
- **Accessibility:** focus after every press and dialog, a status line for counts and results, "Reading RingCentral…" while loading, and no colour-only states.
- **Words:**
  - Buttons and results name RingCentral.
  - One word per state: "Calls recorded / not recorded in RingCentral". "Recorded" alone keeps its workspace meaning, kept here.
  - "Unassigned numbers", never "inventory".
  - Each refusal says what happened and a next step.
  - No design notes on real pages.
  - Test changes doesn't overclaim.
- **The SOP:** the dialog no longer claims the SOP tells staff they are recorded. The user confirms the SOP before slice 3.

## Judgement calls for the user (defaults in the sheet, marked "default, confirm")
1. A separate "UGEM Workspace Change" credential, or a wider role on the read one. Recommended: separate.
2. Choose a number only for someone with no number yet; changing a number stays in the Admin Portal. Recommended: yes.
3. Unassigned numbers only. The alternative is asking RingCentral Developer Support for the NumberLookup permission, so the picker could show and buy RingCentral's new numbers. That costs a number's monthly fee each time and needs its own approval. Recommended: unassigned only for now.
4. Who is recorded. Recommended: everyone set up as Dispatcher, Support or Team lead, on Advanced or Ultra, only while callers are told. The user confirms whether team leads are included, and that the SOP says calls are recorded.
5. Build order. Recommended: slice 1 first, then pick among slices 2–4 with staging's results. PATCH and bulk-assign are "Limited" calls, and the plan is still unknown.

## Later
- A "Mark the step Completed too" box in the dialogs.
- Hide Turn on recording when "callers not told" is already known.
