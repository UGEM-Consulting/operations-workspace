# Section 89 design review (RingCentral for other MCs' accounts, section 85 option D), Dec 22, 2026

**Panel:**
- The four reviewers every design gets: review-ux, review-accessibility, review-wording and review-architect.
- Three more: review-privacy (an outside service holding staff details), review-security (new routes and stored secrets) and review-database (a migration and the deploy overlap).
- Judge: review-judge, after pass 1.
- Pass 2: the seven reviewers each checked their own findings.
- Screens rendered at 1920, 1366 and 390px through the DevTools protocol, after fonts loaded. The first headless capture had blank text on some shots, so it was redone.

**Verdict:** no Blockers. Pass 1 had 19 Should fix items. All are fixed in the rules sheet (docs/workflow/sheets/section-89-ringcentral-mcs.md) and the screens (Design System section 89, gen/pages100.cjs; the first draft is kept as pages100.before-review.cjs, copied to docs/ringcentral-mcs/). Pass 2 confirmed every pass-1 fix and raised 12 smaller Should fix items, which were also fixed (listed below). No third pass, since there was no Blocker.

**Judgement calls left for the user:** the sheet takes the judge's recommendation in each case, marked (default, confirm). The user can accept them all at once.
- **A. A number in two accounts.** Recommended: key every copy table and mark per account, and show "In two accounts". The alternative is one account per number, with the newer read taking it; that would flip every hour while both accounts hold the number.
- **B. The emergency administrator and MC connections.** Recommended: they see nothing (404), as with Google. The alternative is Test and turning checks off.
- **C. Email domains on the connection.** Recommended: none stored. The expected account comes from the account at another company, then the MC's Google domain, then the main domain. The alternative is a list per connection, which is a third copy to keep in step.
- **D. Encryption key.** Recommended: RingCentral's own RINGCENTRAL_KEYS_ENCRYPTION_KEY. The alternative is reusing GOOGLE_KEYS_ENCRYPTION_KEY with a RingCentral prefix, which means one key fewer in Render.

## Pass 1: Should fix, and what changed
1. **Keys per account** (architect, database): slice 1a's migration keys rc_numbers, rc_directory_users and rc_known per connection. rc_known gets its new unique beside the old one, which is dropped in 2b.
2. **Main statements touching MC rows** (database): every statement on the three tables, joins and guards included, is limited to the main account in 1a, with a seeding test. The deploy order and the rollback steps are written out.
3. **Remove and late writes** (database, privacy, architect):
   - Remove locks the connection row and never waits for a read.
   - Every MC write takes the row first and writes nothing once the connection is removed, its checks are off or its version changed.
   - Orphans are cleaned after 30 days. The main account's rows are excluded.
4. **Replace** (security): it overwrites at once and goes back to Not tested. The cached token is forgotten.
5. **Emergency administrator** (security): no MC connection routes for them; the service answers 404 too. The main switch becomes off-only for them in 1a.
6. **Staging** (privacy): each connection uses its own test users list. The client refuses an empty one (fail closed), with a test.
7. **Database uniques** (database): mcId, clientId and accountId are unique among live connections. A 23505 is answered as a 409.
8. **Refusal order** (security): every refusal comes before the code, and again under the lock.
9. **Google's layout** (ux):
   - Add is in the title.
   - Each row has one main button and a More menu.
   - The main settings are below the list.
   - Replace is the main button when refused, and the Danger zone holds Remove only.
10. **Test dialog** (ux, wording, accessibility): Close only. A failed test is drawn (RcMcTestFailedScreen), and where focus goes is written.
11. **Undrawn states** (ux, wording):
    - The list with no key and with no MC (RcMcListStatesScreen).
    - All with an Account column (RcMcCompareScreen).
    - One account chosen, refused and unread (RcMcCompareAccountScreen).
    - Not checked stays a status filter.
12. **Guide words** (wording): copied from the built main-account guide. The app is made as yourself, the JWT as UGEM Workspace, and the role is Developer Portal Access and Third Party Apps.
13. **One name per state** (wording, ux): "Ready" is gone. The refused line is the same everywhere, and the client ID or secret refusal has its own words.
14. **Remove** (wording, accessibility): drawn on Bluebird, over its own page. Afterwards the list opens with a status line and focus on its heading (RcMcRemovedScreen).
15. **Refusal words** (wording, security): every refusal now has its words. The Use these detail uses the built words. The test reads the account id.
16. **Read now** (accessibility): the visible text is "Read Bluebird now", with a status line.
17. **Carrier staff** (privacy): the authorization, the guide and the AGENTS.md line say the read covers every user in that MC's account.
18. **Shared code** (architect): the functions take a connection, with null meaning the main account, and there is no second service.
19. **Slices** (architect): 1a, 1b, 1c, then 2a and 2b.

## Pass 2: new items, fixed
- The 30-day clean-up never touches main-account rows (privacy-6).
- Replace and test ends like Add, with focus written (accessibility).
- "Account already connected" is a failed test line. The main account's id is kept by its own test (security-7).
- Overview's MC items are not for the emergency administrator (security-8).
- The main account's refused alert changes to "Checked by hand" with the shared verdict (wording-new-1).
- The filter is called "Not checked", as built (wording-new-2).
- A read started before Replace writes nothing (privacy-7).
- The main-statement list is complete, with one test enforcing it (architect-7, database-8).
- One shared query, mcOfDomain, says which MC owns a domain (architect-8).
- Slice 2 is split into 2a and 2b (architect-9).
- The fallback for PostgreSQL older than 15 covers rc_known, and the user checks the version (database-6).
- Slice 2b's migration and its down are described (database-7).
- A sign-in refused at the first test is Credentials refused, with Replace credentials as the main button (ux-12).
- Add is disabled when every MC is connected (ux-13).
- Read all now is defined (ux-14).

## Later
- Revoke the last access token at RingCentral on Remove or Replace (security-6).
- Phone screens for an MC's page and the Replace dialog (ux-10).
- The shared CodeInput shows "Send a new code" under an authenticator code, which can't be sent (accessibility, unsure). This is a component default; it is hidden for authenticator codes when built.
- Name each "How to do it" with its step on the computer as well as the phone (accessibility-6; drawn with aria-label).
- The demo uses dates relative to today (wording-15).
- RcMcStatesScreen is a computer-only design page and overflows at 390. Overview's rows are built with Overview's own row component.

## Dec 23, 2026: back to read only
The user: "keep read only for MCs and main, archive other parts". The reviewed read-only sheet and screens (from before section 91 was merged in) were restored, with the alignment fixes made since. Section 91 is in docs/workflow/sheets/archive/section-91-ringcentral-changes.md.

A fix check (review-ux, with wording) found no Blocker and nothing of the archived parts left. Fixed:
- side-by-side credential fields out of line when a Client ID is refused;
- the phone tiles' arrow over the label, and stretched badges;
- "Send a new code" under an authenticator code (hidden on these screens);
- the main company's settings missing under the phone list, where "Settings below" points;
- counts and read times on Compared with RingCentral that didn't add up;
- "any of our MCs" still marked as waiting for an answer;
- row buttons and "…" out of line, Remove connection grey instead of red, a missing Danger zone on Ridgeline's refused page, and archived source files without a note.
