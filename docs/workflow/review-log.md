# Review log

Every review by the panel ([review-panel.md](review-panel.md)) adds its findings here: one row each, newest at the bottom. The last column says what happened (open, fixed, not a problem, later). Types and severities are defined in review-panel.md.

When a type has two findings a machine could have caught, it goes to **Proposed checks** below. The user decides which are built; a built check is moved to **Built checks**, and the reviewers stop looking for what it covers.

## Seeded from past reviews (Dec 11–17, 2026)

Taken from the review-fix commits on dev (Section 75 slices 1–4, Section 71 part B slice 3, Section 76 slices 1–5 and the Co-driver fix check, Section 79), the staging-test fixes of section 76, and the design reviews of sections 80 and 81 (`docs/reviews/section-80-review.md` on `claude/review-section-80-9a96df`, `docs/reviews/section-81-review.md` on `claude/review-section-81`). Severity is set on today's bar after the fact; all of these were fixed or decided.

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-14 | S75 slice 1 | 3f6c0f6 | refusal-order | Should fix | A taken MC or domain spent the authenticator code before being refused | fixed |
| 2026-12-14 | S75 slice 1 | 3f6c0f6 | db-integrity | Should fix | A simultaneous add of the same domain answered 500, not 409 | fixed |
| 2026-12-14 | S75 slice 1 | 3f6c0f6 | stale-version | Should fix | A connection test wrote its result after the key it tested was replaced | fixed |
| 2026-12-14 | S75 slice 1 | 3f6c0f6 | role-scope | Should fix | The emergency administrator saw MC connections | fixed |
| 2026-12-14 | S75 slice 1 | 3f6c0f6 | design-mismatch | Should fix | Pages not as designed: Add not in the header, two main buttons, state badge not in the header | fixed |
| 2026-12-14 | S75 slice 1 | 3f6c0f6 | refusal-order | Should fix | A wrong authenticator code answered 401, read by the web as a session that ended | fixed |
| 2026-12-14 | S75 slice 1 (2nd) | ed41412 | db-integrity | Should fix | One service account per live connection needed a unique index; MC row locked FOR UPDATE held up referencing rows | fixed |
| 2026-12-14 | S75 slice 1 (2nd) | ed41412 | accessibility | Should fix | Phones flashed the computer's Replace key button; width check caused a hydration mismatch | fixed |
| 2026-12-15 | S71 B slice 3 | e6df48e | stale-version | Blocker | A plain Delete could wipe an account while a Drive transfer was running | fixed |
| 2026-12-15 | S71 B slice 3 | e6df48e | stale-version | Should fix | Try again didn't claim the failed row first: two presses started two transfers | fixed |
| 2026-12-15 | S71 B slice 3 | e6df48e | design-mismatch | Should fix | A failed transfer had two main buttons | fixed |
| 2026-12-15 | S71 B slice 3 | e6df48e | demo-gap | Should fix | Demo had no running, done or failed transfers | fixed |
| 2026-12-15 | S71 B slice 3 | e6df48e | wording | Should fix | Activity words missing for Delete now done and cancelled | fixed |
| 2026-12-15 | S75 slice 2 | e402797 | stale-version | Should fix | The Checks card didn't reload on a stale version; reads went on after Replace key before a test passed | fixed |
| 2026-12-15 | S75 slice 2 | e402797 | role-scope | Should fix | The emergency administrator got a key reminder | fixed |
| 2026-12-15 | S75 slice 2 | e402797 | migration-rollback | Should fix | Rollback didn't refuse once an MC's checks had been used | fixed |
| 2026-12-15 | S75 slice 2 | e402797 | security-boundary | Should fix | Remove and Replace key didn't drop the opened key from memory | fixed |
| 2026-12-15 | S75 slice 3 | 5a3be2f | role-scope | Should fix | Delete now and Try again ran under an MC's switch though they act on the main domain | fixed |
| 2026-12-15 | S75 slice 3 | 5a3be2f | wording | Should fix | "Something failed" where the key worked and only the change role wasn't confirmed; "nothing" for "nobody was changed" | fixed |
| 2026-12-15 | S75 slice 4 | 7e2d93a | deploy-overlap | Should fix | A login page loaded before an MC's sign-in was on didn't switch to the email step; deploy order unstated | fixed |
| 2026-12-15 | S76 slice 1 | a039b6b | stale-version | Should fix | Two first saves of the same step at once: the second overwrote the first | fixed |
| 2026-12-15 | S76 slice 1 | a039b6b | stale-version | Should fix | The Claude cards kept an old version, so a second save was refused as stale | fixed |
| 2026-12-15 | S76 slice 1 | a039b6b | role-scope | Should fix | The emergency administrator could mark a guide checked | fixed |
| 2026-12-15 | S76 slice 1 | a039b6b | limit-accounting | Should fix | A failed draft didn't give its use back to the month it was counted in | fixed |
| 2026-12-15 | S76 slice 1 | a039b6b | deploy-overlap | Should fix | Deploy order (API first) and one migration per slice not in the sheet | fixed |
| 2026-12-15 | S76 slice 2 | 12ee98d | privacy-masking | Blocker | Masking missed names the workspace knows, Telegram group titles and @usernames | fixed |
| 2026-12-15 | S76 slice 2 | 12ee98d | privacy-masking | Blocker | Earlier turns weren't checked for passwords and SSNs | fixed |
| 2026-12-15 | S76 slice 2 | 12ee98d | role-scope | Should fix | Save as a note and Useful worked with Co-driver off | fixed |
| 2026-12-15 | S76 slice 2 | 12ee98d | limit-accounting | Should fix | Stop didn't say the use comes back only if Claude hadn't answered | fixed |
| 2026-12-15 | S76 slice 2 | 12ee98d | test-gap | Should fix | Tests used surnames that are English words | fixed |
| 2026-12-15 | S76 slice 2 (fix check) | 4023122 | privacy-masking | Should fix | Short everyday words masked as names; a one-word group title masked everywhere | fixed |
| 2026-12-16 | S76 slice 2 (staging) | 94771fc | privacy-masking | Should fix | Team names and refused text (staging test) | fixed |
| 2026-12-16 | S76 slice 3 | be69cbc | refusal-order | Should fix | Picture refusals came after the rate limit | fixed |
| 2026-12-16 | S76 slice 3 | be69cbc | missing-state | Should fix | A refused picture lost the question; a picture held when Screenshots went off was still sent | fixed |
| 2026-12-16 | S76 slice 3 (staging) | 8cf90a2 | privacy-masking | Should fix | Role words not masked (staging test) | fixed |
| 2026-12-16 | S76 slice 4 | f1f24c2 | privacy-masking | Blocker | The person's legal names, added-by-hand name and extension weren't masked | fixed |
| 2026-12-16 | S76 slice 4 | f1f24c2 | late-response | Should fix | A late panel answer for another page was shown | fixed |
| 2026-12-16 | S76 slice 4 | f1f24c2 | test-gap | Should fix | Two broken regexes in tests | fixed |
| 2026-12-16 | S76 slice 4 (fix check) | 5c26ad7 | late-response | Should fix | A late panel error for a page IT left was shown | fixed |
| 2026-12-16 | S76 slice 4 (fix check) | 5c26ad7 | privacy-masking | Should fix | Own numbers and emails masked inside other words, not as whole values | fixed |
| 2026-12-16 | S76 slice 5 | ae8aaca | privacy-masking | Blocker | Drafts weren't masked as a step question's notes (extension, names, numbers) | fixed |
| 2026-12-16 | S76 slice 5 | ae8aaca | accessibility | Should fix | Discard didn't return focus; no status line for a ready draft | fixed |
| 2026-12-16 | S76 slice 5 | ae8aaca | missing-state | Should fix | Use as note bypassed the dialog's discard question | fixed |
| 2026-12-16 | S79 | f17cbd5 | missing-state | Should fix | No guide step for Google not answering or a key this server can't open | fixed |
| 2026-12-17 | Co-driver fixes | 615ff79 | privacy-masking | Blocker | Declined Russian and Kyrgyz names and names in brackets weren't masked | fixed |
| 2026-12-17 | Co-driver fixes | 615ff79 | test-gap | Should fix | No fictional declined surnames or refused-answer cost in tests | fixed |
| 2026-12-17 | Co-driver fixes (fix check) | dcd9358 | privacy-masking | Should fix | -ия names, vowel endings and Latin lower case masked wrongly | fixed |
| 2026-12-17 | S80 design | review I-1 | privacy-masking | Blocker | "Never sent" promised VINs, plates and unknown names that maskText can't mask | decided |
| 2026-12-17 | S80 design | review I-2 | privacy-scope | Blocker | A claim in suit or on hold was still sent to Claude | decided |
| 2026-12-17 | S80 design | review I-3 | ai-output-trust | Should fix | No fixed list of fields Co-driver may prepare (money, MC could be changed) | decided |
| 2026-12-17 | S80 design | review I-4 | ai-output-trust | Should fix | Numbers put back from unnumbered masking; Claude could pick the wrong one | decided |
| 2026-12-17 | S80 design | review I-5 | duplicated-rule | Should fix | Key dates computed by Claude and by the page | decided |
| 2026-12-17 | S80 design | review I-6 | scope-value | Should fix | Slices too large; plain search gives most of the value without Claude | decided |
| 2026-12-17 | S80 design | review I-8 | privacy-scope | Should fix | Patterns per driver and truck judged people | decided |
| 2026-12-17 | S80 design | review M-6/M-7 | missing-state | Should fix | No state for a report with nothing to read; phone states missing | decided |
| 2026-12-17 | S81 design | review I-1 | ai-output-trust | Blocker | A reply draft said IT had done things it hadn't | decided |
| 2026-12-17 | S81 design | review I-2 | scope-value | Should fix | The Quick vs Careful figures didn't measure what they claimed | decided |
| 2026-12-17 | S81 design | review I-4 | scope-value | Later | Live checks could be a stored read, not a button | decided |
| 2026-12-17 | S81 design | review S1/S3 | wording | Should fix | Name clash "Is Claude helping?"; Device vs "Computer or phone" | decided |
| 2026-12-17 | S81 design | review S2 | design-mismatch | Should fix | Settings drawn in the old layout, not section 78's | decided |
| 2026-12-17 | S81 design | review S4 | limit-accounting | Should fix | A stopped answer that showed parts had no outcome of its own | decided |
| 2026-12-17 | S81 design | review S5 | deploy-overlap | Should fix | How the web notices an older API wasn't stated | decided |

### Counts (seed)
privacy-masking 11 · stale-version 6 · role-scope 5 · missing-state 4 · wording 3 · ai-output-trust 3 · refusal-order 3 · limit-accounting 3 · design-mismatch 3 · scope-value 3 · deploy-overlap 3 · test-gap 3 · db-integrity 2 · accessibility 2 · late-response 2 · privacy-scope 2 · migration-rollback 1 · duplicated-rule 1 · demo-gap 1 · security-boundary 1

62 findings in the four days before the panel. About 60% of them (37) fall in types the five proposed checks below would catch or narrow: masking alone is 11.

## Reviews by the panel

| Date | Change | Reviewer(s) | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-18 | S81 slice 2 (panel trial) | privacy, security | privacy-scope | Should fix | Save as a guide stores and later sends Claude's steps with no scan for unknown names or picture text | open (on dev) |
| 2026-12-18 | S81 slice 2 (panel trial) | engineer, ux, wording | missing-state | Should fix | Saving over a checked guide silently unchecks it | fixed in b0ba414 |
| 2026-12-18 | S81 slice 2 (panel trial) | engineer | missing-state | Should fix | A restore step's answer saves into the new-account setup guide | fixed in b0ba414 |
| 2026-12-18 | S81 slice 2 (panel trial) | engineer, ux | missing-state | Should fix | Removal email step's guide choice defaults to Archive | fixed in b0ba414 |
| 2026-12-18 | S81 slice 2 (panel trial) | ux, wording | stale-version | Should fix | 409 in Save as a guide loses IT's edited steps | fixed in b0ba414 |
| 2026-12-18 | S81 slice 2 (panel trial) | accessibility | accessibility | Should fix | IT guides tabs have no shortLabel at 390px | dropped: the screenshots show they fit |
| 2026-12-18 | S81 slice 2 (panel trial) | wording, ux | wording | Should fix | "Drafted by Claude" vs the sheet's "From the Co-driver" | fixed in b0ba414 |
| 2026-12-18 | S81 slice 2 (panel trial) | wording | wording | Should fix | Mark explained as "a name Co-driver never saw" though it covers emails, codes and numbers | open (on dev) |
| 2026-12-18 | S81 slice 2 (panel trial) | wording | wording | Should fix | Kind label lower-cased in help guide descriptions | open (on dev) |
| 2026-12-18 | S81 slice 2 (panel trial) | wording | demo-gap | Should fix | Demo labels SIGN_IN "Sign-in", API "Sign-in or password" | open (on dev) |
| 2026-12-18 | S81 slice 2 (panel trial) | tests | test-gap | Should fix | Kind-guide test can't fail without the HELP exclusion or the checked filter | half fixed in b0ba414 |
| 2026-12-18 | S81 slice 2 (panel trial) | tests | test-gap | Should fix | HelpGuides rollback refusal untested | open (on dev) |
| 2026-12-18 | S81 slice 2 (panel trial) | tests | test-gap | Should fix | 3-guide cap with a kind's guide untested | open (on dev) |
| 2026-12-18 | S81 slice 2 (panel trial) | architect | duplicated-rule | Later | Mark regex in 3 copies and 4,000 limit hard-coded again | later |
| 2026-12-18 | S81 slice 2 (panel trial) | database | deploy-overlap | Later | Older API reads a HELP guide as a step guide during overlap | later |
| 2026-12-18 | S81 slice 2 visual (panel trial) | ux, accessibility | accessibility | Should fix | Long state badge can't wrap: Help requests tab 102px sideways at 390, Review dialog's Save off-screen | open (on dev) |
| 2026-12-18 | S81 slice 2 visual (panel trial) | ux | wording | Should fix | Same guide "From the Co-driver" in the list, "Drafted by Claude" in its dialog | open (on dev) |
| 2026-12-18 | S82 design (panel trial) | database, security, privacy | refusal-order | Should fix | Stops, used code and phone hash written in the refusing transaction roll back with the 409 | open |
| 2026-12-18 | S82 design (panel trial) | database, architect | deploy-overlap | Should fix | Older web words the new 409s as a second application or a version conflict; a STOPPED status breaks its badge and Revoke | open |
| 2026-12-18 | S82 design (panel trial) | architect, database, privacy, security | security-boundary | Should fix | HMAC secret for phone hashes unnamed, unvalidated, no deploy step | open |
| 2026-12-18 | S82 design (panel trial) | database, architect, security, privacy | db-integrity | Should fix | Let-through on invitation columns, not the stop; dialog phone not checked against the stopped hash | open |
| 2026-12-18 | S82 design (panel trial) | privacy, architect | privacy-scope | Should fix | Same-name card shows another MC's record details the viewer can't open | open |
| 2026-12-18 | S82 design (panel trial) | ux | design-mismatch | Should fix | Invitations drawn with old tabs (Submitted, no Expired/Revoked), cut tabs at 390 | open |
| 2026-12-18 | S82 design (panel trial) | accessibility | design-mismatch | Should fix | Approve drawn disabled; the built page keeps it enabled with a rail error | open |
| 2026-12-18 | S82 design (panel trial) | ux, wording | wording | Should fix | Coming-back tick reworded and unticked, unlike the built one | open |
| 2026-12-18 | S82 design (panel trial) | ux, accessibility | missing-state | Should fix | Same-name table loses Open at 1366/1440 | open |
| 2026-12-18 | S82 design (panel trial) | ux | missing-state | Should fix | Picker for two leavers and mixed matches not drawn; locked let-through undefined | open |
| 2026-12-18 | S82 design (panel trial) | architect | duplicated-rule | Should fix | Approval question computed in web and API; four new branches | open |
| 2026-12-18 | S82 design (panel trial) | wording | wording | Should fix | Earlier stop and let-through worded several ways; "promote" said of a dispatcher | open |
| 2026-12-18 | S82 design (panel trial) | accessibility | accessibility | Should fix | Refusals not announced, focus lost; row actions lack context | open |
| 2026-12-18 | S82 design (panel trial) | security | role-scope | Should fix | Emergency administrator and new routes/BFF entries not stated | open |
| 2026-12-18 | S82 design (panel trial) | database, privacy | migration-rollback | Later | invitation_stops FKs and Keeping records entry | later |
| 2026-12-18 | S84 design | database, architect | db-integrity | Should fix | Sheet's removal→person→seat lock order deadlocks against every refreshRemovalSeats caller | fixed in the sheet (person → seat → removal kept; removalTask takes the person lock) |
| 2026-12-18 | S84 design | database | db-integrity | Should fix | A seat with a known sign-in joins after Completed and ends unrecorded | fixed in the sheet (reopen on any unrecorded seat; finish checks it) |
| 2026-12-18 | S84 design | architect, security | duplicated-rule | Should fix | removalSeats lists every LEFT seat ever; bring-back limits to this leaving | fixed in the sheet (one date-bounded rule) |
| 2026-12-18 | S84 design | security | security-boundary | Should fix | Route's object check must be the locked seat's memberId, not the JSON list | fixed in the sheet |
| 2026-12-18 | S84 design | architect, ux, wording | scope-value | Should fix | Shared seat passwords in two steps plus an alert that never clears | fixed (default A: Business software; Shared passwords reworded; alert clears) |
| 2026-12-18 | S84 design | architect | duplicated-rule | Should fix | Web picks the button and counts seats left; seat-ending code would get a third copy | fixed in the sheet (record, seatsLeft from the API; endSeatAsLeft) |
| 2026-12-18 | S84 design | ux | missing-state | Should fix | Support setup or leave without Business software: seats shown nowhere | fixed (card kept only then; drawn) |
| 2026-12-18 | S84 design | accessibility, ux | design-mismatch | Should fix | Update dialog drawn as radios with a disabled Completed, not the Status Select | fixed (Select, Completed left out, hint) |
| 2026-12-18 | S84 design | accessibility, ux | accessibility | Should fix | Seat row cramped at 390, emails break mid-word; phone screen drops MC | fixed (rows stack below 640px, one component) |
| 2026-12-18 | S84 design | ux, accessibility | missing-state | Should fix | Refusals screen breaks one word per line; refusal in the dialog not drawn | fixed (rows; SeatsRemovalRefusedScreen) |
| 2026-12-18 | S84 design | accessibility | accessibility | Should fix | Focus lost after recording a seat; no status announcement | fixed (focus to next seat, status line) |
| 2026-12-18 | S84 design | accessibility, wording | accessibility | Should fix | Disabled "From Dec 19" button with no reason it can reach | fixed (text "Record from Dec 19, their last day") |
| 2026-12-18 | S84 design | wording | wording | Should fix | Buttons named as states, three patterns, "as Left" jargon, history and refusal text | fixed |
| 2026-12-18 | S84 design | wording, ux | wording | Should fix | Setup caption says Update changes seats; design notes drawn as page text | fixed |
| 2026-12-18 | S84 design | security | role-scope | Later | Emergency administrator and View only not in the role table or tests | done in the sheet |
| 2026-12-18 | S84 design | privacy | privacy-scope | Later | Passwords typed in notes reach Co-driver; "never kept" overstated | sheet reworded; refusal on the Later list |
| 2026-12-18 | S84 design | architect | scope-value | Later | Older-API no-seats fallback is dead code | done in the sheet (deleted in the slice) |
| 2026-12-18 | S84 design (fixes) | ux | missing-state | Should fix | Refused dialog kept the confirmation's "Nobody staying uses this sign-in" under the refusal | fixed (refusal replaces the body) |
| 2026-12-18 | S84 design (fixes) | database | deploy-overlap | Should fix | Removals open or finished before the deploy have no seat records: the finish would refuse, finished pages look undone | fixed in the sheet (buttons on open ones; neutral line on finished ones; tested) |
| 2026-12-18 | S84 design (fixes) | wording | wording | Later | 404 text and the shared-now alert differed between sheet and screen | fixed |
| 2026-12-18 | S81 slice 5 | engineer | ai-output-trust | Should fix | An unnumbered mark ([the person]) in the answer can be sent in a draft | fixed |
| 2026-12-18 | S81 slice 5 | privacy | privacy-scope | Should fix | Values only in internal notes put back in clear in a group draft | fixed |
| 2026-12-18 | S81 slice 5 | privacy, wording | ai-output-trust | Should fix | Pages promise "says only what IT did / names no account details", enforced only by the prompt | fixed |
| 2026-12-18 | S81 slice 5 | security, engineer | refusal-order | Should fix | Pace limit taken before the password, closed, quiet and no-message refusals | fixed |
| 2026-12-18 | S81 slice 5 | ux, engineer | late-response | Should fix | Rewrite overwrites IT's edits or lands after Send | fixed |
| 2026-12-18 | S81 slice 5 | ux, engineer, architect | missing-state | Should fix | Draft a reply offered on quiet/NONE/no-message tickets; notes rule in a third place | fixed |
| 2026-12-18 | S81 slice 5 | accessibility, ux, wording, engineer | accessibility | Should fix | Focus lost after offer, Discard and Rewrite; panel says "in the reply box" when only offered | fixed |
| 2026-12-18 | S81 slice 5 | ux | design-mismatch | Should fix | Add below and Send both filled main buttons | fixed |
| 2026-12-18 | S81 slice 5 | wording | wording | Should fix | "Answer" field called "reply box" / "Your box" | fixed |
| 2026-12-18 | S81 slice 5 | tests | test-gap | Should fix | Limits, refusal order, secretIn, Russian rewrite, masking edge cases and PATCH replies untested | fixed |
| 2026-12-18 | S81 slice 5 | architect | duplicated-rule | Later | Reply reservation copies ask()'s pace and limits | later |
| 2026-12-18 | S81 slice 5 | architect | role-scope | Later | API doesn't check the answer is the caller's own on that ticket | later |
| 2026-12-18 | S81 slice 5 | engineer, database | limit-accounting | Later | Drafts counted in How Co-driver did; wrong "gives back" comment (comment fixed) | later |
| 2026-12-18 | S81 slice 5 | engineer | missing-state | Later | Add below can pass 2,000 characters, 400 on Send | later |
| 2026-12-18 | S81 slice 5 | database | migration-rollback | Later | 1793850000000 clashes with dispatch-group-slice-1 | later |
| 2026-12-18 | S81 slice 5 fixes | privacy | privacy-scope | Should fix | Note-only check matched inside longer values (12 in 2012) | fixed |
| 2026-12-18 | S81 slice 5 fixes | privacy, ux, tests | ai-output-trust | Should fix | Account-words refusal also refused "blocked" and "sign in again", the wording the prompt asks for | fixed |
| 2026-12-18 | S81 slice 5 fixes | wording | wording | Should fix | Draft mark said "kept general" as if checked | fixed |
| 2026-12-18 | S81 slice 5 fixes | accessibility | accessibility | Should fix | Answer box lost its hint for screen readers when there was no draft | fixed |
| 2026-12-18 | S81 slice 5 fixes | engineer, ux | late-response | Later | A rewrite into a box IT emptied was offered instead of placed | fixed |
| 2026-12-18 | S81 slice 5 fixes | engineer | missing-state | Later | Demo offered Draft a reply on NONE tickets | fixed |
| 2026-12-18 | S81 slice 5 fixes | accessibility | accessibility | Later | Focus stayed in the panel when a draft was only offered | fixed |
| 2026-12-18 | S81 slice 5 fixes | architect | duplicated-rule | Later | The web repeats the notes rule for the demo | later |
| 2026-12-18 | S81 slice 5 fixes | tests | test-gap | Later | The draft pace limit isn't asserted | later |
| 2026-12-18 | Masking corpus (check 1) | corpus | privacy-masking | Should fix | The spoken dative of an -ия name (Нурие for Nuriya) wasn't masked | fixed (name-variants.ts) |
| 2026-12-18 | Masking corpus (check 1) | corpus | privacy-masking | Should fix | A known name that is an everyday word of 3 letters or fewer (Max, Sam, Don, Van, Art) is never masked, even mid-sentence ("Max called"); in KNOWN_GAPS | fixed (the user's word): SHORT_NAMES are masked when capitalised, not in Don't; May stays never masked (the month), in KNOWN_GAPS |
| 2026-12-18 | Masking corpus (check 1) | corpus | privacy-masking | Later | A capitalised English word that is a known name plus a case ending (Line, Linen when Lina is known) is masked: over-masking, less readable; in KNOWN_GAPS | open (the user decides) |
| 2026-12-18 | Short-name fix | corpus | privacy-masking | Should fix | A short everyday-word name with a Cyrillic case ending (Максу for Max) wasn't masked (privacy, engineer) | fixed: a short name with a 4+ letter key (Max) takes endings when capitalised in Cyrillic |
| 2026-12-18 | Short-name fix | engineer, tests | privacy-masking | Should fix | Cross-script matching of Sam and Ray masked Russian Сам, Сама and Рай | fixed: 3-letter short names aren't matched across scripts; keep case added |
| 2026-12-18 | Short-name fix | tests | test-gap | Should fix | No case pinned possessives (Max's, Sam’s) or the curly Don’t beside the new contraction rule | fixed: cases added |
| 2026-12-18 | Short-name fix | tests | privacy-masking | Later | May as a name is never masked (the month, May I); in KNOWN_GAPS | open (the user decides) |
| 2026-12-18 | Short-name fix | engineer | privacy-masking | Later | Capitalised short names that are also words are masked when someone has that name (Dry Van, X-Ray): readability only | later |
| 2026-12-18 | Masking corpus (check 1) | privacy | privacy-masking | Should fix | it.md and claims.md said capitalised everyday-word names are masked; short ones (Max, Sam) never are | fixed: the docs state the limit (the code fix is the open row above) |
| 2026-12-18 | Masking corpus (check 1) | tests | test-gap | Should fix | Kyrgyz plate case listed only the masked half; 123ABC and "01 KG 123 ABC" reached Claude | fixed: maskPlates takes a 6-character group (01KG 123ABC after plate, tag or госномер); the four-group spelling is in KNOWN_GAPS, open |
| 2026-12-18 | Masking corpus (check 1, fix check) | tests, privacy | privacy-masking | Should fix | After the bare word номер a Kyrgyz plate is half masked (01KG masked, 123ABC sent); widening that rule masks words like груза in "номер груза 447655", so it is in KNOWN_GAPS | open (the user decides) |
| 2026-12-18 | Masking corpus (check 1) | tests | test-gap | Should fix | Keep check matched substrings (Line inside Linen), so the ratchet could flip wrongly | fixed: whole words |
| 2026-12-18 | Masking corpus (check 1) | privacy | privacy-masking | Should fix | review-privacy.md no longer asked for full name and own-value lists at each call; the corpus can't see that | fixed |
| 2026-12-18 | Masking corpus (check 1) | architect | duplicated-rule | Later | Own-value and ext regexes in co-driver.ts, it-claude.ts (own values in claims-co-driver.ts too) | later |
| 2026-12-18 | Masking corpus (check 1) | tests, engineer | test-gap | Later | "does not promise" test couldn't fail | fixed: each masker pins its doesNotPromise list |
| 2026-12-18 | Masking corpus (check 1) | privacy | privacy-scope | Later | Boundary test is a text grep; a branded MaskedText type would close aliases and forwarding methods | later |
| 2026-12-18 | Route inventory (check 3) | check | role-scope | Should fix | The guard's file-link read pattern also matched three writes, so the emergency administrator could send a driver their application link, link a claim to a driver or unit, and link a help request to an IT task | fixed on claude/check-route-roles-620417 |
| 2026-12-18 | Route inventory (check 3) | check | role-scope | Later | The guard's `/check$` read pattern lets the emergency administrator reach POST it/guides/check (marks a guide checked); only the service refuses it (it-guides test). Narrow the pattern or name the reads | fixed on claude/check-route-roles-620417 (the file checks are named) |
| 2026-12-18 | Route inventory (check 3) | tests, security, engineer | test-gap | Should fix | 403 sweep never sent View only the writes emergencyMay allows (users, settings/security, retention…), so VIEWER added there would pass | fixed on claude/check-route-roles-620417 |
| 2026-12-18 | Route inventory (check 3) | security, engineer | role-scope | Should fix | review-security Guard item said CI covers refusals; dropped the human read of new PUBLIC (prefix) and EMERGENCY_ALLOWED lines and the guides-checked reminder | fixed on claude/check-route-roles-620417 |
| 2026-12-18 | Route inventory (check 3) | architect, engineer | scope-value | Later | route-roles.json keyed by role conflicts across branches; not in AGENTS.md (failure now names UPDATE_ROUTE_ROLES) | later |
| 2026-12-18 | Route inventory (check 3) | architect | duplicated-rule | Later | Guard's "non-GET + strip /api/ + emergencyMay" rule written three times (guard, test filter, snapshot) | later |
| 2026-12-18 | Route inventory (check 3) | tests | test-gap | Later | Sweep accepts any 403, so a service ForbiddenException could mask a guard leak; assert the message | later |
| 2026-12-18 | Route inventory (check 3) | engineer | test-gap | Later | Request-scoped controller (no instance) skipped silently by listRoutes | fixed on claude/check-route-roles-620417 |
| 2026-12-18 | Check 2 first run | contracts (google-connections) | refusal-order | Should fix | A stale Replace key on an MC's Google connection spent the administrator's authenticator code before its 409 | fixed in 5502b52 |
| 2026-12-18 | Check 2 | engineer, tests | test-gap | Should fix | Taken-MC-or-domain contract stopped at the MC check; the domain and shared-account refusals were never reached | fixed in d8e2ddd |
| 2026-12-18 | Check 2 | tests | test-gap | Should fix | Replace key's early 404 on a removed connection was untested for spending no code | fixed in d8e2ddd |
| 2026-12-18 | Check 2 | architect | test-gap | Should fix | Scanner looked up a DTO by its bare class name; a same-named class could make a versionless body pass | fixed in d8e2ddd |
| 2026-12-18 | Check 2 | engineer, tests | test-gap | Later | Scanner counts an optional `version?` (create and update DTOs) as versioned; POST is outside the scan | later |
| 2026-12-18 | Check 2 | architect | scope-value | Later | Covered and not-covered route lists kept by hand in contracts.ts and the review log | later |
| 2026-12-18 | Check 2 | engineer, tests | refusal-order | Later | A stale Co-driver note counts against its rate limit (60 per 15 min) before its 409 | later |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | check:migrations | migration-rollback | Should fix | DirectoryFacts and PhoneStops share timestamp 1793840000000 (both on dev and staging, not main); renumbering an applied one would run it again on staging, so it is baselined | open |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | check:migrations | test-gap | Should fix | No undoTo test names HelpGuides, CoDriverReasons, InvitationStops, PhoneStops or DirectoryFacts (and 13 older ones): their rollback refusals are untested | open |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | check:migrations | migration-rollback | Later | DirectoryFacts' down drops its columns with no refusal; the migration says it is only a copy of Google (true, so a comment would do). 6 older downs lose data before any refusal | later |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | label-maps test | demo-gap | Should fix | Demo labels SIGN_IN "Sign-in", API "Sign-in or password" (the panel's row above) | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | label-maps test | wording | Should fix | A closed help request's reason worded four ways (IT tasks "Closed for no answer", help ticket "Closed by itself: no answer for 3 business days", Co-driver "Closed: no answer"; "Ask your manager" vs "Told to ask their manager") | open |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | label-maps test | wording | Should fix | A claim's OWN_EQUIPMENT is "Our truck", "Our truck or trailer" and "Our equipment"; AUTO_LIABILITY "Auto liability" vs "Accident" | open |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | label-maps test | wording | Should fix | IT tasks says Sign-in, Suspend, Restore where Needs you and the morning plan say Team lead sign-in, Suspend for leave, Restore after leave | open |
| 2026-12-18 | Checks 5 and 6 (first run on dev) | label-maps test | wording | Later | Smaller ones in the test's KNOWN list: certainty "likely" vs "fairly sure", the two Co-driver Stopped lines, Google's "in"/"across the domain", search's Awaiting review, History's "company email"/"texting", Add existing drivers' DL | later |
| 2026-12-18 | Checks 5 and 6 (panel review) | engineer, tests | test-gap | Should fix | Migration check's down rule missed aliased, qualified and templated UPDATE, and took "throw" in a comment as the refusal | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (panel review) | tests | test-gap | Should fix | No fixture test showed check-migrations rules 1, 2, the baseline guard or rule 5 failing; rule 5 passed on a class name in a comment | fixed on claude/check-migrations-labels-adacb2 (scripts/check-migrations.test.mjs) |
| 2026-12-18 | Checks 5 and 6 (panel review) | wording | wording | Should fix | Review log still said the label-map check wasn't built | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (panel review) | engineer, database | migration-rollback | Later | Shared-timestamp exemption didn't require the judged file itself to be listed | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (panel review) | engineer, database, tests | deploy-overlap | Later | Up rules missed SET NOT NULL and NOT NULL without default (now checked); new CHECK/UNIQUE, DROP DEFAULT and dropped unique indexes named as the reviewer's job | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (panel review) | architect | scope-value | Later | KNOWN/REVIEWED/REASON_CODES can grow unchecked; docs said "only shrinks" | docs reworded; a dev comparison is later |
| 2026-12-18 | Checks 5 and 6 (panel review) | wording | wording | Later | AGENTS.md and ci.yml described the migration check incompletely; KNOWN said Open for Later items | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (panel review) | engineer | test-gap | Later | 409 reason rule is per file, not per handler | header says so; later |
| 2026-12-18 | Checks 5 and 6 (panel review) | architect | scope-value | Later | Web tests read API sources; API authors won't run them locally | AGENTS.md Conventions line says to |
| 2026-12-18 | Checks 5 and 6 (fix check) | engineer | test-gap | Later | NOT NULL rule refused DEFAULT written before NOT NULL; // in a URL string read as a comment | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (fix check) | tests | test-gap | Should fix | The "throw in a comment" fixture couldn't fail on the comment ("throw away" never matched) | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | Checks 5 and 6 (fix check) | tests | test-gap | Later | No fixture for ALTER TYPE in up, the query-runner rules, each lossy verb in down, or a new file on a shared timestamp | fixed on claude/check-migrations-labels-adacb2 (11 cases) |
| 2026-12-18 | Checks 5 and 6 (fix check) | engineer | test-gap | Later | /* inside a SQL string can blank across up and down (fails loudly as "no up or no down") | later |
| 2026-12-18 | Checks 5 and 6 (fix check) | wording | wording | Later | ci.yml and AGENTS.md said "no NOT NULL" where the rule is SET NOT NULL or no default; small doc mismatches | fixed on claude/check-migrations-labels-adacb2 |
| 2026-12-18 | IT board Done cap | ux | design-mismatch | Later | ItBoardDoneScreen and ItBoardPhoneScreen don't draw the Done cap of 10 + Show N more (polish fix, recorded in docs/areas/it.md) | later |
| 2026-12-18 | IT board Done cap | architect | scope-value | Later | Third hand-copied Show N more / Show fewer block (help-actions, needs-you, morning-plan); share one ShowMore component | later |
| 2026-12-18 | IT board Done cap | tests | test-gap | Later | Done split (newest first, 10 shown, header counts all, other columns whole) untested; extract splitColumn and test it | later |
| 2026-12-18 | IT board Done cap | tests | test-gap | Later | Staging test list needs a Done cap line (desktop, and phone with Column = Done) | done in the final report |
| 2026-12-19 | S84 slice | architect, database, engineer | missing-state | Should fix | leavingSince takes an earlier leaving's notice: a rehired person leaving today lists old LEFT seats (removal and notBack) | fixed (bounded by the newest return) |
| 2026-12-19 | S84 slice | engineer | missing-state | Should fix | "They're staying" cancels after IT recorded a seat on the last day; the staying person's seat stays ended | fixed (SEAT_RECORDED counts as started) |
| 2026-12-19 | S84 slice | engineer | role-scope | Should fix | "Their page" links on setup and leave go to a dispatcher page IT specialists can't open | fixed (canOpenMember; Lists wording for IT) |
| 2026-12-19 | S84 slice | ux, wording | design-mismatch | Should fix | Seat already ended when they left shown as open; dialog says "Ends now" | fixed |
| 2026-12-19 | S84 slice | wording, engineer | wording | Should fix | SEAT_RECORDED has no timeline title: "Task updated · Undefined" | fixed |
| 2026-12-19 | S84 slice | wording | wording | Should fix | Status line "DAT account not recorded recorded." instead of "<account>: recorded." | fixed |
| 2026-12-19 | S84 slice | accessibility | accessibility | Should fix | role=status line created with its text, so often not announced | fixed |
| 2026-12-19 | S84 slice | wording | design-mismatch | Should fix | "including the load board seats below" shown above No load board seats recorded | fixed |
| 2026-12-19 | S84 slice | tests | test-gap | Should fix | Sheet's cases untested: 404 passes on the 400, already-ended seat, cancelled 409, sharing changes, pre-deploy removal, finish and seat request Done races, notBack seats | fixed |
| 2026-12-19 | S84 slice | accessibility | accessibility | Later | Seat button 32px tall on phones | later |
| 2026-12-19 | S84 slice | ux, engineer | missing-state | Later | Already-Completed Business software: notes refused, Completed kept with the hint; unshared seat refuses another step's finish | later |
| 2026-12-19 | S84 slice | engineer | missing-state | Later | Imported seat on a removal without Business software: no button, can't finish | later |
| 2026-12-19 | S84 slice | engineer | db-integrity | Later | Two sharers finishing at once both leave the sign-in; "who is staying" said of a leaver | later |
| 2026-12-19 | S84 slice | ux | demo-gap | Later | No demo for "not a step" card, already-ended seat, empty leave step | later |
| 2026-12-19 | S84 slice | wording | wording | Later | Restore empty state vague; DAT caption shown to the GM | later |
| 2026-12-19 | S84 slice | architect | scope-value | Later | sharedSignIns still sent, unread | later |
| 2026-12-19 | S84 slice | architect | duplicated-rule | Later | Person → seat → removal lock order written twice | later |
| 2026-12-19 | S84 slice | database | deploy-overlap | Later | Older removalTask against the new route can deadlock during the overlap | later |
| 2026-12-19 | S84 slice (fixes) | ux | wording | Should fix | "Their access may still be open" shown on recorded and shared seats | fixed |
| 2026-12-19 | S84 slice (fixes) | ux, engineer | demo-gap | Should fix | Demo setup and leave sent no canOpenMember, so admins never saw the link | fixed |
| 2026-12-19 | S84 slice (fixes) | tests | test-gap | Should fix | Seat request race skipped itself when the request was refused | fixed |
| 2026-12-19 | S84 slice (fixes) | tests | test-gap | Later | notBack's seats not checked through Undo/Rehire over HTTP; canOpenMember untested | later |
| 2026-12-19 | S83 slice 2 | engineer | missing-state | Should fix | Compare offers Add to the Dispatch group for a dispatcher whose removal is open and due | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | engineer | missing-state | Should fix | In group, shouldn't be ignores dispatch holders; MC OTHER_COMPANY accounts offered Remove, "Nobody here holds this email" | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | ux | design-mismatch | Should fix | Add/Remove offered on Marked as known rows | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | wording | wording | Should fix | History and security labels say added/changed for failed, unconfirmed and already | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | wording | wording | Should fix | Recorded line names History for staff; header says nothing changes a record | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | ux, wording | missing-state | Should fix | MC page shows Manager passed and "everything worked" after Google refused | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | accessibility | accessibility | Should fix | Unconfirmed and not-recorded toasts use the success tone and vanish | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | accessibility | accessibility | Should fix | Focus falls to body after Add/Remove removes the row | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | tests | test-gap | Should fix | MC Compare untested; "never the main company's" assertion can't fail | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | tests | test-gap | Should fix | undoTo mid-test never restores the schema | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | database, architect | migration-rollback | Should fix | Sheet lacks slice 2's CHECK change and event; google.md says slice 2 not built | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 | architect | duplicated-rule | Later | MANAGE_GROUP step and not-answering codes copied (main, MC, web) | later |
| 2026-12-19 | S83 slice 2 (fix check) | ux | missing-state | Should fix | MC page said Google refused when the Manager pass was cleared by a new group or key | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 (fix check) | wording | wording | Should fix | Recorded line pointed to Staff accounts (security history is Admin › Security); main company's Last test still said "everything worked" | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 (fix check) | tests | test-gap | Should fix | No test for no Add during a removal, the dispatch holder named, no button on a known row, MC Remove kept by hand | fixed on claude/dispatch-group-slice-2 |
| 2026-12-19 | S83 slice 2 (fix check) | engineer | missing-state | Later | Any open removal (not only one due) hides Not in Dispatch group, so the row shows as Matching | later |
| 2026-12-19 | S83 slice 2 (fix check) | accessibility | accessibility | Later | Focus after Add/Remove moves on the next animation frame; a useEffect on grouping null would be sturdier | later |
| 2026-12-19 | S83 slice 2 (fix check) | tests | test-gap | Later | GOOGLE_ACTION History titles (not confirmed, already, didn't work, MC possessive) untested | later |
| 2026-12-18 | Staging visual check after c247913 | check:visual:staging | accessibility | Should fix | IT tasks scrolls 14px sideways at 390 for the System admin (widest: the top bar's Ctrl K chip); not from section 83 slice 1 | fixed: an unbroken word (a link, an email) in a board card's line or a possible request's message grew the one-column grid past the screen, and the whole layout with it; the grids are grid-cols-1 and the cards wrap-anywhere |
| 2026-12-19 | Staging visual check after c247913 | check:visual | test-gap | Later | The sideways report names the right-most element, which on a phone is the top bar once the whole layout has widened, not what widened it; its class list is split on the letter s (`/s+/` inside a template string needs `\\s+`) | later |
| 2026-12-19 | S81 slice 6 | engineer | limit-accounting | Should fix | Staff ask controller passes no abort signal; Stop still counts | fixed |
| 2026-12-19 | S81 slice 6 | privacy, tests | privacy-masking | Should fix | Staff questions masked without ext and own values | fixed |
| 2026-12-19 | S81 slice 6 | security, architect, engineer | ai-output-trust | Should fix | Send to IT stores browser text as a Co-driver note, later read as an IT note | fixed |
| 2026-12-19 | S81 slice 6 | engineer | ai-output-trust | Should fix | Guides masked with no put-back; answers show [marks] | fixed |
| 2026-12-19 | S81 slice 6 | engineer, ux | missing-state | Should fix | Editing or removing a guide can switch staff Co-driver off; Send to IT then refused | fixed |
| 2026-12-19 | S81 slice 6 | engineer, database | missing-state | Should fix | CODRIVER missing from help-source report, filter and labels | fixed |
| 2026-12-19 | S81 slice 6 | ux | missing-state | Should fix | No-Telegram banner without the asker's contact | fixed |
| 2026-12-19 | S81 slice 6 | wording | wording | Should fix | 503 says Send to IT with no button; false check toast | fixed |
| 2026-12-19 | S81 slice 6 | architect | scope-value | Should fix | Staff Not useful notes kept, shown nowhere | fixed |
| 2026-12-19 | S81 slice 6 | ux, wording | demo-gap | Should fix | Demo staffGaps topics the API can't return | fixed |
| 2026-12-19 | S81 slice 6 | accessibility | accessibility | Should fix | Guides tabs off screen at 390; panel focus lost | fixed |
| 2026-12-19 | S81 slice 6 | engineer, security | refusal-order | Later | No-guide questions unpaced; 503 before no guide | fixed |
| 2026-12-19 | S81 slice 6 | architect | duplicated-rule | Later | Staff gate written twice; STAFF_TOPICS a third word list | later |
| 2026-12-19 | S81 slice 6 | architect | scope-value | Later | Third floating panel copy; fifth answerHours copy; worth check after a month on | later |
| 2026-12-19 | S81 slice 6 | tests, database | test-gap | Later | Simultaneous same-title create; other rollback conditions | later |
| 2026-12-19 | S81 slice 6 | wording, ux | wording | Later | Bot asks "What's it about?" for a written question; "Staff, connected Telegram" without Telegram | later |
| 2026-12-19 | S81 slice 6 fixes | ux | demo-gap | Should fix | Demo banner phone the API never sends | fixed |
| 2026-12-19 | S81 slice 6 fixes | accessibility | accessibility | Should fix | Focus lost after a failed Send to IT and on the first open | fixed |
| 2026-12-19 | S81 slice 6 fixes | tests, database | test-gap | Later | Own values from a linked setup; CODRIVER filter and report row untested (repeat: propose a check) | later |
| 2026-12-19 | S81 slice 6 fixes | architect, wording | wording | Later | Guide warning while already off; "Noted for How Co-driver did"; OFF offers Send to IT | later |
| 2026-12-19 | Staging visual check after c247913 | check:visual | test-gap | Later | The sideways report names the right-most element, which on a phone is the top bar once the whole layout has widened, not what widened it; its class list is split on the letter s (`/s+/` inside a template string needs `\\s+`) | fixed: it names the element sticking out furthest past its own parent, and inside it the longest unbroken word by length (never the word) |
| 2026-12-19 | Check-visual culprit fix (first run) | check:visual | accessibility | Should fix | The 14px of the staging finding was the top bar itself: until hydration a phone's top bar drew the full search box, not the search button, 13px past the header; a slow load (staging, or a busy demo) was measured before the swap. Every page had it, so it came and went | fixed: the screen's width picks the button or the box from the first paint (sm:hidden and max-sm:hidden) |
| 2026-12-21 | IT due past due (63cb90ca) | engineer, architect | duplicated-rule | Should fix | Dispatcher page "Remove by" shows raw dueOn while IT screens use the floored due day | fixed in the fixes commit |
| 2026-12-21 | IT due past due (63cb90ca) | tests | test-gap | Should fix | late=1 filter's new createdAt floor untested; reverting it keeps every suite green | fixed in the fixes commit |
| 2026-12-21 | IT due past due (63cb90ca) | architect | duplicated-rule | Later | Late filter writes its own copy of datedDueSql (third form of the rule) | fixed in the fixes commit |
| 2026-12-21 | IT due past due (63cb90ca) | engineer | wording | Later | admin.md Reports on-time rule omits the "never before IT was asked" floor | fixed in the fixes commit |
| 2026-12-21 | IT due past due (63cb90ca) | engineer, tests | demo-gap | Later | No demo removal recorded after its last day (dueDay always = dueOn) | later |
| 2026-12-21 | IT due past due (63cb90ca) | architect | duplicated-rule | Later | Removal page decides Overdue vs Due today with the browser's today() | later |
| 2026-12-21 | IT due past due (63cb90ca) | tests | test-gap | Later | No evening-Eastern createdAt case pinning SQL vs usDay agreement | later |
| 2026-12-21 | S85 design | privacy | privacy-masking | Should fix | Staging option (c) copied real staff into staging | fixed |
| 2026-12-21 | S85 design | privacy, security | security-boundary | Should fix | Risk text understated what Read Accounts and Edit Extensions reach | fixed |
| 2026-12-21 | S85 design | privacy | privacy-masking | Should fix | Whole contact block received; no allowlist pick; copy and marks kept with no end | fixed |
| 2026-12-21 | S85 design | architect, database | duplicated-rule | Should fix | Holders rule, phone key (E.164 vs 10 digits) and step verdict rebuilt instead of reused | fixed |
| 2026-12-21 | S85 design | database | db-integrity | Should fix | No lease, lock or readAt rule for the RingCentral read | fixed |
| 2026-12-21 | S85 design | security | security-boundary | Should fix | No RC_SETTINGS_CHANGED security event | fixed |
| 2026-12-21 | S85 design | ux | role-scope | Should fix | Edit recorded details offered to IT, who can't use it; no row menu; undefined Add to someone's record | fixed |
| 2026-12-21 | S85 design | ux, wording | missing-state | Should fix | Compare alerts and Settings not configured / JWT refused not drawn | fixed |
| 2026-12-21 | S85 design | accessibility, ux | accessibility | Should fix | 390 Compare: two phone designs, badge covered, tabs cut, tile label hits arrow | fixed |
| 2026-12-21 | S85 design | accessibility, ux | accessibility | Should fix | Use these: Status preselected, refusal not drawn, aria-label lacks visible text | fixed |
| 2026-12-21 | S85 design | accessibility | accessibility | Should fix | Focus after actions and status announcements unstated | fixed |
| 2026-12-21 | S85 design | ux, wording | wording | Should fix | "Check again" clashed with the built "Check Google now" | fixed |
| 2026-12-21 | S85 design | wording | wording | Should fix | "Company line" vs the built "Company mailbox" | fixed |
| 2026-12-21 | S85 design | wording | wording | Should fix | Untrue copy: tile hint, read-only line, status codes, a missing guide, Disable dialog | fixed |
| 2026-12-21 | S85 design | ux | missing-state | Should fix | Accounts register header with both Compare links not drawn | fixed |
| 2026-12-21 | S85 design | architect | scope-value | Should fix | Slice 2 was a week of work; split into lines and compare | fixed |
| 2026-12-21 | S85 slice 1 | engineer, accessibility, ux | missing-state | Should fix | Key on version:state remounts after a test, which loses the result dialog, the ROLE warning, the unsaved switch and focus | fixed |
| 2026-12-21 | S85 slice 1 | privacy, engineer | privacy-scope | Should fix | Staging email filter fails open: an ignored filter pages the whole account before dropping | fixed |
| 2026-12-21 | S85 slice 1 | wording, architect | wording | Should fix | Checks, switch and info alert describe slice 2's hourly read; footnote says it isn't built | fixed |
| 2026-12-21 | S85 slice 1 | ux | design-mismatch | Should fix | Test connection enabled with no credential (Google disables it) | fixed |
| 2026-12-21 | S85 slice 1 | architect | duplicated-rule | Should fix | Web works out the 30-day emptying date; the API should send emptiesAt | fixed |
| 2026-12-21 | S85 slice 1 | wording, engineer | wording | Should fix | Failure words give no next step; RC_TOKEN_401 headlined as a refused JWT | fixed |
| 2026-12-21 | S85 slice 1 | wording | wording | Should fix | Needs you gives an Eastern time with no zone; the page gives local time | fixed |
| 2026-12-21 | S85 slice 1 | tests | test-gap | Should fix | /555/ over row_to_json can match timestamps (flaky) | fixed |
| 2026-12-21 | S85 slice 1 | tests | test-gap | Should fix | No TIMEOUT test; no failure-after-sign-in (READ_USERS RC_403) test | fixed |
| 2026-12-21 | S85 slice 1 | tests, engineer | test-gap | Later | Switch and Test don't use the contracts.ts helpers (stale, race, refusal spends nothing) | fixed (race and refusal-keeps tests added) |
| 2026-12-21 | S85 slice 1 | tests | test-gap | Later | Retry, Retry-After, paging, ROLE UNKNOWN and web fallback edge cases | later |
| 2026-12-21 | S85 slice 1 | architect | scope-value | Later | Switch can turn on in slice 1 with nothing reading; ROLE check unverified | fixed (switch kept off until slice 2, the user's decision); ROLE check later |
| 2026-12-21 | S85 slice 1 | engineer | missing-state | Later | CONNECTED survives a replaced JWT with no retest | later |
| 2026-12-21 | S85 slice 1 | ux | missing-state | Later | Switch off empties the copy without asking (slice 2) | later |
| 2026-12-21 | S85 slice 1 | wording, privacy, accessibility | wording | Later | Raw step key title; "Never reads forwarding" wording; 32px button on phones | fixed (first two); later (button) |
| 2026-12-21 | S85 slice 1 fixes | wording | inconsistent-terms | Should fix | Refused headline keyed on lastFailureCode (a later timeout reworded a refused secret as a refused JWT); switch and badge still said JWT | fixed (refusedCode) |
| 2026-12-21 | S85 slice 1 fixes | ux, tests | test-gap | Later | Focus can fall to body if the dialog closes before the refresh; TIMEOUT warning not asserted | later |
| 2026-12-22 | S85 slice 2 | engineer, ux | missing-state | Should fix | Line and red alert don't follow a saved step or Refresh | fixed |
| 2026-12-22 | S85 slice 2 | engineer, tests | db-integrity | Should fix | Failed full read moves lastReadAt, so a number is called missing; BUSY untested | fixed |
| 2026-12-22 | S85 slice 2 | engineer | missing-state | Should fix | Handed-over number still on the leaver's user shows green | fixed |
| 2026-12-22 | S85 slice 2 | ux, wording | missing-state | Should fix | Found by email never says enabled or disabled | fixed |
| 2026-12-22 | S85 slice 2 | architect | duplicated-rule | Should fix | Removal line ignores company_mailboxes | fixed |
| 2026-12-22 | S85 slice 2 | engineer, wording | missing-state | Should fix | Number with no email called not in RingCentral without a look | fixed |
| 2026-12-22 | S85 slice 2 | wording, ux, engineer | wording | Should fix | Status line contradicts the alert, says Checked when nothing was, or is empty | fixed |
| 2026-12-22 | S85 slice 2 | ux, engineer, wording | missing-state | Should fix | Failing hourly read hidden; Test overwrites its failure code | fixed |
| 2026-12-22 | S85 slice 2 | accessibility | accessibility | Should fix | Check now drops focus while busy | fixed |
| 2026-12-22 | S85 slice 2 | tests | test-gap | Should fix | Staging person read, leave, 429 and credential-removed emptying untested | fixed |
| 2026-12-22 | S85 slice 2 | architect, privacy | privacy-scope | Later | rc_missed not in the Kept list; a day, not 5 minutes | fixed (table dropped) |
| 2026-12-22 | S85 slice 2 | engineer, security | role-scope | Later | Emergency administrator sees the check button | fixed |
| 2026-12-22 | S85 slice 2 | wording, architect | wording | Later | Google messages name the old button; ambiguous alert, extension and plurals | fixed |
| 2026-12-22 | S85 slice 2 | wording | missing-state | Later | Unassigned treated as not activated | fixed |
| 2026-12-22 | S85 slice 2 | database | db-integrity | Later | tick should empty when checks are off; emptyCopy lock order | fixed |
| 2026-12-22 | S85 slice 2 | architect | duplicated-rule | Later | accountHolders(only) beside accountOwners | fixed (accountOwners used) |
| 2026-12-22 | S85 slice 2 | tests | test-gap | Later | Hourly refusal, rc_numbers guard, BFF entry, shared email and 404 fallback | fixed |
| 2026-12-22 | S85 slice 2 | engineer | missing-state | Later | Checklist-started full read not on System health | fixed |
| 2026-12-22 | S85 slice 2 fixes | engineer | stale-read | Should fix | A saved step judged by a read from before the save (false red), Google too | fixed |
| 2026-12-22 | S85 slice 2 fixes | ux | missing-state | Should fix | Kept number whose user is not activated turned red | fixed |
| 2026-12-22 | S85 slice 2 fixes | ux | wording | Should fix | Delete now's message names a button that isn't there | fixed |
| 2026-12-22 | S85 slice 2 fixes | tests | flaky-test | Should fix | Newer-read test waits on itself for 6 seconds | fixed |
| 2026-12-22 | S85 slice 2 fixes | engineer | missing-state | Later | Half-failed save doesn't refresh the lines; kept number with a handed-over email stays amber | later |
| 2026-12-25 | Visual check reliability | engineer, architect | test-gap | Should fix | A page that hangs was measured as the page before it and passed; a role could take the previous role's menu | fixed |
| 2026-12-25 | Visual check reliability | engineer, architect | deploy-overlap | Should fix | The visual check's time limit was on the job, so a slow run could end as a cancelled check on dev or main, or stop before naming the page | fixed; the check then left CI (Dec 25) |
| 2026-12-25 | Visual check reliability | architect, engineer | test-gap | Should fix | On staging a page that never drew was only printed, its browser errors dropped, and the run passed | fixed |
| 2026-12-25 | Visual check reliability | engineer, architect | test-gap | Should fix | Two runs started together could choose the same port and one check the other's demo | fixed |
| 2026-12-25 | Visual check reliability | architect, engineer | test-gap | Later | Links that recovered on the second asking weren't named, and a server error could be reported as no answer | fixed |
| 2026-12-25 | Visual check reliability | engineer | test-gap | Later | A lost answer to the dead-page question counted as a live page | fixed |

| 2026-12-21 | S86 design | architect, database | duplicated-rule | Should fix | Register's used and the frees/needs rule disagreed (leavers, capitals, account) | fixed |
| 2026-12-21 | S86 design | architect, database, ux | stale-version | Should fix | Account version a weak signal; API decides again under the lock; one writer for paid | fixed |
| 2026-12-21 | S86 design | ux, wording | missing-state | Should fix | Ending a seat on an Over account asked, with untrue words | moot (ending never asks) |
| 2026-12-21 | S86 design | database | db-integrity | Should fix | No account lock or order for seat writers | fixed |
| 2026-12-21 | S86 design | database | db-integrity | Should fix | Recording a seat already ended lowered paid twice | moot (ending never asks) |
| 2026-12-21 | S86 design | database | deploy-overlap | Should fix | Missing vs null answer not defined | fixed |
| 2026-12-21 | S86 design | ux | missing-state | Should fix | One-click request cards and four dialogs not drawn | fixed |
| 2026-12-21 | S86 design | accessibility | accessibility | Should fix | No-answer state, RadioGroup error and focus after 409 | fixed |
| 2026-12-21 | S86 design | ux, wording | design-mismatch | Should fix | History, Who, Move dialog and request card redrawn unlike the built pages | fixed |
| 2026-12-21 | S86 design | ux | role-scope | Should fix | Paid counts on Lists reached dispatch managers and the GM | fixed |
| 2026-12-21 | S86 design | wording | wording | Should fix | Full / None free / none free; reviewer notes as page text; 0-1000 words | fixed |
| 2026-12-21 | S86 design | architect | scope-value | Should fix | One slice for four routes, dialogs, register, History and locks | fixed (3 slices) |
| 2026-12-21 | S86 design (fixes) | database | duplicated-rule | Should fix | New rule would have replaced section 84's who-else rule | fixed |
| 2026-12-21 | S86 design (fixes) | database, ux | scope-value | Should fix | 409 for a stale line on one-click saves; 409 with nowhere to show on cards | fixed |
| 2026-12-21 | S86 design (fixes) | database | lock-order | Should fix | Written lock order didn't match done() | fixed |
| 2026-12-21 | S86 design (fixes) | database, ux | missing-state | Should fix | Truckstop paid already recorded | fixed |
| 2026-12-21 | S86 design (fixes) | ux, wording | design-mismatch | Should fix | History card showed a cancel that can't happen; numbers disagreed | fixed |
| 2026-12-21 | S86 design (fixes) | wording | wording | Should fix | Move lines worded two ways; over line wrong when over by 2; reviewer note on the card | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | wording, ux | wording | Should fix | Number of seats card never says Over; a cleared number reads "Not recorded yet" with no next step | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | accessibility, ux | accessibility | Should fix | At 390px the not-recorded badge spills out of its pill (new) and Who's emails cross the card's edge (older) | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | accessibility | design-mismatch | Should fix | Account name link looks like plain text; the approved screen underlines it | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | wording | wording | Should fix | Register alert gives no step for an account over its seats (older) | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | tests | test-gap | Should fix | seatCount untested for the GM (never) and administrators (always) | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | tests | test-gap | Should fix | Clearing the number of seats never saved in a test | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | ux, engineer | demo-gap | Should fix | No Full DAT account in the demo, though the sheet lists one | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | accessibility | design-mismatch | Later | Number of seats card has no bottom padding with no changes | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | tests | test-gap | Later | demo-records.test can't notice a missing seatCount or billing | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | architect | duplicated-rule | Later | Truckstop-has-no-number in 3 places (fixed); Over in the web and the API | left as is (Dec 23): one comparison (used over seats) on each side, over the same numbers |
| 2026-12-22 | S86 slice 1 (88a5127d) | engineer | missing-state | Later | Archived DAT account's card points to a register it isn't in | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | ux | design-mismatch | Later | Over line and "Accounts register" in the card aren't links | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | tests | test-gap | Later | Capitals, archived filter and seat words untested | fixed |
| 2026-12-22 | S86 slice 1 (88a5127d) | ux | demo-gap | Later | Demo shows sign-in emails to a dispatch manager; the API sends null (older) | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | engineer, tests | refusal-order | Should fix | Use these saved a number held by someone else after switching to the user’s second number | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | engineer | missing-state | Should fix | A dispatcher’s own user with an unrecorded number showed as Nobody here | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | security, privacy, database, engineer | stale-version | Should fix | A mark outlived a change of the RingCentral user’s name or email | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | privacy, database | privacy-scope | Should fix | Ended marks and notes stayed stored and could come back | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | ux, wording | wording | Should fix | "Their manager corrects it" where only IT can | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | ux, accessibility, engineer | missing-state | Should fix | A tile left the Matching list open | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | security, privacy, engineer | role-scope | Should fix | Emergency administrator saw buttons that are refused | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | engineer | missing-state | Should fix | Read again after a failure said a read just happened | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | accessibility | accessibility | Should fix | Focus lost after cancelling Mark as known and after show all | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | ux | missing-state | Should fix | Mark as known dropped a typed reason without asking | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | architect | duplicated-rule | Should fix | Open IT work query copied from Google’s | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | wording | wording | Should fix | Company line terms, Needs you title, refusal naming a page IT can’t open | fixed |
| 2026-12-22 | S85 slice 3 (99af43ee) | tests | test-gap | Should fix | Record changes, second number, refused JWT, hand-over and note rules untested | fixed |
| 2026-12-22 | S85 slice 3 fixes (68717946) | judge | wording | Should fix | A second direct number asked the manager to record what one field can’t hold | fixed |
| 2026-12-22 | S85 slice 3 fixes (68717946) | judge | missing-state | Should fix | Leaver skip hid a missing number someone here still uses | fixed |
| 2026-12-22 | S85 slice 3 fixes (68717946) | judge | db-integrity | Later | Mark hash depended on unordered holders | fixed |
| 2026-12-22 | S85 slice 3 fixes (68717946) | judge | missing-state | Later | Clicks between tiles, or Ctrl+click, reset the list and search | fixed |
| 2026-12-22 | S85 slice 3 fixes (68717946) | judge | wording | Later | rcHere hid the other users of a number nobody owns | fixed |
| 2026-12-22 | S85 slice 3 fixes (68717946) | judge | design-mismatch | Later | Number not recorded missing from the sheet | fixed |
| 2026-12-22 | S85 slice 3 fixes (68717946) | judge | test-gap | Later | Web fromRingCentral condition untested | fixed |
| 2026-12-22 | Register states (c0918294) | engineer, tests | missing-state | Should fix | Handed-over account shows Closed once the recipient leaves | fixed |
| 2026-12-22 | Register states (c0918294) | database | db-integrity | Should fix | Retiring a number fails the NOT VALID email check on old dispatcher setups, so a move never finishes | fixed |
| 2026-12-22 | Register states (c0918294) | architect | duplicated-rule | Should fix | Retiring an old account written twice (move, rehire) | fixed |
| 2026-12-22 | Register states (c0918294) | engineer | missing-state | Should fix | Suspended old email after a move is "nobody here" on Compared with Google | fixed |
| 2026-12-22 | Register states (c0918294) | engineer, architect, database | wording | Should fix | "Replaced when they came back" shown after a move | fixed |
| 2026-12-22 | Register states (c0918294) | engineer | missing-state | Should fix | A mailbox recorded before they left can't be confirmed again | fixed |
| 2026-12-22 | Register states (c0918294) | tests | test-gap | Should fix | Other setups and older moves untested; hand-over untested | fixed |
| 2026-12-22 | Register states (c0918294) | engineer, database | db-integrity | Later | Move locks the person before their setups | fixed |
| 2026-12-22 | Register states (c0918294) | database | db-integrity | Later | Leaving time read per row without an index | fixed |
| 2026-12-22 | Register states (c0918294) | tests | test-gap | Later | A cancelled setup on no removal untested | fixed |
| 2026-12-22 | Register states (c0918294) | architect | scope-value | Later | movedAway stays until older moves are retired | later |
| 2026-12-22 | Register states (fixes, 7d9f0f13) | engineer, database | missing-state | Should fix | A rehire on a setup from before company emails kept the old number as theirs | fixed |
| 2026-12-22 | Register states (fixes, 7d9f0f13) | engineer | missing-state | Should fix | A closed handed-over account flagged again after its receiver returns and leaves | fixed |
| 2026-12-22 | Register states (fixes, 7d9f0f13) | database | db-integrity | Later | An extension without a number no longer cleared at a rehire | fixed |
| 2026-12-22 | Register states (fixes, 7d9f0f13) | engineer | missing-state | Later | Two-step hand-over: the last receiver leaving while the middle removal is open | later |
| 2026-12-22 | S86 slice 2 | ux, wording, architect | design-mismatch | Should fix | Request card shows "No free seat" as plain grey text, ignoring warn | fixed |
| 2026-12-22 | S86 slice 2 | wording, engineer | wording | Should fix | "Still in use… No seat changes" wrong on an add and contradictory on a removal | fixed |
| 2026-12-22 | S86 slice 2 | wording, ux | wording | Should fix | "No free seat" says Edit but not where it is | fixed |
| 2026-12-22 | S86 slice 2 | ux | design-mismatch | Should fix | Two scrollbars in setup's Update dialog (older cause in dialog.tsx) | fixed |
| 2026-12-22 | S86 slice 2 | tests | test-gap | Should fix | Parity test leaves out signIns for left, suspended and mixed-case seats | fixed |
| 2026-12-22 | S86 slice 2 | accessibility | accessibility | Should fix | A long sign-in email can't wrap in the seat line at 390px | fixed |
| 2026-12-22 | S86 slice 2 | tests | test-gap | Later | Demo test can't notice missing pools on requests and removals | fixed |
| 2026-12-22 | S86 slice 2 | engineer, database | missing-state | Later | Same-named DAT and Truckstop accounts share a key and label on a move | fixed |
| 2026-12-22 | S86 slice 2 | ux | demo-gap | Later | No request opens on "not recorded" or "in use"; accounts differ from the sheet | fixed |
| 2026-12-22 | S86 slice 2 | architect | duplicated-rule | Later | Who gets an account's seats written three ways | fixed |
| 2026-12-22 | S86 slice 2 | architect | scope-value | Later | Sheet's Shared code sentence contradicts what was built | fixed |
| 2026-12-22 | S86 slice 2 | tests | test-gap | Later | Request's choice of lines untested in the component | fixed (Dec 23): requestSeatLines, tested |
| 2026-12-22 | S86 slice 2 | tests | test-gap | Later | No test that adding to a full DAT account saves and shows Over by 1 | fixed |
| 2026-12-22 | S85 slice 3 merge (6d30b351) | engineer | missing-state | Should fix | A company line recorded before its holder left hid their enabled user once the removal finished | fixed |
| 2026-12-22 | S85 slice 3 merge (6d30b351) | engineer | duplicated-rule | Should fix | The removal line kept the old company line rule | fixed |
| 2026-12-22 | S85 slice 3 merge (6d30b351) | engineer | missing-state | Should fix | A number closed on a move, its email kept, asked the manager to record it again | fixed |
| 2026-12-22 | S85 slice 3 merge (6d30b351) | engineer | missing-state | Should fix | A closed number given to another user was still called the person who moved | fixed |
| 2026-12-22 | S85 slice 3 merge (6d30b351) | engineer | missing-state | Should fix | Several leavers on one number: the first by id was named | fixed |
| 2026-12-22 | S85 slice 3 merge (6d30b351) | engineer | missing-state | Later | A not activated user of someone who moved, then left, wasn’t listed | fixed |
| 2026-12-22 | Security page small fixes | engineer | test-gap | Should fix | documents suite still changed an administrator’s own password through Staff accounts | fixed |
| 2026-12-22 | Security page small fixes | engineer | db-integrity | Blocker | On dev, not this slice: claim-bot.ts reads a raw DELETE … RETURNING, so a report kept as real loses its stored files | fixed (same branch, with a test) |
| 2026-12-22 | Security page small fixes | engineer | db-integrity | Should fix | On dev, not this slice: claim-intake.ts reads a raw UPDATE … RETURNING, so an answered question keeps its buttons | fixed (same branch, with a test) |
| 2026-12-22 | Claims bot files | own search | db-integrity | Should fix | Not the same from an out-of-date page answered success and changed nothing (claim-reports.ts, same cause) | fixed |
| 2026-12-22 | Claims bot files | engineer | test-gap | Later | separate and help move answers checked only by status | fixed |
| 2026-12-22 | S85 slice 3, staging visual check | staging check | missing-state | Should fix | Not from this slice: for IT specialists, names in the Accounts register (Held by, and seats held by someone who left) link to /dispatch/dispatchers/:id, which answers Access denied; the page needs canOpenMember as other IT pages have | fixed (claude/elegant-lehmann-70b96a) |
| 2026-12-22 | S85 slice 3, staging visual check | staging check | missing-state | Should fix | Not from this slice: a link on an IT menu page opens /it/tasks/:id as a 404 on staging; cause: the board linked team lead sign-in cards to the setup page, a code bug since section 73, not old test data. The visual check counted neither a 404 nor Access denied as a problem | fixed (claude/elegant-lehmann-70b96a) |
| 2026-12-22 | System health 2+3 (b1f4b590) | engineer, architect, tests | missing-state | Should fix | A rival that long-polls loses to our short read, so Reading Telegram stays Working | fixed |
| 2026-12-22 | System health 2+3 (b1f4b590) | engineer | missing-state | Should fix | An MC’s failed Dispatch group read shows as Working | fixed |
| 2026-12-22 | System health 2+3 (b1f4b590) | wording, engineer | wording | Should fix | FAILED, HTTP_404, UNKNOWN_TABLE and CONFLICT words untrue or incomplete | fixed |
| 2026-12-22 | System health 2+3 (b1f4b590) | engineer | missing-state | Later | A video given up after 10 tries turns the job green; decide with review finding 6 | later |
| 2026-12-22 | System health 2+3 (b1f4b590) | architect | missing-state | Later | A transfer Google no longer knows keeps its job Failing; cancelled rows still checked | later |
| 2026-12-22 | System health 2+3 (b1f4b590) | wording | wording | Later | HTTP_429, HTTP_401 and TOO_MANY_MEMBERS show raw | fixed |
| 2026-12-22 | System health 2+3 (b1f4b590) | tests | test-gap | Later | Too-large video and never-read bot untested | fixed |
| 2026-12-22 | System health 2+3 (b1f4b590) | engineer | missing-state | Later | Actions off records success | not a problem |
| 2026-12-22 | S88 design | architect, security, database, privacy | db-integrity | Should fix | Another company’s Google result read as the main email’s; no event or account id named | fixed |
| 2026-12-22 | S88 design | security, privacy, ux, wording | privacy-scope | Should fix | Kept mailbox says Nothing to record while the leaver may know its password | fixed |
| 2026-12-22 | S88 design | wording, ux | wording | Should fix | Alias text can lead IT to close a staying person’s account; no true record for alias or not found | fixed |
| 2026-12-22 | S88 design | architect, privacy, security, database | db-integrity | Should fix | Nothing voids a record when the address is corrected | fixed |
| 2026-12-22 | S88 design | architect, security | duplicated-rule | Should fix | Who keeps an email open undefined; handedOver ignores the address | fixed |
| 2026-12-22 | S88 design | ux, architect, wording | missing-state | Should fix | Last record completes the step over forwarding or a hand-over | fixed |
| 2026-12-22 | S88 design | ux, architect | missing-state | Should fix | Only email elsewhere: Suspend shown as the manager’s choice | fixed |
| 2026-12-22 | S88 design | ux | missing-state | Should fix | Main email outside the count | fixed |
| 2026-12-22 | S88 design | architect, database | missing-state | Should fix | Undo misreads an In progress step | fixed |
| 2026-12-22 | S88 design | architect, database | missing-state | Should fix | Closed and kept don’t match the register’s rules | fixed |
| 2026-12-22 | S88 design | security | security-boundary | Should fix | Routes, roles and object scope not listed | fixed |
| 2026-12-22 | S88 design | database | db-integrity | Should fix | No lock order; a stale save after Google loses the record | fixed |
| 2026-12-22 | S88 design | database | deploy-overlap | Should fix | Finish check and older API completing not stated | fixed |
| 2026-12-22 | S88 design | architect, security, wording | duplicated-rule | Should fix | Refusals differ from the reused ones | fixed |
| 2026-12-22 | S88 design | ux, accessibility, wording | missing-state | Should fix | Partly done row and refused dialog not drawn | fixed |
| 2026-12-22 | S88 design | accessibility, ux | design-mismatch | Should fix | Rows and phone layout can’t come from the built checklist | fixed |
| 2026-12-22 | S88 design | accessibility | accessibility | Should fix | Focus, announcements and button names unstated | fixed |
| 2026-12-22 | S88 design | architect, wording, ux | scope-value | Should fix | MC Dispatch group tick: same words as the main one, no retry | fixed (slice 2) |
| 2026-12-22 | S88 design | ux, wording, privacy | design-mismatch | Should fix | Slice 2 screens unlike the built pages; name could reach View only | fixed |
| 2026-12-22 | S88 design | wording | wording | Should fix | Sheet and screens word the same states differently | fixed |
| 2026-12-22 | S88 design | architect, database | missing-state | Should fix | Several Google reads per page not specified | fixed |
| 2026-12-22 | S88 design | database | deploy-overlap | Later | Older web shows Task updated · Undefined | fixed |
| 2026-12-22 | S88 design | accessibility | design-mismatch | Later | Archive phone dialog not full height | fixed |
| 2026-12-22 | S88 design | wording | wording | Later | “Their” is ambiguous in the by-hand lines | fixed |
| 2026-12-22 | S88 design | accessibility | accessibility | Later | Long addresses don’t break in dialog titles | later |
| 2026-12-22 | S88 design | privacy | privacy-masking | Later | ownValues skips extensions inside companyAccounts | later |
| 2026-12-22 | S88 design fixes | ux | missing-state | Should fix | The “everything is recorded” line ignored forwarding and a handed-over main email | fixed |
| 2026-12-22 | S88 design fixes | ux | missing-state | Should fix | “Password changed” couldn’t be taken back | fixed |
| 2026-12-22 | S88 design fixes | architect | stale-version | Should fix | An address changed while Google works credits the result to the new address | fixed |
| 2026-12-22 | S88 design fixes | architect | missing-state | Should fix | Comparing by address would stop a fallen-through hand-over reopening the step | fixed |
| 2026-12-22 | S88 design fixes | architect | missing-state | Should fix | Source of “shared when marked as leaving” unusable, and no way to close one nobody needs | fixed |
| 2026-12-22 | S88 design fixes | architect | missing-state | Should fix | A real Suspend looks the same as nobody asked; clearing the main email resets the choice | fixed |
| 2026-12-22 | S88 design fixes | architect | missing-state | Should fix | A kept email would show as Left open in the register | fixed |
| 2026-12-22 | S88 design fixes | architect | security-boundary | Should fix | Slice 2’s route for account requests not listed | fixed |
| 2026-12-22 | Section 87 design | ux, wording, architect, security, database | missing-state | Should fix | Dialog promises a compare page catches a live account it doesn’t read | fixed |
| 2026-12-22 | Section 87 design | ux, architect, database | missing-state | Should fix | Open removal that doesn’t list the account has no row | fixed |
| 2026-12-22 | Section 87 design | ux, architect | duplicated-rule | Should fix | Second Record as closed for accounts at another company | fixed |
| 2026-12-22 | Section 87 design | ux, wording, architect | missing-state | Should fix | Held by 2 people: advice that can’t work for IT setups | fixed |
| 2026-12-22 | Section 87 design | architect, database, security | missing-state | Should fix | Mailbox, closure and a later removal: which wins | fixed |
| 2026-12-22 | Section 87 design | security, database | privacy-scope | Should fix | Closures outlive the deleted person | fixed |
| 2026-12-22 | Section 87 design | architect, database | duplicated-rule | Should fix | API should decide reason and button; slice 1 to 2 overlap | fixed |
| 2026-12-22 | Section 87 design | ux, wording, accessibility | stale-version | Should fix | 409 leaves the failing button; reload unclear | fixed |
| 2026-12-22 | Section 87 design | database | stale-version | Should fix | Recording again keeps the old checker and note | fixed |
| 2026-12-22 | Section 87 design | accessibility | accessibility | Should fix | Focus and lasting status unstated | fixed |
| 2026-12-22 | Section 87 design | ux, accessibility, wording | design-mismatch | Should fix | Phone: tabs cut, new cards, no Export, "every" claim | fixed |
| 2026-12-22 | Section 87 design | wording | wording | Should fix | State-named buttons, "given to nobody", "Also used by" with no holder | fixed |
| 2026-12-22 | Section 87 design | ux | missing-state | Should fix | Empty message above matching load board rows | fixed |
| 2026-12-22 | Section 87 design | ux | missing-state | Should fix | Over by 1 can’t reach the number of seats | fixed |
| 2026-12-22 | Section 87 design | ux | design-mismatch | Should fix | Closed screen lacks the alert | fixed |
| 2026-12-22 | Section 87 design | ux | missing-state | Later | "Not checked" lines lead nowhere | fixed |
| 2026-12-22 | Section 87 design | security | stale-version | Later | Closure may answer for a leaver not shown | fixed |
| 2026-12-22 | Section 87 design | security | security-boundary | Later | New routes not named in the sheet | fixed |
| 2026-12-22 | Section 87 design | wording, ux | wording | Later | "Undo closed" phrase and placement | fixed |
| 2026-12-22 | Section 87 design | accessibility | accessibility | Later | Search counts not announced | fixed |
| 2026-12-22 | Section 87 design | wording | wording | Later | Timeout message isn’t the workspace’s | fixed |
| 2026-12-22 | Section 87 design | wording, security, architect, database | missing-state | Should fix | Pass 2: closing an account at another company closes its number too | fixed |
| 2026-12-22 | Section 87 design | ux, wording, security, architect, database | db-integrity | Should fix | Pass 2: that record’s own note could be lost | fixed |
| 2026-12-22 | Section 87 design | architect, database | missing-state | Should fix | Pass 2: a closed old account would make someone who moved a holder | fixed |
| 2026-12-22 | Section 87 design | security | security-boundary | Should fix | Pass 2: "a read covers it" undefined for numbers | fixed |
| 2026-12-22 | Section 87 design | ux, wording, architect | missing-state | Should fix | Pass 2: Held by 2 people, order of lines and other companies | fixed |
| 2026-12-22 | Section 87 design | accessibility | accessibility | Should fix | Pass 2: focus and note after a refusal | fixed |
| 2026-12-22 | Section 87 design | ux, accessibility | design-mismatch | Should fix | Pass 2: phone lacks the "Not checked" lines | fixed |
| 2026-12-22 | IT dead links (83841c1e) | wording, engineer, ux | wording | Should fix | The register told IT to ask the manager to close accounts only IT closes | fixed |
| 2026-12-22 | IT dead links (83841c1e) | visual check | demo-gap | Should fix | Demo notices named another manager’s applicants and owner-operators had ids of their own, so their links were 404s | fixed |
| 2026-12-22 | IT dead links (83841c1e) | tests, engineer | test-gap | Should fix | A link answering 500 or nothing twice was only printed; a crash after the page began to answer counted as fine | fixed |
| 2026-12-22 | IT dead links (83841c1e) | architect, tests, engineer | test-gap | Should fix | The visual baseline still tolerated three fixed problems | fixed |
| 2026-12-22 | IT dead links (83841c1e) | ux, accessibility | missing-state | Later | A seat of someone who left had no link for IT | fixed |
| 2026-12-22 | IT dead links (83841c1e) | wording | wording | Later | The End seat sentence was hard to read | fixed |
| 2026-12-22 | IT dead links (83841c1e) | ux, accessibility | missing-state | Later | A finished sign-in card opens the whole Finished list, with nothing pointing to the person | later |
| 2026-12-22 | IT dead links (83841c1e) | tests | test-gap | Later | The demo test only counted sign-ins | fixed |
| 2026-12-22 | IT dead links (83841c1e) | tests | test-gap | Later | canOpenMember untested on setup, leave and help answers, and for the GM | later |
| 2026-12-22 | IT dead links (83841c1e) | architect | duplicated-rule | Later | Two older copies of the “may open a dispatcher’s page” rule (Compared with RingCentral, load board account page); keep the emergency administrator’s exception | later |
| 2026-12-22 | IT dead links (83841c1e) | accessibility | accessibility | Later | Linked names in the register look like plain text until hover | later |
| 2026-12-22 | IT dead links (83841c1e) | accessibility | accessibility | Later | Older: at 390px the “Still open for someone who left” badge text runs outside its pill, and long emails in Needs you run under Open removal | later |
| 2026-12-22 | IT dead links (83841c1e) | ux | design-mismatch | Later | Older: on phones the Sign-ins list shows Create sign-in twice | later |
| 2026-12-22 | IT dead links (fixes, ae4e4cd6) | engineer, ux | missing-state | Later | Older: an account a finished removal never listed stays “Still open for someone who left”, and nobody has a step to record it closed; needs a decision | later |
| 2026-12-22 | IT dead links, staging visual check | staging check | test-gap | Should fix | The new link check asked staging for up to 32 pages at once, past the web’s 10 second limit, so working pages (15 kinds, then 4) were listed as server errors | fixed: on staging it asks for one link at a time |
| 2026-12-22 | IT dead links, staging visual check | section 85 session | query-cost | Later | Older: a dispatcher’s page is the heaviest of the four kinds (about 1 second on a quiet staging): GET dispatch/members/:id ran 66 queries locally with 120 fictional people, 37 one after another, none over about 8 ms | later |
| 2026-12-22 | S85 slice 3, staging test | staging test | wording | Should fix | Turning the RingCentral checks off with a mark asked “Saving does this outside the workspace · Save and post”, though nothing is posted: the save bar's words were fixed for Telegram posts | fixed |
| 2026-12-22 | S87 slice 1 | wording, ux | wording | Should fix | Not a mailbox promises a flag that may never come; saved line doesn’t say where the row is | fixed |
| 2026-12-22 | S87 slice 1 | architect, engineer, security | duplicated-rule | Should fix | No mailbox while an open removal lists it: enforced only in the browser | fixed |
| 2026-12-22 | S87 slice 1 | accessibility, ux, engineer | accessibility | Should fix | Focus lost when closing a refused dialog whose row changed | fixed |
| 2026-12-22 | S87 slice 1 | tests | test-gap | Should fix | Search misses a number typed with +1 | fixed |
| 2026-12-22 | S87 slice 1 | architect | duplicated-rule | Should fix | Last day worked out twice; RingCentral page shows a date never known | fixed |
| 2026-12-22 | S87 slice 1 | wording | wording | Should fix | "Theirs" and "their manager" don’t say whose | fixed |
| 2026-12-22 | S87 slice 1 | tests | test-gap | Should fix | Swapped reason sentences would pass | fixed |
| 2026-12-22 | S87 slice 1 | database | deploy-overlap | Later | Older API: "No open removal lists it" stated without knowing | fixed |
| 2026-12-22 | S87 slice 1 | engineer | wording | Later | Left date without a year, here and on Compared with RingCentral | fixed |
| 2026-12-22 | S87 slice 1 | accessibility, ux | accessibility | Later | Saving seats from Not checked focuses the first row | fixed |
| 2026-12-22 | S87 slice 1 | engineer | late-response | Later | Refresh after a save can take focus from Search | fixed |
| 2026-12-22 | S87 slice 1 | accessibility | accessibility | Later | Clear search is 32px on a phone | fixed |
| 2026-12-22 | S87 slice 1 | engineer | missing-state | Later | Row id drops "_", so two emails can share a key | fixed |
| 2026-12-22 | S87 slice 1 | architect | duplicated-rule | Later | hasSeatNumber by provider, seatsOf by billing | fixed |
| 2026-12-22 | S87 slice 1 | architect | scope-value | Later | Focus handling duplicated with the RingCentral compare page | fixed |
| 2026-12-22 | S87 slice 1 | tests | test-gap | Later | leftOn accepts any date; two leavers not tested through the API | fixed |
| 2026-12-22 | S87 slice 1 fixes | wording | wording | Should fix | New refusal unclear on the two compare pages (no account, no place) | fixed |
| 2026-12-22 | S87 slice 1 fixes | engineer, ux, accessibility | accessibility | Later | Focus lost when a refused dialog is closed before the refresh; pulled back from another tab | fixed |
| 2026-12-22 | S87 slice 1 fixes | tests | test-gap | Later | Changed case no longer proved a mailbox on a finished removal stays one | fixed |
| 2026-12-22 | S87 slice 1 fixes | architect | duplicated-rule | Later | withoutMailbox works out the next state in the web | fixed (S87 slice 2): the API sends without |
| 2026-12-22 | S92 design | architect, security, privacy, database | security-boundary | Should fix | Unused Telegram connect links survive Secure account | fixed |
| 2026-12-22 | S92 design | architect, security, privacy, database | db-integrity | Should fix | Unlock and new passwords can't clear the per-address limit | fixed |
| 2026-12-22 | S92 design | ux, security, wording | missing-state | Should fix | Sign out everywhere: Google still open on the laptop; lost phone misdirected | fixed |
| 2026-12-22 | S92 design | database | stale-version | Should fix | Links added after the dialog opened are missed | fixed |
| 2026-12-22 | S92 design | ux, privacy, wording, security | missing-state | Should fix | 7-day list claims more than it checks; ticks ignore it | fixed |
| 2026-12-22 | S92 design | ux, security | wording | Should fix | "Reset Google first" leaves the thief signed in | fixed |
| 2026-12-22 | S92 design | ux | missing-state | Should fix | Reset password doesn't point to Secure account | fixed |
| 2026-12-22 | S92 design | security, database | refusal-order | Should fix | Code check order; a rolled-back wrong code isn't counted | fixed |
| 2026-12-22 | S92 design | architect | duplicated-rule | Should fix | Administrator rule: no route table or single function | fixed |
| 2026-12-22 | S92 design | architect, security, database | security-boundary | Should fix | Changing your own email unsettled | fixed |
| 2026-12-22 | S92 design | security, architect | security-boundary | Should fix | Message may reach only the person who did it | fixed |
| 2026-12-22 | S92 design | ux, architect | missing-state | Should fix | Code step not drawn in Staff accounts | fixed |
| 2026-12-22 | S92 design | security, wording | wording | Should fix | A used code is told to enter the same code | fixed |
| 2026-12-22 | S92 design | wording | wording | Should fix | Telegram promise can be false | fixed |
| 2026-12-22 | S92 design | security, wording, privacy | wording | Should fix | Code-lock alert can be untrue | fixed |
| 2026-12-22 | S92 design | architect, security | scope-value | Should fix | Wrong passwords get the heaviest advice | fixed |
| 2026-12-22 | S92 design | ux, security | missing-state | Should fix | Lock alerts not grouped | fixed |
| 2026-12-22 | S92 design | ux, wording | missing-state | Should fix | Unlock variants missing; tick drawn already ticked | fixed |
| 2026-12-22 | S92 design | wording | wording | Should fix | Where a limit applies and when it ends were wrong | fixed |
| 2026-12-22 | S92 design | wording, ux | missing-state | Should fix | Own-account lock advice incomplete | fixed |
| 2026-12-22 | S92 design | privacy, database | privacy-scope | Should fix | "Claude is sent nothing" untrue (morning plan) | fixed |
| 2026-12-22 | S92 design | database | stale-version | Should fix | 10-minute refusal covers only Secure account | fixed |
| 2026-12-22 | S92 design | ux | missing-state | Should fix | Secure again and Reset's lost-answer states | fixed |
| 2026-12-22 | S92 design | database | deploy-overlap | Should fix | Older API ignores or refuses the new fields | fixed |
| 2026-12-22 | S92 design | ux, accessibility | design-mismatch | Should fix | Two phone designs, one without history | fixed |
| 2026-12-22 | S92 design | accessibility | accessibility | Should fix | Focus, vanishing alerts, touch size | fixed |
| 2026-12-22 | S92 design | wording | missing-state | Should fix | Signature deletion not shown | fixed |
| 2026-12-22 | S92 design | ux | missing-state | Should fix | Open in Staff accounts: no target | fixed |
| 2026-12-22 | S92 design fixes | ux | missing-state | Should fix | Password screen's stolen-account words after Reset two-step | fixed |
| 2026-12-22 | S92 design fixes | ux | wording | Should fix | Own account after wrong passwords: sheet and screen disagree | fixed |
| 2026-12-22 | S92 design fixes | security | missing-state | Should fix | Slice 1's menu out of view at 1366px until slice 2 | fixed |
| 2026-12-22 | S92 design fixes | security | stale-version | Should fix | Two-step changed after the dialog opened is kept | fixed |
| 2026-12-22 | S92 design fixes | security | db-integrity | Should fix | Lock order against the bot not stated | fixed |
| 2026-12-22 | S87 slice 1 fixes | architect | duplicated-rule | Later | withoutMailbox works out the next state in the web | fixed |
| 2026-12-22 | S87 slice 2 | engineer | missing-state | Should fix | A closed answer hides an account an open removal lists later | fixed |
| 2026-12-22 | S87 slice 2 | architect, engineer, wording | duplicated-rule | Should fix | Register closes an email a load board seat uses, with no warning | fixed |
| 2026-12-22 | S87 slice 2 | wording, ux, engineer | wording | Should fix | Dialog and saved line wrong about the account's second value | fixed |
| 2026-12-22 | S87 slice 2 | ux | missing-state | Should fix | IT not told a close at another company can't be taken back by them | fixed |
| 2026-12-22 | S87 slice 2 | ux | design-mismatch | Should fix | Not closed and Not a mailbox have no button border | fixed |
| 2026-12-22 | S87 slice 2 | tests | test-gap | Should fix | Numbers, the same person returning, and a removal that doesn't list it untested | fixed |
| 2026-12-22 | S87 slice 2 | architect, tests | duplicated-rule | Should fix | Google coverage looser than GoogleSources; main company untested | fixed |
| 2026-12-22 | S87 slice 2 | ux, engineer, architect | missing-state | Later | Removal refusal without its button when someone also uses it | fixed |
| 2026-12-22 | S87 slice 2 | accessibility | accessibility | Later | Focus on the Note skips the check and warning | fixed |
| 2026-12-22 | S87 slice 2 | accessibility | accessibility | Later | Open removal in the refused dialog not full width on a phone | fixed |
| 2026-12-22 | S87 slice 2 | wording | wording | Later | Number-only company account doesn't say whose RingCentral | fixed |
| 2026-12-22 | S87 slice 2 | architect | duplicated-rule | Later | Page works out again who the answer covers | not a problem (Dec 23): one line over what the API sends, and the API checks the people again when saving |
| 2026-12-22 | S87 slice 2 | architect | duplicated-rule | Later | Closure cleanup keeps its own list of sources | fixed (Dec 23): COLUMNS shared in slice 3, and a test keeps each source |
| 2026-12-22 | S87 slice 2 | architect | duplicated-rule | Later | keyOf repeats phoneKey and sharedKey | fixed |
| 2026-12-22 | S87 slice 2 | privacy, architect | scope-value | Later | Two area docs miss closures and closeCompanyAccount | fixed |
| 2026-12-22 | S87 slice 2 | tests | test-gap | Later | Two closes at once (fixed), evening day, and without CLOSED or null untested | fixed (Dec 23) |
| 2026-12-22 | S87 slice 2 | engineer | missing-state | Later | A company mailbox recorded earlier hides an account an open removal lists later | fixed (Dec 23) |
| 2026-12-23 | S87 slice 2 fixes | wording, engineer | wording | Later | Dialog says a value closes, or that nothing else flags it, when another record still holds it | fixed |
| 2026-12-23 | S87 slice 2 fixes | tests | test-gap | Later | Main company with no key, and answers named by a setup or shared account, untested | fixed (Dec 23) |
| 2026-12-23 | S92 slice 1 | security | security-boundary | Should fix | An administrator’s request under way survives Secure account | fixed |
| 2026-12-23 | S92 slice 1 | security | security-boundary | Should fix | Unlinking own Google restores a signed-out session | fixed |
| 2026-12-23 | S92 slice 1 | privacy | privacy-scope | Should fix | Help requests still answer a disconnected Telegram chat | fixed |
| 2026-12-23 | S92 slice 1 | engineer, ux | missing-state | Should fix | An off account that is locked offers Secure account | fixed |
| 2026-12-23 | S92 slice 1 | wording | wording | Should fix | Sign out warning gives the wrong reason with two-step off | fixed |
| 2026-12-23 | S92 slice 1 | accessibility | accessibility | Should fix | Focus lost closing a dialog opened from a row’s menu | fixed |
| 2026-12-23 | S92 slice 1 | accessibility | accessibility | Should fix | Alert’s link button under 40px on phones | fixed |
| 2026-12-23 | S92 slice 1 | engineer, security, tests | limit-accounting | Should fix | Setup and Google-link limits survive; ended limits untested | fixed |
| 2026-12-23 | S92 slice 1 | tests | test-gap | Should fix | No longer an administrator untested | fixed |
| 2026-12-23 | S92 slice 1 | tests | test-gap | Should fix | Unknown-email assertion can’t fail | fixed |
| 2026-12-23 | S92 slice 1 | all | several | Later | Ten items, most fixed; the rest in docs/reviews/section-92-slice-1-stolen-accounts.md | later |
| 2026-12-23 | S92 slice 1 (fixes) | privacy, engineer | privacy-scope | Should fix | Replies in a disconnected chat still reach the help request | fixed |
| 2026-12-23 | S92 slice 1 (fixes) | privacy, engineer | missing-state | Should fix | A request someone else forwarded is cut off too | fixed |
| 2026-12-23 | S92 slice 1 (fixes) | ux | wording | Should fix | Help request page untrue once cut off | fixed |
| 2026-12-23 | S92 slice 1 (fixes) | tests | test-gap | Should fix | Old sign-in check passes for a used code; 7-day tick untested | fixed |
| 2026-12-23 | S92 slice 1 (fixes) | privacy | privacy-scope | Later | Requests in a chat disconnected before Secure account keep it | later |
| 2026-12-23 | S92 slice 2 | engineer, architect, security, tests | stale-version | Should fix | Reset again replaces a password the person chose themselves | fixed |
| 2026-12-23 | S92 slice 2 | ux, accessibility | accessibility | Should fix | Reset button off with no reason while the account is read | fixed |
| 2026-12-23 | S92 slice 2 | accessibility | accessibility | Should fix | Reset dialog opens on the tick, past What happens | fixed |
| 2026-12-23 | S92 slice 2 | wording | wording | Should fix | Reset says lost phone to someone on email codes | fixed |
| 2026-12-23 | S92 slice 2 | tests | test-gap | Should fix | resetMakesPassword and event details untested in GET security | fixed |
| 2026-12-23 | S92 slice 2 | tests | test-gap | Should fix | Reset refusals don’t check that nothing changed | fixed |
| 2026-12-23 | S92 slice 2 | wording | wording | Should fix | History says Role changed for a dispatcher record change | fixed |
| 2026-12-23 | S92 slice 2 | all | several | Later | Ten items, five fixed; the rest in docs/reviews/section-92-slice-2-lost-phone.md | later |
| 2026-12-23 | S87 slice 2 staging | staging test | test-gap | Should fix | Can't-check warning missing on an account no other company holds: the row compared with its own copy | fixed |
| 2026-12-22 | S88 slice 1 | engineer | db-integrity | Should fix | Kept email loses its keeper after a hand-over by kind | fixed |
| 2026-12-22 | S88 slice 1 | wording | wording | Should fix | Alert and leaving dialog say a kept shared email closes | fixed |
| 2026-12-22 | S88 slice 1 | engineer, ux | missing-state | Should fix | No removal for a support with only an other-company account | fixed |
| 2026-12-22 | S88 slice 1 | architect, wording | duplicated-rule | Should fix | Hand-over compared by kind in three places | fixed |
| 2026-12-22 | S88 slice 1 | ux | missing-state | Should fix | Record dialog preselects against the row | fixed |
| 2026-12-22 | S88 slice 1 | architect, database | duplicated-rule | Should fix | Sharing change clears the main email's result | fixed |
| 2026-12-22 | S88 slice 1 | database | db-integrity | Should fix | Undo ignores emailDone on a reopened step | fixed |
| 2026-12-22 | S88 slice 1 | ux, accessibility | accessibility | Should fix | Main button: no focus move or status | fixed |
| 2026-12-22 | S88 slice 1 | ux | missing-state | Should fix | Stale "left to record" line | fixed |
| 2026-12-22 | S88 slice 1 | accessibility | accessibility | Should fix | Focus jumps to the password button | fixed |
| 2026-12-22 | S88 slice 1 | wording | wording | Should fix | Raw Google codes; unconfirmed shown as failed | fixed |
| 2026-12-22 | S88 slice 1 | engineer | missing-state | Should fix | "Google matches" with a company unreached | fixed |
| 2026-12-22 | S88 slice 1 | wording | wording | Should fix | Asks for a password change already made | fixed |
| 2026-12-22 | S88 slice 1 | security, tests | test-gap | Should fix | Role snapshot not updated | fixed |
| 2026-12-22 | S88 slice 1 | tests | test-gap | Should fix | Keeper and ended-removal guards untested | fixed |
| 2026-12-22 | S88 slice 1 | tests | demo-gap | Should fix | Demo test can't fail for the new fields | fixed |
| 2026-12-22 | S88 slice 1 | database | db-integrity | Should fix | Close request's finish locks in reverse order | fixed |
| 2026-12-22 | S88 slice 1 | all | several | Later | Ten items; copy each to the Later list | later |
| 2026-12-22 | S88 slice 1 (fixes) | engineer | missing-state | Should fix | "Google matches" with a buttons-off company unreached; wrong Google named | fixed |
| 2026-12-22 | S88 slice 1 (fixes) | ux, accessibility | accessibility | Should fix | Focus lost when the main email is the last work, or is deleted | fixed |
| 2026-12-22 | S88 slice 1 (fixes) | wording | wording | Should fix | "Close them" beside a kept email; "open again" for one never closed | fixed |
| 2026-12-22 | S88 slice 1 (fixes) | architect, database | duplicated-rule | Should fix | Main email losing its hand-over left the step Completed | fixed |
| 2026-12-22 | S88 slice 1 (fixes) | engineer, tests | db-integrity | Later | Kept email lost its keeper when the person chosen left too | fixed |
| 2026-12-22 | S88 slice 1 (fixes) | database | db-integrity | Later | A close request’s task locks its request before the person | later |
| 2026-12-22 | S88 slice 1 (fixes) | wording | wording | Later | Dialog and Activity show a raw code for an unconfirmed part | later |
| 2026-12-22 | S88 slice 1 (fixes) | engineer | missing-state | Later | Account added during a support’s notice makes no removal (slice 2) | fixed |
| 2026-12-22 | S88 slice 1 (fixes) | ux | missing-state | Later | Leaving card doesn’t name an account with only a number | later |
| 2026-12-22 | S88 slice 1 (fixes) | tests | test-gap | Later | dropHandOver keeping the main result is untested | later |
| 2026-12-23 | S88 slice 2 | engineer | missing-state | Should fix | Compares blame a leaver's closed account for another's live user | fixed |
| 2026-12-23 | S88 slice 2 | security | missing-state | Should fix | Request button can close an email the person still uses | fixed |
| 2026-12-23 | S88 slice 2 | engineer, ux | missing-state | Should fix | Request's Google line and button stale after Update or Refresh | fixed |
| 2026-12-23 | S88 slice 2 | engineer, architect, database | missing-state | Should fix | Reopened account during a notice opens no removal | fixed |
| 2026-12-23 | S88 slice 2 | engineer | missing-state | Should fix | Undo leaves a turned-off number Active | fixed |
| 2026-12-23 | S88 slice 2 | privacy | audit-accuracy | Should fix | closedBy names who finished or undid, not who closed | fixed |
| 2026-12-23 | S88 slice 2 | ux, wording | missing-state | Should fix | No button, no reason, and a note naming a button | fixed |
| 2026-12-23 | S88 slice 2 | wording, ux | wording | Should fix | Undo and Rehire send IT to a page IT can't open | fixed |
| 2026-12-23 | S88 slice 2 | wording | wording | Should fix | "Google refused" when Google wasn't asked | fixed |
| 2026-12-23 | S88 slice 2 | accessibility | accessibility | Should fix | Focus and status lost after a request's close | fixed |
| 2026-12-23 | S88 slice 2 | accessibility | accessibility | Should fix | Dialog and error vanish after a 409 | fixed |
| 2026-12-23 | S88 slice 2 | engineer | role-scope | Should fix | Emergency administrator offered Check Google now | fixed |
| 2026-12-23 | S88 slice 2 | tests | test-gap | Should fix | Move, retry, Undo split and group refusal untested | fixed |
| 2026-12-23 | S88 slice 2 | all | several | Later | Twelve items; copy each to the Later list | later |
| 2026-12-23 | S88 slice 2 (fixes) | engineer, ux | missing-state | Should fix | “Already suspended, record it” shown for Delete and for forwarding not set | fixed |
| 2026-12-23 | S88 slice 2 (fixes) | security | security-boundary | Later | Close request could close the new email of the same person’s open move | fixed |
| 2026-12-23 | S88 slice 2 (fixes) | engineer | missing-state | Later | Older finished removals listed as “only the number was turned off” | fixed |
| 2026-12-23 | S88 slice 2 (fixes) | tests | test-gap | Later | Number closed with its email, and a request’s forwarding, untested | fixed |
| 2026-12-23 | S88 slice 2 (fixes) | accessibility | accessibility | Later | Focus lost if the whole request finishes or is cancelled behind an open dialog | later |
| 2026-12-23 | S88 slice 2 (fixes) | judge | missing-state | Later | Delete by hand advised for a suspended email without saying who still needs it | fixed |
| 2026-12-23 | S88 slice 2 (merge) | engineer | missing-state | Should fix | Record as closed (S87) could close an account IT kept open for someone | fixed |
| 2026-12-22 | S90 design | architect, database, ux, wording | missing-state | Should fix | No per-job table: needs, switch, still going or nothing to do | fixed |
| 2026-12-22 | S90 design | architect, ux, database | missing-state | Should fix | Paused Google and RingCentral reads shown Late, with advice that can’t work | fixed |
| 2026-12-22 | S90 design | database, architect, ux, wording | missing-state | Should fix | A cut-off Monday run shows as fine | fixed |
| 2026-12-22 | S90 design | architect, database, ux, accessibility | scope-value | Should fix | Waiting clears Late at every restart (state removed) | fixed |
| 2026-12-22 | S90 design | database, architect | missing-state | Should fix | A check turned on, or a new key that passed, is Late or Failing at once | fixed |
| 2026-12-22 | S90 design | ux, database, architect | missing-state | Should fix | The 90-day key reminder hides a failing MC read | fixed |
| 2026-12-22 | S90 design | wording | wording | Should fix | “Nothing is lost” untrue for Telegram | fixed |
| 2026-12-22 | S90 design | wording | wording | Should fix | Green banner while Telegram isn’t set up | fixed |
| 2026-12-22 | S90 design | wording | wording | Should fix | State-first names; “No longer set up” | fixed |
| 2026-12-22 | S90 design | ux | missing-state | Should fix | Needs you row has no limit | fixed |
| 2026-12-22 | S90 design | wording, accessibility | wording | Should fix | Times from another day without a date | fixed |
| 2026-12-22 | S90 design | accessibility, ux | accessibility | Should fix | Jump skips the advice, no focus target; one column at 640–1279px too | fixed |
| 2026-12-22 | S90 design | accessibility, ux | missing-state | Should fix | Phone: all-working and opened list not drawn | fixed |
| 2026-12-22 | S90 design | accessibility, ux | accessibility | Should fix | Phone buttons differ from the built parts | fixed |
| 2026-12-22 | S90 design | database | missing-state | Should fix | Pass 2: Staff alerts also emails, so it doesn’t need the bot | fixed |
| 2026-12-22 | S90 slice 1 | wording, tests | wording | Should fix | “Neither email nor the Telegram bot isn’t set up” | fixed |
| 2026-12-22 | S90 slice 1 | engineer, wording | missing-state | Should fix | A Monday run that threw shows as Didn’t finish after 3 hours | fixed |
| 2026-12-22 | S90 slice 1 | accessibility | accessibility | Should fix | See background jobs loses focus to the page | fixed |
| 2026-12-22 | S90 slice 1 | engineer | role-scope | Should fix | MC line links the emergency administrator to a 404 | fixed |
| 2026-12-22 | S90 slice 1 | tests | test-gap | Should fix | Unfinished run keeping the last finish untested | fixed |
| 2026-12-22 | S90 slice 1 | tests | test-gap | Should fix | Lease, 409 and still-going runs don’t check lastFinishedAt | fixed |
| 2026-12-22 | S90 slice 1 | tests | test-gap | Should fix | MC’s new key clearing an old failure untested | fixed |
| 2026-12-22 | S90 slice 1 | architect | duplicated-rule | Later | Why an MC’s reads are paused, worked out in several places | fixed (notChecked’s SQL stays) |
| 2026-12-22 | S90 slice 1 | architect | duplicated-rule | Later | Applicant updates’ timer reads STAFF_ALERTS.everyMs | fixed |
| 2026-12-22 | S90 slice 1 | architect | duplicated-rule | Later | MISSING repeats JOB_RULES.needs | later |
| 2026-12-22 | S90 slice 1 | engineer | missing-state | Later | An unrelated settings save hides a failure until the next read | later |
| 2026-12-22 | S90 slice 1 | ux | demo-gap | Later | No demo job line with a link | fixed |
| 2026-12-22 | S90 slice 1 | tests | test-gap | Later | Monday failed > 0 and stuck-first order untested | fixed |
| 2026-12-22 | S90 slice 1 | wording | wording | Later | Unnamed encryption key; “Actions” for One-click actions | fixed |
| 2026-12-22 | S90 slice 1 | accessibility | accessibility | Later | Try again 32px high on phones | fixed |
| 2026-12-22 | S90 slice 1 | tests | test-gap | Later | Pass 2: emergency administrator’s line not tested over HTTP | later |
| 2026-12-23 | S90 slice 2 | ux, architect | missing-state | Should fix | Jobs row gone when IT tasks’ read fails | fixed |
| 2026-12-23 | S90 slice 2 | engineer | missing-state | Should fix | An MC failing only on its Dispatch group never reaches Needs you | fixed |
| 2026-12-23 | S90 slice 2 | wording | wording | Should fix | RingCentral and database codes shown as code on the home page | fixed |
| 2026-12-23 | S90 slice 2 | tests | test-gap | Should fix | “Never a code” check passes for a lower-cased code | fixed |
| 2026-12-23 | S90 slice 2 | tests | test-gap | Should fix | Row order, card text and plan filter untested | fixed |
| 2026-12-23 | S90 slice 2 | engineer | missing-state | Later | A deploy hides a failing job that never worked | fixed |
| 2026-12-23 | S90 slice 2 | wording | wording | Later | Card says “a background job” for several | fixed |
| 2026-12-23 | S90 slice 2 | tests | test-gap | Later | Keeping records never goes through forNeedsYou in a test | fixed |
| 2026-12-23 | S90 slice 2 | tests | test-gap | Later | Emergency administrator’s exception untested over HTTP | fixed |
| 2026-12-23 | S90 slice 2 | tests | demo-gap | Later | Demo test passes with an empty jobs list | fixed |
| 2026-12-23 | S87 slice 3 | engineer, tests | missing-state | Should fix | Someone whose removal is finished counts as a holder again until they are marked as left | fixed |
| 2026-12-23 | S87 slice 3 | wording | wording | Should fix | Line for several managers' records unclear, and wrong with three holders | fixed |
| 2026-12-23 | S87 slice 3 | wording, ux | wording | Later | Two open setups: only the newest named, as if it were the wrong one | fixed |
| 2026-12-23 | S87 slice 3 | ux | design-mismatch | Later | Not a mailbox is the main button on a held-by-2 row | fixed |
| 2026-12-23 | S87 slice 3 | tests | test-gap | Later | Two people to correct in the same place: order and setupId untested | fixed |
| 2026-12-23 | S87 slice 3 | wording | wording | Later | Card says "two people", badge and alert "2" or "2 or more" | fixed |
| 2026-12-23 | S87 slice 3 | architect | duplicated-rule | Later | Kind-to-columns mapping copied from mainKeySql | fixed |
| 2026-12-23 | S87 slice 3 | architect | scope-value | Later | counts.heldByTwo sent, read by no page | fixed |
| 2026-12-23 | S93 design | database, architect, wording | db-integrity | Should fix | EENVELOPE can’t tell a bad address from a server refusal | fixed |
| 2026-12-23 | S93 design | database, architect | db-integrity | Should fix | A passing check clears a refused message in the one job_runs row | fixed |
| 2026-12-23 | S93 design | ux, database, architect, wording | missing-state | Should fix | Telegram off now not drawn; group messages wait with advice that can’t work | fixed |
| 2026-12-23 | S93 design | ux | scope-value | Should fix | Waiting rows hide failures that can be retried | fixed |
| 2026-12-23 | S93 design | database, architect | db-integrity | Should fix | One alert’s copies not defined | fixed |
| 2026-12-23 | S93 design | database, ux | db-integrity | Should fix | Batched and bell alerts listed as reaching nobody | fixed |
| 2026-12-23 | S93 design | database, ux, wording, architect | missing-state | Should fix | Skip codes, email off and applicants not covered | fixed |
| 2026-12-23 | S93 design | database, architect | db-integrity | Should fix | Safety reminders’ retries show as Waiting | fixed |
| 2026-12-23 | S93 design | ux, wording | missing-state | Should fix | Stuck messages missing from the banner | fixed |
| 2026-12-23 | S93 design | ux, wording | missing-state | Should fix | Banner contradicts a turned-off account’s row | fixed |
| 2026-12-23 | S93 design | ux | missing-state | Should fix | Try again advises against the retry that clears Failing | fixed |
| 2026-12-23 | S93 design | accessibility | accessibility | Should fix | Focus lost after Try again | fixed |
| 2026-12-23 | S93 design | accessibility | accessibility | Should fix | Phone rows lose the Try again label | fixed |
| 2026-12-23 | S93 design | wording | missing-state | Should fix | Green while staff sign-in codes have no sender | fixed |
| 2026-12-23 | S93 design | architect | duplicated-rule | Should fix | Undelivered counted in two SQL copies | fixed |
| 2026-12-23 | S93 design | architect | privacy-scope | Should fix | Waiting counts and the morning plan not settled | fixed |
| 2026-12-23 | S93 design | wording | wording | Should fix | “Reached nobody” beside “No undelivered messages” | fixed |
| 2026-12-23 | S93 design | wording | wording | Should fix | Wrong advice for Gave up after 5 tries | fixed |
| 2026-12-23 | S93 design | wording | wording | Should fix | Try again’s toast still says it went | fixed |
| 2026-12-23 | S93 design | architect, database | missing-state | Should fix | Pass 2: staff codes with no sender never reach Needs you | fixed |
| 2026-12-23 | S93 design | ux, wording | missing-state | Should fix | Pass 2: Try again says other email would fail while only the staff sender is missing | fixed |
| 2026-12-23 | S93 design | wording | wording | Should fix | Pass 2: “Checked every 10 minutes” while checked hourly | fixed |
| 2026-12-23 | S93 design | architect | missing-state | Should fix | Pass 2: hourly check could turn the line Late after an accepted email | fixed |
| 2026-12-23 | S93 design | database | deploy-overlap | Later | New counts need new fields | fixed |
| 2026-12-23 | S93 design | accessibility | accessibility | Later | Dialog’s warning not in its description | fixed |
| 2026-12-23 | S93 design | accessibility | accessibility | Later | See these alerts: focus not stated | fixed |
| 2026-12-23 | S93 design | ux | scope-value | Later | Two Needs you rows for one cause | fixed |
| 2026-12-23 | S93 design | ux | scope-value | Later | Blue banner may never clear | fixed |
| 2026-12-23 | S93 design | architect | scope-value | Later | One slice holds two features | fixed |
| 2026-12-23 | S93 design | architect | scope-value | Later | Reached nobody as a banner only | left to the user |
| 2026-12-23 | S93 design | architect | missing-state | Later | Limits of repeated refused sign-ins not stated | fixed |
| 2026-12-22 | S89 design | architect, database | db-integrity | Should fix | Copy tables and rc_known keyed without the account: one number or mark can't exist in two accounts | fixed |
| 2026-12-22 | S89 design | database | deploy-overlap | Should fix | Main statements (emptyCopy, 30-day, savePerson, endMarks, counts) touch MC rows; deploy order misplaced | fixed |
| 2026-12-22 | S89 design | database, privacy, architect | db-integrity | Should fix | Remove waits a 15-min lease; one-person reads not locked against Remove | fixed |
| 2026-12-22 | S89 design | security | security-boundary | Should fix | Replace keeps old credentials until a pass | fixed |
| 2026-12-22 | S89 design | security | role-scope | Should fix | Emergency routes unnamed; main switch lets them turn checks on | fixed |
| 2026-12-22 | S89 design | privacy | privacy-scope | Should fix | Staging filter from env list, not the connection's own | fixed |
| 2026-12-22 | S89 design | database | db-integrity | Should fix | Domain and client-ID refusals not unique in the database | fixed |
| 2026-12-22 | S89 design | security | refusal-order | Should fix | Refusals before the code not stated | fixed |
| 2026-12-22 | S89 design | ux | design-mismatch | Should fix | Add, row menu, Replace placement and main settings unlike Google's | fixed |
| 2026-12-22 | S89 design | ux, wording, accessibility | missing-state | Should fix | Test dialog offers Turn on checks with checks on; failed test and landing not drawn | fixed |
| 2026-12-22 | S89 design | ux, wording | missing-state | Should fix | No key, empty, all connected, emergency view, All and paused tabs not drawn; Not checked as a tab | fixed |
| 2026-12-22 | S89 design | wording | wording | Should fix | Guide contradicts the built guide (who makes the app, role rights) | fixed |
| 2026-12-22 | S89 design | wording, ux | wording | Should fix | Refused and Ready states named several ways; no RC_TOKEN_401 words | fixed |
| 2026-12-22 | S89 design | wording, accessibility | wording | Should fix | Remove dialog on a Not tested connection lists a read; focus after Remove | fixed |
| 2026-12-22 | S89 design | wording, security | wording | Should fix | Refusal words missing; Setup design note; "Its own account" unchecked | fixed |
| 2026-12-22 | S89 design | accessibility | accessibility | Should fix | Read now's label lacks its visible text; no status after a read | fixed |
| 2026-12-22 | S89 design | privacy | privacy-scope | Should fix | The MC read covers carrier staff who never work with UGEM; not stated | fixed |
| 2026-12-22 | S89 design | architect | duplicated-rule | Should fix | rc_connections copies rc_settings' logic; reuse not stated | fixed |
| 2026-12-22 | S89 design | architect | scope-value | Should fix | Slice 1 a week; split 1a/1b/1c | fixed |
| 2026-12-22 | S89 design | privacy | db-integrity | Should fix | (pass 2) 30-day orphan clean-up would delete main-account rows and marks (connectionId NULL) | fixed |
| 2026-12-22 | S89 design | accessibility | accessibility | Should fix | (pass 2) Focus after Replace and test not written | fixed |
| 2026-12-22 | S89 design | wording | wording | Should fix | (pass 2) Refused MC says Checked by hand, main says no line; filter renamed "another company" | fixed |
| 2026-12-22 | S89 design | architect, database | deploy-overlap | Should fix | (pass 2) Main-statement list incomplete (guards, joins, unmark); no test enforcing it | fixed |
| 2026-12-22 | S89 design | architect | duplicated-rule | Should fix | (pass 2) Which MC owns a domain: no named shared query | fixed |
| 2026-12-22 | S89 design | architect | scope-value | Should fix | (pass 2) Slice 2 a week; split 2a/2b | fixed |
| 2026-12-22 | S89 design | database | db-integrity | Should fix | (pass 2) PG<15 fallback missing for rc_known; Render version unchecked | fixed |
| 2026-12-22 | S89 design | database | deploy-overlap | Should fix | (pass 2) Slice 2b migration and its down not described; rollback past 1a after 2b | fixed |
| 2026-12-22 | S89 design | ux | missing-state | Should fix | (pass 2) Sign-in refused at first test left as Not tested; Add enabled with no MC left; Read all now undefined | fixed |
| 2026-12-22 | S89 design | security | refusal-order | Should fix | (pass 2) Account-already-connected listed as a pre-save refusal though only a test can know it | fixed |
| 2026-12-22 | S91 design | privacy, wording | privacy-scope | Blocker | Turn on recording claimed callers hear an announcement without reading it; it could record without notice in all-party-consent states | fixed |
| 2026-12-22 | S91 design | wording | wording | Blocker | The Core line "Recorded by hand" read as "calls are recorded" | fixed |
| 2026-12-22 | S91 design | privacy | privacy-scope | Should fix | No Authorization line for the first RingCentral writes and the new reads | fixed |
| 2026-12-22 | S91 design | privacy, database | privacy-scope | Should fix | Recorded and SMS states were kept, but Kept, the migration and Keeping records didn't list them | fixed |
| 2026-12-22 | S91 design | privacy | privacy-scope | Should fix | The new reads weren't filtered to test users on staging | fixed |
| 2026-12-22 | S91 design | privacy | privacy-scope | Should fix | The Turn-on dialog claimed the SOP tells staff they are recorded (unconfirmed) | fixed |
| 2026-12-22 | S91 design | security | role-scope | Should fix | Routes unnamed; the emergency admin could turn changes on through the settings PATCH | fixed |
| 2026-12-22 | S91 design | security | security-boundary | Should fix | The switch wasn't tied to a passing test of the credential in use (no Super Admin check, no fingerprint) | fixed |
| 2026-12-22 | S91 design | security | security-boundary | Should fix | Staging could assign any number to any user on the real account | fixed |
| 2026-12-22 | S91 design | security, architect, database | scope-value | Should fix | MC change credential columns on rc_connections, a section 89 table that isn't built yet | fixed |
| 2026-12-22 | S91 design | architect, ux, wording | duplicated-rule | Should fix | NANP table and Number rules ordering in the web; type picked by IT; rule wording disagreed (moot: Number rules dropped by the user) | fixed |
| 2026-12-22 | S91 design | architect | duplicated-rule | Should fix | The SMS how-to fold-out duplicated IT guides | fixed |
| 2026-12-22 | S91 design | architect, database | duplicated-rule | Should fix | Turn off recording didn't set the ringCentralOff ticks that completing the step needs | fixed |
| 2026-12-22 | S91 design | architect | scope-value | Should fix | Slice 2 was about 4 days long; picker options source not stated | fixed |
| 2026-12-22 | S91 design | database | db-integrity | Should fix | Assign held a transaction across RingCentral calls; two presses at once; step 3 version vs number; lease cleared only on success | fixed |
| 2026-12-22 | S91 design | database | migration-rollback | Should fix | The rollback condition missed used-then-off changes and RC_ACTION entries | fixed |
| 2026-12-22 | S91 design | database | deploy-overlap | Should fix | Copy columns not in the migration; an older API's read would wipe them | fixed |
| 2026-12-22 | S91 design | accessibility | accessibility | Should fix | Focus lost after Assign, recording, "taken" and Clear the filters; count, loading and empty not announced | fixed |
| 2026-12-22 | S91 design | accessibility | accessibility | Should fix | Area code field used a numeric keypad but asked for commas; the DIFFERS SMS line told states apart by colour alone | fixed |
| 2026-12-22 | S91 design | ux, accessibility | design-mismatch | Should fix | RcActRecordedScreen reverted earlier steps; two filled buttons on one card | fixed |
| 2026-12-22 | S91 design | ux, wording | missing-state | Should fix | Not drawn: Lines (blank), removal after Turn off, changes off, no credential, turn-on, emergency admin, picker opening and toll-free, taken, Core, Needs you | fixed |
| 2026-12-22 | S91 design | ux | missing-state | Should fix | "Show any area code" on an empty list kept the other filters; a number pre-selected after taken | fixed |
| 2026-12-22 | S91 design | ux | scope-value | Should fix | Inbound/Outbound tick boxes contradicted the fixed rule | fixed |
| 2026-12-22 | S91 design | wording | wording | Should fix | Buttons didn't name RingCentral; one state with several names; "recorded" meant both kept here and calls recorded | fixed |
| 2026-12-22 | S91 design | wording | wording | Should fix | Test changes overclaimed; refusals without a next step; "inventory"; design notes on pages; no words for a refused change credential | fixed |
| 2026-12-23 | S89+91 merge | security | role-scope | Should fix | Emergency admin could GET an MC's numbers through the ringcentral/changes routes; the refusal pattern missed the numbers GET | fixed |
| 2026-12-23 | S89+91 merge | security | security-boundary | Should fix | No per-MC staging test numbers enforced (testNumbers column added) | fixed |
| 2026-12-23 | S89+91 merge | security | security-boundary | Should fix | Same app allowed in the read and change slots; read role with write rights only warned | fixed |
| 2026-12-23 | S89+91 merge | security | role-scope | Should fix | Change-credential remove, routes and events unspecified | fixed |
| 2026-12-23 | S89+91 merge | database | migration-rollback | Should fix | Slice 4 migration vs 1b order, and rollback rules conflicted | fixed |
| 2026-12-23 | S89+91 merge | database | db-integrity | Should fix | Older API's Remove leaves change ciphertexts; 30-day clean-up now nulls them | fixed |
| 2026-12-23 | S89+91 merge | database | stale-version | Should fix | Assign step 2 used the credential without reloading the connection row | fixed |
| 2026-12-23 | S89+91 merge | ux | design-mismatch | Should fix | Main settings drawn two ways; read-side "never changes RingCentral" said of both apps; emergency screen against the sheet | fixed |
| 2026-12-23 | S89+91 merge | ux | missing-state | Should fix | MC with no change credential, its add dialog and refusal not drawn; Needs you naming an MC not drawn | fixed |
| 2026-12-23 | S89+91 merge | ux | wording | Should fix | "Credentials" ambiguous; Needs you and refusals didn't name the account; main checks switch didn't say it turns changes off | fixed |
| 2026-12-23 | S89+91 merge | ux | accessibility | Should fix | MC picker button overflowed at 390px | fixed |
| 2026-12-23 | S89 new numbers | security | security-boundary | Should fix | Buy accepted any number id from the client; bind it to the sets the API offered | fixed |
| 2026-12-23 | S89 new numbers | security | limit-accounting | Should fix | 5-a-day count checked and raised in separate transactions; pending buy under the account lock | fixed |
| 2026-12-23 | S89 new numbers | security | limit-accounting | Should fix | After UNKNOWN a second buy was possible; Choose a number off until checked | fixed |
| 2026-12-23 | S89 new numbers | ux | missing-state | Should fix | Fresh set picked the first number for IT | fixed |
| 2026-12-23 | S89 new numbers | ux | missing-state | Should fix | No screen for RingCentral didn't answer a buy | fixed |
| 2026-12-23 | S89 new numbers | ux | design-mismatch | Should fix | Refusals screen kept a refusal the sheet removed | fixed |
| 2026-12-23 | S89 new numbers | wording | wording | Should fix | Count claimed 20 numbers for 312 when 15 were 708 | fixed |
| 2026-12-23 | S89 new numbers | wording | wording | Should fix | One action had three names (Assigned, Bought and assigned, New number bought) | fixed |
| 2026-12-23 | S89 new numbers | wording | wording | Should fix | Old Assign and "moving numbers" words left | fixed |
| 2026-12-23 | S89 new numbers | judge (security-3 fix) | security-boundary | Should fix | Checked in the Admin Portal press missing from the route list, allowlist and emergency refusals | fixed |
| 2026-12-23 | S89 new numbers | judge (security-4 fix) | missing-state | Should fix | MC staging testNumbers rule still refused every new number; limited to recording | fixed |
| 2026-12-23 | S89 new numbers | judge (security-2 fix) | db-integrity | Should fix | Pending buy had no table, migration, rollback or retention line | fixed |
| 2026-12-23 | S89 add users | security | role-scope | Blocker | Add/Remove Users also deletes users; sheet said the credential can't | fixed |
| 2026-12-23 | S89 add users | security | role-scope | Should fix | add-user and recording routes missing from routes, BFF and emergency refusals | fixed |
| 2026-12-23 | S89 add users | security | role-scope | Should fix | Add body undefined; email from the checklist at the account's domain | fixed |
| 2026-12-23 | S89 add users | security | refusal-order | Should fix | UNKNOWN add could create a second user | fixed |
| 2026-12-23 | S89 add users | security | limit-accounting | Should fix | No daily cap on adds | fixed |
| 2026-12-23 | S89 add users | ux | missing-state | Should fix | Recording button before a RingCentral user exists; no way back to the other direction | fixed |
| 2026-12-23 | S89 add users | ux | design-mismatch | Should fix | Setup switches without current state; removal button grey; old scope words | fixed |
| 2026-12-23 | S89 add users | ux | layout | Should fix | Alignment fix broke phone compare card header; tiles one per row | fixed |
| 2026-12-23 | S89 add users | wording | copy-consistency | Should fix | Old Admin Portal add advice, direction-less recording words, refusals missing from sheet | fixed |
| 2026-12-23 | S89 alignment | ux | layout | Should fix | Doubled dialog backdrop, misaligned side-by-side fields, Needs you rows, says-lines, phone padding (14 causes) | fixed |
| 2026-12-23 | S89 read only | ux | design-mismatch | Should fix | Credential fields out of line when refused; phone tile arrow over its label; compare counts and read times didn't add up | fixed |
| 2026-12-23 | S89 read only | ux | wording | Should fix | "Send a new code" under an authenticator code; a decided point still marked to confirm | fixed |
| 2026-12-23 | S89 read only | ux | missing-state | Should fix | Main company's settings not drawn under the phone list | fixed |
| 2026-12-23 | S89 slice 1a | tests | test-gap | Should fix | 4 account-limit tests passed without the limit (full read deletes, lookup by email, Check now early return, compare marks) | fixed |
| 2026-12-23 | S89 slice 1a | ux | missing-state | Should fix | Emergency administrator told only after saving that turning the checks off is one-way | fixed |
| 2026-12-23 | S89 slice 1a | engineer | db-integrity | Later | Two first marks at the same instant: 23505 on the constraint kept for an older API | fixed |
| 2026-12-23 | S89 slice 1a | architect | duplicated-rule | Later | readCoverage wrote the account limit by hand | fixed |
| 2026-12-23 | S89 slice 1a | tests | demo-gap | Later | Demo settings without canTurnOn | fixed |
| 2026-12-23 | S89 slice 1a | ux | wording | Later | Disabled switch didn't say who can turn the checks on | fixed |
| 2026-12-23 | S89 slice 1a | judge (ux-1 fix) | wording | Later | "turn them on again" could read as the marks | fixed |
| 2026-12-23 | S88 slice 2 | staging test | wording | Should fix | Undo leaving says nothing was removed under a line naming a closed account | fixed |
| 2026-12-23 | S33 company accounts | staging test | missing-state | Should fix | Open again refused for a previous owner names a tick that isn't there | fixed |
| 2026-12-23 | S88 slice 2 | staging test | design-mismatch | Should fix | On wide screens a recorded email's done line sits at the right, away from its text | fixed |
| 2026-12-23 | S92 slice 3 | engineer, ux, wording, privacy | missing-state | Should fix | Wrong-codes warning becomes "Nobody got in" when the code lock ends first | fixed |
| 2026-12-23 | S92 slice 3 | engineer | missing-state | Should fix | "Can sign in with Google" shown when Google sign-in is off or the email differs | fixed |
| 2026-12-23 | S92 slice 3 | accessibility | accessibility | Should fix | Focus lands on an empty box when a password lock ends in the card | fixed |
| 2026-12-23 | S92 slice 3 | ux | design-mismatch | Should fix | Unlock says the lock ends by itself above "nothing to unlock" | fixed |
| 2026-12-23 | S92 slice 3 | architect | missing-state | Should fix | Write my plan offered with only a password lock | fixed |
| 2026-12-23 | S92 slice 3 | all | several | Later | Eleven items, five fixed; the rest in docs/reviews/section-92-slice-3-see-the-locks.md | later |
| 2026-12-23 | S93 slice 1 | wording | wording | Should fix | EAUTH advice for a problem now also shows for old messages while Sending email says Working | fixed |
| 2026-12-23 | S93 slice 1 | engineer, database | deploy-overlap | Should fix | The hourly wait reads the shared row, so the old server's refused sign-in stops the new one's checks for 55 minutes | fixed |
| 2026-12-23 | S93 slice 1 | tests | test-gap | Should fix | The "never a code or the server's answer" test sends no code, reads no logs and matches 535 in timestamps | fixed |
| 2026-12-23 | S93 slice 1 | engineer | missing-state | Later | A temporary 4xx answer from the email server counts as a refusal | later |
| 2026-12-23 | S93 slice 1 | tests | test-gap | Later | No outbox test uses EMAIL_REFUSED | fixed (slice 3) |
| 2026-12-23 | S93 slice 1 | architect | duplicated-rule | Later | "Administrators can't use email codes" repeated in System health's SQL | fixed |
| 2026-12-23 | S93 slice 1 | ux | wording | Later | EMAIL_REFUSED advice points to Try again when no message may offer it (slice 3) | fixed (slice 3) |
| 2026-12-23 | S93 slice 1 | tests | test-gap | Later | The timer's checkAgain, and codes counting as a run, untested | later |
| 2026-12-23 | S93 slice 1 | tests | test-gap | Later | Nodemailer's code and command pairs written by hand | later |
| 2026-12-23 | S93 slice 1 | architect | scope-value | Later | NEVER_RETRY holds Telegram codes in the email module (slice 3) | fixed (slice 3) |
| 2026-12-23 | S87 leftovers | engineer, architect | duplicated-rule | Should fix | The removal checklist's RingCentral line still put a company line before the open removal | fixed |
| 2026-12-23 | S87 leftovers | tests, engineer | test-gap | Later | No compare test for a company line whose number is on an open removal | fixed |
| 2026-12-23 | S89 slice 1b | security, privacy, database, tests, architect, engineer | security-boundary | Should fix | Main account’s id unknown: an app in the main account passed as the MC’s own | fixed |
| 2026-12-23 | S89 slice 1b | ux, engineer, accessibility | missing-state | Should fix | Pasted credentials lost after Back with no Discard question | fixed |
| 2026-12-23 | S89 slice 1b | ux, wording | missing-state | Should fix | A failed test that isn’t a refusal left no trace on the MC’s page | fixed |
| 2026-12-23 | S89 slice 1b | wording | wording | Should fix | Another account didn’t say to remove and add again | fixed |
| 2026-12-23 | S89 slice 1b | accessibility, ux | accessibility | Should fix | Focus lost after Test, Cancel from a row’s menu and a second removal | fixed |
| 2026-12-23 | S89 slice 1b | accessibility | accessibility | Should fix | Duplicate id main: Settings below went to the top | fixed |
| 2026-12-23 | S89 slice 1b | accessibility | accessibility | Should fix | Remove dialog opened past what it deletes (no focusTitle) | fixed |
| 2026-12-23 | S89 slice 1b | wording | wording | Should fix | Guide step contradicted the words for RC_401 and RC_403 | fixed |
| 2026-12-23 | S89 slice 1b | tests | test-gap | Should fix | Same-account race, Add DTO refusals and emergency paths untested | fixed |
| 2026-12-23 | S89 slice 1b | ux, engineer, accessibility | missing-state | Later | Saved but the test couldn’t run: nothing said so | fixed |
| 2026-12-23 | S89 slice 1b | security, privacy, database | security-boundary | Later | The main test didn’t notice an MC already on its account | fixed |
| 2026-12-23 | S89 slice 1b | security, database | security-boundary | Later | Stored main account id is stale if the server’s credentials move to another account | later |
| 2026-12-23 | S89 slice 1b | ux, wording | wording | Later | “JWT expires” after the date had passed | fixed |
| 2026-12-23 | S89 slice 1b | engineer, wording | stale-version | Later | Test or Remove on a removed connection said Not Found | fixed |
| 2026-12-23 | S89 slice 1b | wording | wording | Later | Test result, guide and Remove wordings | fixed |
| 2026-12-23 | S89 slice 1b | privacy, wording | privacy-scope | Later | Remove kept fields its dialog didn’t name | fixed |
| 2026-12-23 | S89 slice 1b | wording | db-integrity | Later | Two adds at once didn’t name the field | fixed |
| 2026-12-23 | S89 slice 1b | accessibility | accessibility | Later | Row buttons small on phones; no Testing… from a row’s menu | fixed |
| 2026-12-23 | S89 slice 1b | tests | test-gap | Later | Removed event, refused removals and log leak check | fixed |
| 2026-12-23 | S89 slice 1b | architect, wording | duplicated-rule | Later | State and refusal rules, checkCode, credential patterns, possessive() | later |
| 2026-12-23 | S89 slice 1b (fixes) | judge | db-integrity | Later | releaseMain turns an MC’s checks off without emptying its copy and marks; needed from slice 2a | later |
| 2026-12-23 | S89 slice 1b (fixes) | judge | accessibility | Later | Focus after a test that couldn’t run on the MC’s page | fixed |
| 2026-12-23 | S89 slice 1b | accessibility | accessibility | Later | Google’s settings page has the same duplicate id main | later |
| 2026-12-23 | S89 slice 1c | accessibility | accessibility | Should fix | A refusal with no field could be off screen on a phone, with focus lost (Add too) | fixed |
| 2026-12-23 | S89 slice 1c | wording | wording | Should fix | Secret hint and advice wrong for a refused client ID or secret and for a new app; new JWT not mentioned | fixed |
| 2026-12-23 | S89 slice 1c | ux, wording | missing-state | Should fix | Expiring JWT and wrong-account alerts said to replace the credentials, with no button | fixed |
| 2026-12-23 | S89 slice 1c | wording | wording | Should fix | "Not replaced" shown when the answer was lost and it may have saved | fixed |
| 2026-12-23 | S89 slice 1c | ux | design-mismatch | Should fix | Overview’s refused client ID or secret row used the JWT’s text | fixed |
| 2026-12-23 | S89 slice 1c | tests | test-gap | Should fix | No test that the new secret and JWT are the ones stored and sent; new secret not leak-checked | fixed |
| 2026-12-23 | S89 slice 1c | architect, security, privacy, engineer | privacy-scope | Later | Replace leaves the stored copy and last-read fields; in the sheet’s slice 2a, comment corrected | later |
| 2026-12-23 | S89 slice 1c | engineer | stale-version | Later | Client ID field keeps the old app after a stale-version refusal | fixed |
| 2026-12-23 | S89 slice 1c | ux | missing-state | Later | Replace isn’t disabled without the encryption key | later |
| 2026-12-23 | S89 slice 1c | accessibility | accessibility | Later | Cancel from the alert’s button moves focus to the title’s button | fixed |
| 2026-12-23 | S89 slice 1c | wording | wording | Later | Main company’s checks badge reads as covering MCs | fixed |
| 2026-12-23 | S89 slice 1c | architect | duplicated-rule | Later | Main account’s 14-day JWT rule not using jwtEnding | fixed |
| 2026-12-23 | S89 slice 1c | accessibility | accessibility | Later | Needs you buttons 32px high on phones | fixed |
| 2026-12-23 | S89 slice 1c | tests | test-gap | Later | No test that Replace on staging keeps the test users | fixed |
| 2026-12-23 | S89 slice 1c (fixes) | wording, ux | wording | Should fix | The lost-answer message pointed to a date with no time, which can’t settle it on the same day | fixed |
| 2026-12-23 | S89 slice 1c (fixes) | wording | wording | Later | Add said "Not saved" after a lost answer too | fixed |
| 2026-12-23 | S89 slice 1c (fixes) | wording | wording | Later | "The new app’s secret" when only a mistyped Client ID was corrected | fixed |
| 2026-12-23 | S89 slice 1c (fixes) | tests | test-gap | Later | No web test that a 503 keeps its reason | fixed |
| 2026-12-23 | S89 slice 1c (fixes) | wording | wording | Later | Overview’s row for a refused client ID or secret doesn’t mention the new JWT (approved line; the dialog says it) | not a problem |
| 2026-12-23 | S93 slice 2 | engineer | missing-state | Should fix | "Account turned off" decided from the old failure code, not the account now: amber with nothing to do, or green over a message that can be sent | fixed |
| 2026-12-23 | S93 slice 2 | architect, ux, accessibility, wording | design-mismatch | Should fix | Phone list lost the "Try again" label, leaving a bare "Not offered" | fixed |
| 2026-12-23 | S93 slice 2 | tests | test-gap | Should fix | Banner not tested with Telegram missing and messages waiting, or a late job and turned-off accounts | fixed |
| 2026-12-23 | S93 slice 2 | tests | test-gap | Later | Home's message numbers and the tile's sum untested | fixed |
| 2026-12-23 | S93 slice 2 | wording | wording | Later | "Last 7 days, 8 waiting" can read as 8 more | fixed |
| 2026-12-23 | S93 slice 2 | architect, ux | scope-value | Later | Home counts the outboxes twice; waiting left out silently if its read fails | later |
| 2026-12-23 | S93 slice 2 | engineer, privacy, architect, database | wording | Later | A Safety batch refused for a changed role says "Account turned off" (slice 3) | fixed (slice 3) |
| 2026-12-23 | S93 slice 2 | wording | wording | Later | "Set up the bot again" doesn't say where (slice 3) | fixed (slice 3) |
| 2026-12-23 | S93 slice 2 | accessibility | accessibility | Later | Try again buttons don't name their message (slice 3) | fixed (slice 3) |
| 2026-12-23 | S93 slice 2 | tests | demo-gap | Later | A wrong demo value for waiting or recent is dropped silently | fixed |
| 2026-12-23 | S93 slice 2 | engineer | wording | Later | Pass 2: a message refused while its account was off, on again now, still says "Account turned off" (slice 3) | fixed (slice 3) |
| 2026-12-23 | S92 slice 4 | engineer, architect, database, tests | deploy-overlap | Should fix | Security fails on production's older API; Unlock's raw refusal; sheet says any order | fixed |
| 2026-12-23 | S92 slice 4 | ux, wording, accessibility, engineer | missing-state | Should fix | Reset password: lost answer and CODE_NEEDED have no way out | fixed |
| 2026-12-23 | S92 slice 4 | ux, accessibility | missing-state | Should fix | Account security link stopped by the editor behind the dialog | fixed |
| 2026-12-23 | S92 slice 4 | privacy, engineer, wording, ux | wording | Should fix | Telegram message promised when nobody gets it; wrong advice to the emergency account | fixed |
| 2026-12-23 | S92 slice 4 | wording, engineer | wording | Should fix | Unlink Google answers "Not Found" after a lost answer | fixed |
| 2026-12-23 | S92 slice 4 | wording | wording | Should fix | "What changes" leaves out name, view access and dispatcher record | fixed |
| 2026-12-23 | S92 slice 4 | accessibility | accessibility | Should fix | Code dialogs open past their warnings | fixed |
| 2026-12-23 | S92 slice 4 | ux, accessibility | accessibility | Should fix | Enter does nothing in five code dialogs | fixed |
| 2026-12-23 | S92 slice 4 | accessibility | accessibility | Should fix | Wrong code only selects the field, may not focus it | fixed |
| 2026-12-23 | S92 slice 4 | ux | design-mismatch | Should fix | Code box unlike the approved one | fixed |
| 2026-12-23 | S92 slice 4 | tests, architect | several | Later | Hook decisions untested; administratorsTold optional until slice 4 is on main (with the being-updated line, readOnly and two .catch fallbacks); Enter without Reset two-step's tick says nothing; NotificationsService through ModuleRef twice | later |
| 2026-12-23 | S89 slice 2a | engineer, privacy, database, security | privacy-scope | Should fix | One-person read doesn’t record whose account it is of, so another account’s rows survive Replace | fixed |
| 2026-12-23 | S89 slice 2a | wording | wording | Should fix | By-hand reasons unclear, or untrue after a failed test | fixed |
| 2026-12-23 | S89 slice 2a | wording | wording | Should fix | Compared with RingCentral says nothing is connected while MCs are read | fixed |
| 2026-12-23 | S89 slice 2a | ux | design-mismatch | Should fix | Failing MC keeps a green Connected badge and sorts last; not in the demo | fixed |
| 2026-12-23 | S89 slice 2a | ux | missing-state | Should fix | Unreadable credentials say Replace, not check the server’s key | fixed |
| 2026-12-23 | S89 slice 2a | accessibility, ux | accessibility | Should fix | Focus lost when Read now disappears or the paused switch disables itself | fixed |
| 2026-12-23 | S89 slice 2a | wording | stale-version | Should fix | Read now’s refusal points to a page that didn’t reload | fixed |
| 2026-12-23 | S89 slice 2a | ux, accessibility | design-mismatch | Should fix | Read now wraps under the text at 1366 and is 32px at 390 | fixed |
| 2026-12-23 | S89 slice 2a | tests | test-gap | Should fix | Version guard, main account’s test during a read and one-person reads untested | fixed |
| 2026-12-23 | S89 slice 2a | tests | test-gap | Should fix | Whose-account order and the stored refusal code untested | fixed |
| 2026-12-23 | S89 slice 2a (pass 2) | engineer, ux, accessibility, tests | late-response | Should fix | Read now’s line outlives a later save or new credentials | fixed |
| 2026-12-23 | S89 slice 2a (pass 2) | wording | wording | Should fix | Overview says checks that are off come on by themselves after a test | fixed |
| 2026-12-23 | S89 slice 2a (CI) | tests | test-gap | Should fix | Google suites count today by UTC and fail after 7 PM Eastern | fixed |
| 2026-12-23 | Security findings 8 and 14 | review-wording | wording | Should fix | The main company’s Google and RingCentral settings said “Whole workspace”, as if every MC’s changed | fixed (Main company) |
| 2026-12-23 | Security findings 8 and 14 | review-wording | wording | Should fix | “No account here” was a second name for “Nobody here” | fixed |
| 2026-12-23 | Security findings 8 and 14 | review-wording | wording | Later | Compared with Google said “In your own security history” for a row that no longer names you as its account | fixed |
| 2026-12-23 | Security findings 8 and 14 | review-engineer | missing-state | Later | Closing Secure account, Sign out, Reset or Unlink after a refusal that offers Reload left the old page up | fixed, as in Unlock |
| 2026-12-23 | S89 slice 2b | security, architect, engineer, ux | role-scope | Should fix | Emergency administrator got an MC’s user through an In two accounts row | fixed |
| 2026-12-23 | S89 slice 2b | wording, architect | wording | Should fix | An MC’s failed read gave the main company’s advice | fixed |
| 2026-12-23 | S89 slice 2b | engineer, ux, accessibility | late-response | Should fix | A read’s result showed under another account chosen meanwhile | fixed |
| 2026-12-23 | S89 slice 2b | engineer | missing-state | Should fix | Number at a typed company called missing from the person’s own MC | fixed |
| 2026-12-23 | S89 slice 2b | ux | missing-state | Should fix | Checklist alert still hid the compare link for MCs | fixed |
| 2026-12-23 | S89 slice 2b | wording | wording | Should fix | “Connected, with its checks off” said of untested or refused MCs | fixed |
| 2026-12-23 | S89 slice 2b | wording | wording | Should fix | Matching rules unclear, and untrue for a leaver in two accounts | fixed |
| 2026-12-23 | S89 slice 2b | wording | wording | Should fix | Read now for the main company gave no counts and no name | fixed |
| 2026-12-23 | S89 slice 2b | tests | test-gap | Should fix | Same number marked in two accounts, leaver enabled in one, Needs you’s sum and the company line rule untested | fixed |
| 2026-12-23 | S89 slice 2b | architect, engineer | duplicated-rule | Later | Compare matched an open account by number only, the checklist by email too | fixed |
| 2026-12-23 | S89 slice 2b | tests | test-gap | Later | The account input and the all-checks-off refusal untested | fixed |
| 2026-12-23 | S89 slice 2b | database | deploy-overlap | Later | Sheet didn’t say 1a to 2b go to production together only with main’s checks off | fixed |
| 2026-12-23 | S89 slice 2b | database | db-integrity | Later | Coverage counted numbers before the first full read | fixed |
| 2026-12-23 | S89 slice 2b | tests | wording | Later | Docs said “nobody holds” for a company line whose holders left | fixed |
| 2026-12-23 | S89 slice 2b | architect, wording | duplicated-rule | Later | Second set of paused words; the alert title names no account | open |
| 2026-12-23 | S89 slice 2b | ux | missing-state | Later | Chosen account not in the URL (Google’s compare too) | open |
| 2026-12-23 | S89 slice 2b | accessibility | accessibility | Later | Focus lost when a refused read removes the Read button | open |
| 2026-12-23 | S89 slice 2b (pass 2) | wording | missing-state | Later | A refused Read now said the list shows the latest without reloading it | fixed |
| 2026-12-23 | S89 slice 2b (pass 2) | tests | test-gap | Later | A finished read’s counts, and coverage before the main company’s first read, untested | fixed |
| 2026-12-23 | S89 email match | engineer | wording | Later | Sheet’s sentence on the main account’s read having the email too was inexact | fixed |
| 2026-12-23 | S89 email match | architect | missing-state | Later | A user just made in the MC is found only after its next read; a deleted one goes back to by hand | open (in the area doc) |
| 2026-12-23 | S89 email match | architect | duplicated-rule | Later | Order of the account rule written in both the checklist and the compare | open |
| 2026-12-23 | dev CI #625 | CI | flaky-test | Later | Dispatch team-name backfill test: two spellings tie in 1792820000000’s DISTINCT ON, so either may win | open |
| 2026-12-24 | RingCentral without a main account | tests | test-gap | Should fix | Fixture’s MC had Google at the main domain, a refused state; hid that a main-domain person’s number on another user showed Matching | fixed |
| 2026-12-24 | RingCentral without a main account | wording, accessibility | wording | Should fix | System health’s RC_REFUSED advice began with the removed main account’s steps | fixed |
| 2026-12-24 | RingCentral without a main account | database, engineer | deploy-overlap | Later | Older web’s Settings › RingCentral is a 404 until the new web is live; the sheet said otherwise | fixed |
| 2026-12-24 | RingCentral without a main account | wording, engineer | missing-state | Later | Emergency administrator told no RingCentral account is read | fixed |
| 2026-12-24 | RingCentral without a main account | architect | scope-value | Later | Area doc described removed parts as current | fixed |
| 2026-12-24 | RingCentral without a main account | database, architect | scope-value | Later | rc_settings and the nullable connectionId: drop them once this is on main and no older API can run | open |
| 2026-12-24 | RingCentral without a main account | architect | scope-value | Later | Compare’s old single-account fields still required by the web; the API drops them in the same later release | fixed (web) |
| 2026-12-24 | RingCentral without a main account | tests | test-gap | Later | Old-settings and account-refusal tests claimed more than they checked | fixed |
| 2026-12-24 | RingCentral without a main account | ux | design-mismatch | Later | pages100.cjs still draws the main company | fixed (note) |
| 2026-12-24 | S95 design | architect | duplicated-rule | Should fix | Handing over any number excuses the main one | fixed |
| 2026-12-24 | S95 design | database, architect, ux | deploy-overlap | Should fix | Steps completed before slice 2 leave their numbers Active | fixed |
| 2026-12-24 | S95 design | database, architect | missing-state | Should fix | Undo, Rehire and Cancel notice ignore number records | fixed |
| 2026-12-24 | S95 design | database, architect | db-integrity | Should fix | A record survives a corrected number | fixed |
| 2026-12-24 | S95 design | database, architect | db-integrity | Should fix | Another company’s number wipes the main ticks | fixed |
| 2026-12-24 | S95 design | database, wording | db-integrity | Should fix | What one history entry holds isn’t stated | fixed |
| 2026-12-24 | S95 design | database | deploy-overlap | Should fix | Notes on a Completed step refused | fixed |
| 2026-12-24 | S95 design | wording | role-scope | Should fix | Emergency administrator said to tick and complete | fixed |
| 2026-12-24 | S95 design | wording | wording | Should fix | Step says to disable a kept number | fixed |
| 2026-12-24 | S95 design | ux, wording | missing-state | Should fix | Update doesn’t name the person or main number | fixed |
| 2026-12-24 | S95 design | ux, wording | missing-state | Should fix | No words once every number is recorded | fixed |
| 2026-12-24 | S95 design | ux, wording | design-mismatch | Should fix | Other companies card missing; says remove the user | fixed |
| 2026-12-24 | S95 design | wording | wording | Should fix | Older-page refusal misleads on a removal | fixed |
| 2026-12-24 | S95 design | architect, ux, accessibility | scope-value | Should fix | A native modal makes Co-driver, messages and menus inert | fixed |
| 2026-12-24 | S95 design | architect | missing-state | Should fix | Links on a task’s full page open the window | fixed |
| 2026-12-24 | S95 design | ux, accessibility, architect, wording | missing-state | Should fix | Typed text lost by other ways out | fixed |
| 2026-12-24 | S95 design | accessibility, ux | accessibility | Should fix | Focus after dialogs and content changes unstated | fixed |
| 2026-12-24 | S95 design | accessibility, ux | accessibility | Should fix | Co-driver open over the window: Esc, focus, not drawn | fixed |
| 2026-12-24 | S95 design | architect, database, wording, ux | scope-value | Later | X same as Back, column definition, clearer words, no Open as a page on phones, the visual check opens the window | fixed |
| 2026-12-24 | S95 design | accessibility | accessibility | Later | Heading levels in the window; whether 44px covers content shared with the full page | open |
| 2026-12-24 | S95 design (pass 2) | database | db-integrity | Should fix | A handed-over number would count as off once its step is Completed | fixed |
| 2026-12-24 | S95 design (pass 2) | architect | missing-state | Should fix | Between slices 1 and 2 the step names a handed-over number to disable | fixed |
| 2026-12-24 | S95 design (pass 2) | architect | missing-state | Should fix | A second Esc can’t be stopped by the Back guard | fixed |
| 2026-12-24 | S95 design (pass 2) | accessibility | accessibility | Should fix | aria-modal hides Co-driver and messages from screen readers | fixed |
| 2026-12-24 | S95 slice 1 | wording, engineer | wording | Should fix | The RingCentral step says "do the same" after a number to keep, and Disable before Keep | fixed |
| 2026-12-24 | S95 slice 1 | tests | test-gap | Should fix | The RingCentral hand-over fixture has no number, so its test should fail | fixed |
| 2026-12-24 | S95 slice 1 | engineer | missing-state | Should fix | Correcting a leaver's number cancels its hand-over | fixed |
| 2026-12-24 | S95 slice 1 | ux, tests | missing-state | Should fix | Some ticks accepted on a step completed before they were asked for | fixed |
| 2026-12-24 | S95 slice 1 | ux, accessibility | accessibility | Should fix | The four ticks are too close together on phones | fixed |
| 2026-12-24 | S95 slice 1 | accessibility | design-mismatch | Should fix | On phones Update sits beside the parts box, not under it | fixed |
| 2026-12-24 | S95 slice 1 | ux | design-mismatch | Should fix | Numbers shown as typed, not formatted | fixed |
| 2026-12-24 | S95 slice 1 | accessibility | accessibility | Should fix | Reload loses the focus, and says nothing on the request page | fixed |
| 2026-12-24 | S95 slice 1 | ux | stale-version | Should fix | Reload drops typed notes and ticks without saying so | fixed |
| 2026-12-24 | S95 slice 1 | wording | wording | Should fix | An email at another company called "company email" | fixed |
| 2026-12-24 | S95 slice 1 | architect, engineer | duplicated-rule | Should fix | Handed-over numbers matched by company name, wrong when a company repeats | fixed |
| 2026-12-24 | S95 slice 1 | tests | test-gap | Should fix | Bring back and the group message untested for the number rule | fixed |
| 2026-12-24 | S95 slice 1 | database | missing-state | Later | A number corrected while its Close request is open | fixed in slice 2 |
| 2026-12-24 | S95 slice 1 | tests | test-gap | Later | RELOAD on a finished or cancelled request, dropHandOver's number flag, a refused untick | open |
| 2026-12-24 | S95 slice 1 | architect | test-gap | Later | The web's four parts and sentence not compared with the API's | open |
| 2026-12-24 | S95 slice 1 | architect | duplicated-rule | Later | handedOver by kind still exported; reload() written twice | open |
| 2026-12-24 | S95 slice 1 | accessibility | accessibility | Later | The ticks' hint isn't tied to their group | fixed in slice 2 |
| 2026-12-24 | S95 slice 1 | wording, ux | wording | Later | "RingCentral afterwards", "keep using", the side card's "Remove each" | open |
| 2026-12-24 | S95 slice 1 (pass 2) | ux, accessibility | missing-state | Should fix | On phones a dialog’s refusal opens under its buttons | fixed |
| 2026-12-24 | S95 slice 1 (pass 2) | tests | test-gap | Should fix | followNumber untested with an IT setup and after the last day | fixed |
| 2026-12-24 | S95 slice 1 (pass 2) | ux | missing-state | Later | Ticks dropped when the status goes back to Completed | fixed |
| 2026-12-24 | S95 slice 1 (pass 2) | engineer | db-integrity | Later | Correcting a number beside ending its sharing can deadlock | open |
| 2026-12-24 | S95 slice 1 (pass 2) | engineer | db-integrity | Later | A left person’s finished removal: the setup’s number isn’t counted as still theirs | open |
| 2026-12-24 | S95 slice 2 | security, tests | role-scope | Should fix | New numbers route missing from route-roles.json | fixed |
| 2026-12-24 | S95 slice 2 | engineer, tests | db-integrity | Should fix | Reformatting the same number loses its record | fixed |
| 2026-12-24 | S95 slice 2 | database, architect, ux | deploy-overlap | Should fix | With an older API the step doesn’t mention other numbers | fixed |
| 2026-12-24 | S95 slice 2 | ux, wording | missing-state | Should fix | Undo leaving says IT turns parts on again, but nobody asks IT | fixed |
| 2026-12-24 | S95 slice 2 | engineer | refusal-order | Should fix | A number gone from the removal answers 404 before the version check | fixed |
| 2026-12-24 | S95 slice 2 | ux | missing-state | Should fix | “Everything is recorded” before the last day or the hand-over | fixed |
| 2026-12-24 | S95 slice 2 | ux | design-mismatch | Should fix | Who recorded a number missing from Activity and part-saved rows | fixed |
| 2026-12-24 | S95 slice 2 | ux | design-mismatch | Should fix | Status field in Update narrower than approved | fixed |
| 2026-12-24 | S95 slice 2 | tests | test-gap | Should fix | Completed refusal untested with no main number or one handed over | fixed |
| 2026-12-24 | S95 slice 2 | ux | wording | Later | A cleared record gives no reason when sharing ends | fixed |
| 2026-12-24 | S95 slice 2 | database, engineer | db-integrity | Later | forgetNumbers: old record back after Undo; clears by digits, not account | fixed |
| 2026-12-24 | S95 slice 2 | architect, tests, judge | missing-state | Later | Number cleared or added while a Close request is open | open |
| 2026-12-24 | S95 slice 2 | privacy | privacy-masking | Later | Extensions at other companies not in ownValues (older code) | fixed |
| 2026-12-24 | S95 slice 2 | wording | wording | Later | Rehire’s card says Closed over a part-off number | fixed |
| 2026-12-24 | S95 slice 2 | wording | wording | Later | NUMBER_CORRECTED doesn’t say the ticks were cleared | fixed |
| 2026-12-24 | S95 slice 2 | architect | scope-value | Later | handedOver.elsewhere kept only for an older API; import cycle other-numbers and shared-accounts | open |
| 2026-12-24 | S95 slice 2 | database | db-integrity | Later | No index on dispatch_events memberId | open |
| 2026-12-24 | S95 slice 2 | tests | test-gap | Later | Blocked step keeping its reason untested | fixed |
| 2026-12-24 | S95 slice 2 (pass 2) | wording | wording | Should fix | A cleared record reads as the phone number turned on again | fixed |
| 2026-12-24 | S95 slice 2 (pass 2) | wording | wording | Should fix | “move the number to keep to” is hard to read | fixed |
| 2026-12-25 | Full review fixes 1–3 | security, privacy | privacy-masking | Should fix | Legal names of hand-added people, corrected details and driver applications aren’t in the known-names list | fixed |
| 2026-12-25 | Full review fixes 1–3 | wording, privacy | wording | Should fix | Co-driver, staff Co-driver, note drafts and Settings still promise no names, or nothing about a person | fixed |
| 2026-12-25 | Full review fixes 1–3 | tests | test-gap | Should fix | The sweeper’s more-without-than-with rule is untested when some files have records | fixed |
| 2026-12-25 | Full review fixes 1–3 | architect, engineer, database, privacy | missing-state | Later | More than 20 real leftovers stop the sweep for good (folder counts and the operator’s steps added; retention noticing failed removals is open) | open |
| 2026-12-25 | Full review fixes 1–3 | architect | wording | Later | claims.md says an abandoned video goes after a day; now two weeks | fixed |
| 2026-12-25 | Full review fixes 1–3 | wording | wording | Later | IT help rows don’t say names in a message stay | fixed |
| 2026-12-25 | Full review fixes 1–3 | privacy | privacy-masking | Later | Bare Telegram usernames from records and applications aren’t masked | fixed |
| 2026-12-25 | Full review fixes 1–3 | database | missing-state | Later | Files waiting two weeks without a record aren’t logged | fixed |
| 2026-12-25 | Full review fixes 1–3 | tests | test-gap | Later | A missing (not replaced) MFA key is untested | open |
| 2026-12-25 | Full review fixes 1–3 | tests | test-gap | Later | Claims Co-driver untested with a driver only in Safety’s table | open |
| 2026-12-25 | Full review fixes 1–3 | wording | wording | Later | “Many stored files” is untrue for a few files | fixed |
| 2026-12-25 | Full review fixes 1–3, pass 2 | privacy | privacy-masking | Should fix | Free-text middle and other names hid ordinary words everywhere (No middle name, I HAVE NO OTHER NAMES) | fixed |
| 2026-12-25 | Full review fixes 1–3, pass 2 | privacy | privacy-masking | Should fix | A username given as a t.me link stayed readable; one ending in a code (aizada_t9) was half hidden (found by the new test) | fixed |
| 2026-12-25 | Full review fixes 1–3, pass 2 | privacy | privacy-masking | Should fix | Pages promised extensions are hidden, but plain questions and tickets kept ext 204 | fixed |
| 2026-12-25 | Full review fixes 1–3, pass 2 | wording | wording | Should fix | Checklist-step note still said the person is never named | fixed |
| 2026-12-25 | Full review fixes 1–3, pass 2 | tests | wording | Should fix | Operator steps pointed to the day of the run: files keep their upload date | fixed |
| 2026-12-25 | Full review fixes 1–3, pass 2 | tests | test-gap | Later | Folder counts not asserted; two username sources without a fixture | fixed |
| 2026-12-25 | Full review fixes 1–3, pass 2 | wording | wording | Later | Staff Co-driver’s list had no line on names; “first” before what; questions not named | fixed |
| 2026-12-25 | S96 design | security, privacy, ux, architect, wording | security-boundary | Should fix | Continue it turned a waiting group on from the row, with no warning, under the earlier group’s confirmer | fixed |
| 2026-12-25 | S96 design | security, privacy, wording, accessibility | security-boundary | Should fix | "Driver found in Safety" vouched for a stranger; the warning showed only with a hint | fixed |
| 2026-12-25 | S96 design | security, privacy | security-boundary | Should fix | A group on but never checked came back on when the bot was added back | fixed |
| 2026-12-25 | S96 design | architect, security, database | missing-state | Should fix | The waiting mark had no rule for upgrade, separate, leave off or an older API | fixed |
| 2026-12-25 | S96 design | security, ux | missing-state | Should fix | Renames and pattern changes had no rule | fixed |
| 2026-12-25 | S96 design | privacy | privacy-scope | Should fix | Names from a waiting group were saved, linked to Safety and used to hide words from Claude | fixed |
| 2026-12-25 | S96 design | database, architect, security, ux | limit-accounting | Should fix | A group arriving inside the hour was never told about | fixed |
| 2026-12-25 | S96 design | database | migration-rollback | Should fix | Rollback forgot which groups wait, and who left a group off | fixed |
| 2026-12-25 | S96 design | database, architect, security | design-mismatch | Should fix | 409 "bot isn’t in this group" conflicted with Edit on left groups | fixed |
| 2026-12-25 | S96 design | architect, wording, ux | scope-value | Should fix | The switch had lost its reason and would hide new groups after release | fixed |
| 2026-12-25 | S96 design | architect | scope-value | Should fix | The security fix waited for the alert slice | fixed |
| 2026-12-25 | S96 design | ux, architect | design-mismatch | Should fix | The menu count made the GM’s "Reports from Telegram waiting" wrong | fixed |
| 2026-12-25 | S96 design | ux, wording, architect | design-mismatch | Should fix | Two windows for one decision; rejecting meant pressing Confirm | fixed |
| 2026-12-25 | S96 design | ux | missing-state | Should fix | Leave off could be refused for a missing driver; the matching-driver window wasn’t drawn | fixed |
| 2026-12-25 | S96 design | ux, wording | missing-state | Should fix | The pinned message was promised even when pinning is off | fixed |
| 2026-12-25 | S96 design | wording | wording | Should fix | Bot’s answer, Leave off, singular alert, two names for one card | fixed |
| 2026-12-25 | S96 design | accessibility | accessibility | Should fix | Focus on opening and after a decision; where refusals show | fixed |
| 2026-12-25 | S96 design | security | security-boundary | Later | Many groups at once bury the real ones; no bulk Leave off | not included, says the sheet |
| 2026-12-25 | S96 design | security | limit-accounting | Later | The bot’s /claim answer in groups that are off has no limit (as today) | open |
| 2026-12-25 | S96 design | security | security-boundary | Later | Show whether a known person added the bot | for the user |
| 2026-12-25 | S96 design | ux | scope-value | Later | Mark that someone tried /claim in a waiting group | not included, says the sheet |
| 2026-12-25 | S96 design | privacy | privacy-scope | Later | Names of never-used groups kept with no end | open (Keeping records) |
| 2026-12-25 | S96 design | privacy, database, accessibility, ux | wording | Later | "Nothing goes to Claude" too broad; alert kind and older API; 44px buttons; tabs not drawn; /claim words in off groups | fixed |
| 2026-12-25 | S96 design, pass 2 | judge | security-boundary | Should fix | Not the same group? could turn the earlier group on though it was off | fixed |
| 2026-12-25 | S96 design, pass 2 | judge | deploy-overlap | Should fix | The older web opens a waiting group with its box ticked | fixed |
| 2026-12-25 | S96 design, pass 2 | judge | missing-state | Should fix | Groups outside the card couldn’t be continued; "Yes" left the fields unclear | fixed |

### Section 97 design, backups and a practised restore (Dec 28)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-28 | S97 design | security, ux, privacy, database, wording | security-boundary | Blocker | Ended or stolen access works again when the API starts after a restore | fixed |
| 2026-12-28 | S97 design | privacy, database | privacy-scope | Blocker | Keeping records comes back on, without the holds made since the copy | fixed |
| 2026-12-28 | S97 design | ux, wording, security | security-boundary | Blocker | The render.yaml step starts an API before the database is prepared | fixed |
| 2026-12-28 | S97 design | ux, database, architect | missing-state | Should fix | The nightly job reads Working after a restore | fixed |
| 2026-12-28 | S97 design | ux, security | security-boundary | Should fix | The prepare command can run on the old database | fixed |
| 2026-12-28 | S97 design | ux, wording, architect, database, privacy | missing-state | Should fix | The steps name no place or tools, and leave an unlocked copy on disk | fixed |
| 2026-12-28 | S97 design | architect, database | migration-rollback | Should fix | Prepare runs before the migrations an older copy needs | fixed |
| 2026-12-28 | S97 design | architect, database, ux, wording | missing-state | Should fix | What happens to waiting messages wasn’t defined | fixed |
| 2026-12-28 | S97 design | privacy, security | privacy-scope | Should fix | An unlocked export by hand in slice 0 | fixed |
| 2026-12-28 | S97 design | architect, database | db-integrity | Should fix | The clean-up’s 14 days are shorter than the copies go back | fixed |
| 2026-12-28 | S97 design | security | security-boundary | Should fix | The sign-in tables to clear weren’t named | fixed |
| 2026-12-28 | S97 design | architect | duplicated-rule | Should fix | Late after 36 hours, but the shared rule gives 72 | fixed |
| 2026-12-28 | S97 design | security, architect, ux | security-boundary | Should fix | The job’s settings, tools and a failed copy weren’t settled | fixed |
| 2026-12-28 | S97 design | ux | missing-state | Should fix | No way out of a restore that goes wrong, and no practice steps | fixed |
| 2026-12-28 | S97 design | privacy, security | privacy-scope | Should fix | Nothing for a key holder who leaves or a stolen key | fixed |
| 2026-12-28 | S97 design | security, privacy, wording | privacy-scope | Should fix | The files’ second copy wasn’t described, and Keeping records’ sentence was untrue | fixed |
| 2026-12-28 | S97 design | privacy | privacy-scope | Should fix | “SSNs stay encrypted” hides that the last 4 digits can be read | fixed |
| 2026-12-28 | S97 design | privacy | privacy-scope | Should fix | The old database had no end date | fixed |
| 2026-12-28 | S97 design | wording | wording | Should fix | The printed steps used project words and listed no settings | fixed |
| 2026-12-28 | S97 design | wording | wording | Should fix | “The earlier copies are safe” and “or tried” can be untrue | fixed |
| 2026-12-28 | S97 design | database, architect | deploy-overlap | Later | A deploy that changes tables during the copy can fail; the sheet said it never blocks | said in the sheet |
| 2026-12-28 | S97 design | database, architect | db-integrity | Later | Reminders since the copy may go out again | said in the steps |
| 2026-12-28 | S97 design | database | db-integrity | Later | Last days and leave cancelled since the copy happen when the API starts | printed by the command |
| 2026-12-28 | S97 design | database | db-integrity | Later | Claim, report and ticket numbers can be used again | said in the steps |
| 2026-12-28 | S97 design | security | security-boundary | Later | A planted copy could be restored | choose by Google’s time, in the steps |
| 2026-12-28 | S97 design | security, architect | security-boundary | Later | The 30-day rule is unlocked until slice 3 | dated; “once locked” on the map |
| 2026-12-28 | S97 design | privacy | privacy-scope | Later | Short-lived tables besides sessions stay in copies | later |
| 2026-12-28 | S97 design | architect | scope-value | Later | One command with a read-only option; the job’s record on staging | fixed |
| 2026-12-28 | S97 design | ux, wording | wording | Later | Tell departments at the start; “slice 3”, not “step 3” | fixed |
| 2026-12-28 | S97 design, pass 2 | judge | missing-state | Should fix | After a nightly copy the job’s sign-in, and in a new account the job itself, must be made again; no step said so | fixed |
| 2026-12-28 | S97 design, pass 2 | judge | security-boundary | Should fix | The practice steps led into “Prepare and start” | fixed |
| 2026-12-28 | S95 slice 3 | accessibility, ux | missing-state | Should fix | The session-ended alert scrolls out of sight in the window | fixed |
| 2026-12-28 | S95 slice 3 | ux | design-mismatch | Should fix | Sidebar and top bar vanish behind a dialog when the page is scrolled | fixed |
| 2026-12-28 | S95 slice 3 | architect, engineer, ux | late-response | Should fix | The page behind is guessed from the last address: wrong breadcrumbs, no refresh or focus after Back | fixed |
| 2026-12-28 | S95 slice 3 | engineer | missing-state | Should fix | A failed list read removes the task window (no it/tasks/error.tsx) | fixed |
| 2026-12-28 | S95 slice 3 | tests | test-gap | Should fix | The window check passes on the error and not-found windows, with no link, one kind only, and never closes | fixed |
| 2026-12-28 | S95 slice 3 | ux | stale-version | Should fix | A changed seat request says Reload with no Reload button | fixed |
| 2026-12-28 | S95 slice 3 | ux | design-mismatch | Should fix | Open as a page shown while loading, failed or not found | fixed |
| 2026-12-28 | S95 slice 3 | engineer, judge | late-response | Should fix | Back to a task’s full page may open its window over itself | not a problem in the demo; on the staging test list |
| 2026-12-28 | S95 slice 3 | architect | duplicated-rule | Later | Windowed kinds also listed in the visual check | fixed |
| 2026-12-28 | S95 slice 3 | ux | design-mismatch | Later | On a phone only one step’s Update is full width | fixed |
| 2026-12-28 | S95 slice 3 (pass 2) | engineer, ux | late-response | Should fix | Open as a page no longer waited for a save | fixed |
| 2026-12-28 | S95 slice 3 (pass 2) | accessibility | accessibility | Should fix | Focus lost after a refused seat request: both buttons off | fixed |
| 2026-12-28 | S95 slice 4 | ux | missing-state | Should fix | Check now’s result drawn in the scrolling part, out of sight | fixed |
| 2026-12-28 | S95 slice 4 | accessibility | accessibility | Should fix | Focus lost after a Google button or follow-up succeeds; success not said | fixed |
| 2026-12-28 | S95 slice 4 | ux, judge | design-mismatch | Should fix | Google dialogs don’t name the person while the window is hidden | fixed |
| 2026-12-28 | S95 slice 4 | ux | design-mismatch | Should fix | "Check Google and RingCentral now" squeezes the title; approved "Check now" | fixed |
| 2026-12-28 | S95 slice 4 | accessibility | accessibility | Should fix | Google buttons 32px on phones, the group button looks disabled | fixed |
| 2026-12-28 | S95 slice 4 | engineer | missing-state | Later | A new forwarding follow-up doesn’t show until reopened (older code) | fixed |
| 2026-12-28 | S95 slice 4 | architect | duplicated-rule | Later | useKeepWindowOpen remembered per component; let Dialog call it (slice 5) | open |
| 2026-12-28 | S95 slice 4 | architect | duplicated-rule | Later | actionBelow set on every step; make it one Checklist prop | open |
| 2026-12-28 | S95 slice 4 | tests | demo-gap | Later | The demo never finishes a checklist; its leave save was untested (now tested) | open |
| 2026-12-28 | S95 slice 4 | tests | test-gap | Later | The staging window check skips a kind without saying so | fixed |
| 2026-12-28 | S95 slice 5 | engineer, ux | stale-version | Should fix | A changed help request says Reload with no reload that keeps the answer | fixed |
| 2026-12-28 | S95 slice 5 | architect, engineer | late-response | Should fix | Co-driver's ticket links keep the old scroll when the full page opens | fixed |
| 2026-12-28 | S95 slice 5 | tests, architect, judge | late-response | Should fix | X loses typed text unasked when the window is over its own ticket's page | fixed |
| 2026-12-28 | S95 slice 5 | tests | test-gap | Should fix | The rules for when nothing is asked are untested | fixed |
| 2026-12-28 | S95 slice 5 | accessibility, ux | missing-state | Later | Side cards' refusals show only by the Answer box (older) | fixed |
| 2026-12-28 | S95 slice 5 | accessibility | accessibility | Later | On a phone a ticket link in Co-driver opens the window behind the panel | fixed |
| 2026-12-28 | S95 slice 5 | tests | test-gap | Later | GM's read-only access to help requests untested (older) | fixed |
| 2026-12-28 | S95 slice 5 | tests | test-gap | Later | The visual check never sees the unsaved question | fixed |
| 2026-12-28 | S95 slice 5 | architect | duplicated-rule | Later | helpTask's View only goes by role, the buttons by canWrite | fixed |

### Handed-over accounts and a leaving sent twice (Dec 28)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-28 | Handed-over accounts, leaving sent twice | engineer | db-integrity | Should fix | An older open removal gets the handed-over number as its main one while the step stays Completed | fixed |
| 2026-12-28 | Handed-over accounts, leaving sent twice | engineer | missing-state | Should fix | Delete in Google is refused for an email handed over to the leaver | fixed |
| 2026-12-28 | Handed-over accounts, leaving sent twice | architect | duplicated-rule | Should fix | The step says to close an account that goes on to someone staying | fixed |
| 2026-12-28 | Handed-over accounts, leaving sent twice | architect, engineer | duplicated-rule | Should fix | The form shows a handed-over account as the main one though another company’s account lists it | fixed |
| 2026-12-28 | Handed-over accounts, leaving sent twice | engineer | missing-state | Later | A repeated leaving is refused when their MC began the same day | fixed |
| 2026-12-28 | Handed-over accounts, leaving sent twice | engineer | missing-state | Later | The same number written another way counts as a new main one (fix commit) | fixed |
| 2026-12-28 | Handed-over accounts, leaving sent twice | architect | scope-value | Later | Why one save reached the API twice isn’t known; other saves have no such answer | open |
| 2026-12-28 | Handed-over accounts, leaving sent twice | architect | scope-value | Later | On leave and moving to another MC don’t cover handed-over accounts | open |

### Section 98 design, load recovery (Dec 28)

Report: [section-98-load-recovery-design.md](../reviews/section-98-load-recovery-design.md).

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-28 | S98 design | architect | scope-value | Should fix | Undelivered load charges the first driver for miles nobody drove | fixed |
| 2026-12-28 | S98 design | architect, ux, wording | scope-value | Should fix | “It adds up” fails when someone else pays | fixed |
| 2026-12-28 | S98 design | architect, ux | design-mismatch | Should fix | Rules and Edit can’t hold promised payers and splits | fixed |
| 2026-12-28 | S98 design | architect | missing-state | Should fix | No rule for pay agreed below pay by miles | fixed |
| 2026-12-28 | S98 design | privacy, security, wording | privacy-scope | Should fix | Notes and history can show readers pay or health details | fixed |
| 2026-12-28 | S98 design | database, security, ux | db-integrity | Should fix | Reopening blurs what was approved and told | fixed |
| 2026-12-28 | S98 design | security, privacy | security-boundary | Should fix | Finished not locked; Remove contradicts never deleted | fixed |
| 2026-12-28 | S98 design | security, wording, privacy | security-boundary | Should fix | Copy amounts offered on a draft | fixed |
| 2026-12-28 | S98 design | database, architect | db-integrity | Should fix | Busy-driver rule too long and not enforced | fixed |
| 2026-12-28 | S98 design | architect, ux, privacy | missing-state | Should fix | States with no way out or undo | fixed |
| 2026-12-28 | S98 design | architect | duplicated-rule | Should fix | Rate cut counted on claim and recovery | fixed |
| 2026-12-28 | S98 design | security, ux, wording, database | role-scope | Should fix | Claims access and linking unbounded | fixed |
| 2026-12-28 | S98 design | security | role-scope | Should fix | Emergency administrator could read everything | fixed |
| 2026-12-28 | S98 design | security, privacy, architect | role-scope | Should fix | Team lead scope covers viewing only | fixed |
| 2026-12-28 | S98 design | privacy | privacy-scope | Should fix | Free-text place reaches Telegram | fixed |
| 2026-12-28 | S98 design | database | privacy-scope | Should fix | Recovery group read for IT keywords and Claude | fixed |
| 2026-12-28 | S98 design | privacy, database | privacy-scope | Should fix | Names survive a driver’s deletion | fixed |
| 2026-12-28 | S98 design | architect, database | scope-value | Should fix | Slices can’t go live alone; message kinds ship late | fixed |
| 2026-12-28 | S98 design | database | stale-version | Should fix | What the version covers isn’t stated | fixed |
| 2026-12-28 | S98 design | database | migration-rollback | Should fix | Rollback refusals miss codes, routes and outbox rows | fixed |
| 2026-12-28 | S98 design | ux, wording | missing-state | Should fix | Step dialogs and just-started page not drawn | fixed |
| 2026-12-28 | S98 design | ux, wording | missing-state | Should fix | Driver rows can’t record answers; phone numbers missing | fixed |
| 2026-12-28 | S98 design | accessibility, ux | missing-state | Should fix | Phones lose cards and actions | fixed |
| 2026-12-28 | S98 design | accessibility, ux, architect | accessibility | Should fix | Edit on phones: Save and result far apart | fixed |
| 2026-12-28 | S98 design | accessibility | accessibility | Should fix | Cost lines share the same labels | fixed |
| 2026-12-28 | S98 design | accessibility, ux, wording | accessibility | Should fix | Focus, refusals and incomplete draft undefined | fixed |
| 2026-12-28 | S98 design | wording | wording | Should fix | Broker and “extra” wording misleads | fixed |
| 2026-12-28 | S98 design | wording | wording | Should fix | “Take over” has three meanings; “Recovery” alone | fixed |
| 2026-12-28 | S98 design | ux, accessibility | missing-state | Should fix | Receipts hidden and not openable | fixed |
| 2026-12-28 | S98 design | ux | missing-state | Should fix | Where each role finds it not written | fixed |
| 2026-12-28 | S98 design | wording | wording | Should fix | “Started” message is sent on report | fixed |
| 2026-12-28 | S98 design | architect | scope-value | Later | Fewer tables: asked and recovery drivers together, approval as a snapshot | one drivers table, said in the sheet |
| 2026-12-28 | S98 design | architect | duplicated-rule | Later | Name the existing rules to reuse: onHoldSql, driverLicenseRules, alertTargets | later |
| 2026-12-28 | S98 design | ux | missing-state | Later | Add a cost from the estimate card | later |
| 2026-12-28 | S98 design | ux | design-mismatch | Later | Empty miles as miles × rate in Edit too | later |
| 2026-12-28 | S98 design | security, database | security-boundary | Later | Receipts: caps, open limits, own folder and sweeper rule; AGENTS.md entry | said in the sheet; AGENTS.md with its slice |
| 2026-12-28 | S98 design | privacy | privacy-scope | Later | What Start claim copies follows the claim’s Claude rules | said in the sheet |
| 2026-12-28 | S98 design, pass 2 | database, ux | missing-state | Should fix | Undoing a wrong “not delivered” put a load nobody has On the way, and could book a driver twice | fixed |
| 2026-12-28 | S98 design, pass 2 | database, security | privacy-scope | Should fix | Deleting the file of a driver only asked removed the whole recovery’s notes and receipts | fixed |
| 2026-12-28 | S98 design, pass 2 | security, ux | missing-state | Should fix | A finished recovery refused clearing, the claim link and its own menu item | fixed |
| 2026-12-28 | S98 design, pass 2 | security | privacy-scope | Should fix | The Note under What happened is seen by readers, and its field didn’t say so | fixed |
| 2026-12-28 | S98 design, pass 2 | architect | scope-value | Should fix | The check counted a driver’s cost twice | fixed |
| 2026-12-28 | S98 design, pass 2 | architect, ux | design-mismatch | Should fix | Part of the broker’s money promised, with no field | fixed |
| 2026-12-28 | S98 design, pass 2 | architect | missing-state | Should fix | What is left after a small rate cut had no field | fixed |
| 2026-12-28 | S98 design, pass 2 | ux | missing-state | Should fix | No step for a first driver who stops again | fixed |
| 2026-12-28 | S98 design, pass 2 | ux | missing-state | Should fix | Driver told offered before any approval; the approved page left out how the amount was worked out | fixed |
| 2026-12-28 | S98 design, pass 2 | ux | missing-state | Should fix | No control to clear a note | fixed |
| 2026-12-28 | S98 design, pass 2 | wording | wording | Should fix | “Not delivered yet” beside “Mark as not delivered”; How choices differ from a claim’s | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | security | privacy-scope | Should fix | Free text places could reach the map service | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | security, architect | privacy-scope | Should fix | Open map sends places to Google; the sheet said nothing else was sent | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | security | security-boundary | Should fix | A held driver could be typed as the broker’s carrier | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | architect | scope-value | Should fix | Who bears the company’s percent wasn’t asked | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | architect | scope-value | Should fix | The broker’s carrier could be paid twice | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | architect | db-integrity | Should fix | How a carrier is stored and cleared wasn’t said | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | architect, ux | missing-state | Should fix | No estimate for a second stop, or after the whole trip changes | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | architect | scope-value | Should fix | Slice 2 too big; the percent was in no slice | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | ux | missing-state | Should fix | Map dialog drawn only when it works; a wrong place was hidden; Edit had no places | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | ux | missing-state | Should fix | No result shown for empty miles or the percent; phone list lacked load and search | fixed |
| 2026-12-28 | S98 design, map and spreadsheet | ux | accessibility | Should fix | Miles left was a disabled field | fixed |
| 2026-12-28 | S98 design, typed drivers and map | architect | security-boundary | Should fix | A held driver could get a load by being typed: Safety must be asked in all three places | fixed |
| 2026-12-28 | S98 design, typed drivers and map | architect, ux | role-scope | Should fix | Name and busy warnings leaked or pointed to recoveries a team lead can’t open | fixed |
| 2026-12-28 | S98 design, typed drivers and map | architect | db-integrity | Should fix | Keeping records would stop on a dispatcher link; typed drivers kept their reasons and places | fixed |
| 2026-12-28 | S98 design, typed drivers and map | architect | missing-state | Should fix | Typed and recorded drivers weren’t compared for busy; no claims offered for a typed driver | fixed |
| 2026-12-28 | S98 design, typed drivers and map | architect | missing-state | Should fix | Not said whether the route line is kept | fixed |
| 2026-12-28 | S98 design, typed drivers and map | architect | demo-gap | Should fix | Typed drivers and carriers not in the demo; its map would reach the network | fixed |
| 2026-12-28 | S98 design, typed drivers and map | ux | missing-state | Should fix | No phone, wrong required dispatcher, and miles changed by hand weren’t drawn | fixed |
| 2026-12-28 | S98 design, typed drivers and map | ux | accessibility | Should fix | Moving the map by touch and keyboard, and a second stop told apart by colour | fixed |
| 2026-12-28 | S98 design, full pass | privacy, security, database | privacy-scope | Should fix | Recovery group still readable for IT help and claims | fixed |
| 2026-12-28 | S98 design, full pass | privacy, security | privacy-scope | Should fix | Places checked by shape, truck number not at all, before leaving the workspace | fixed; the sheet says what the check can’t tell |
| 2026-12-28 | S98 design, full pass | privacy | privacy-masking | Should fix | Typed drivers’ names not in knownNames | fixed |
| 2026-12-28 | S98 design, full pass | security, ux, wording, privacy | security-boundary | Should fix | Safety question is a typed name Safety never sees | fixed |
| 2026-12-28 | S98 design, full pass | privacy, security, database | security-boundary | Should fix | Clearing after approval: what, by whom, what stays | fixed |
| 2026-12-28 | S98 design, full pass | ux, wording, architect, privacy, security, database | role-scope | Should fix | Claim link: two offer rules, nobody named, no way back | fixed (one rule, claims roles only); decision 15 |
| 2026-12-28 | S98 design, full pass | architect, database, privacy | privacy-scope | Should fix | Typed drivers’ removal stated three ways, built by no slice | said once; decision 17 |
| 2026-12-28 | S98 design, full pass | privacy, wording | privacy-scope | Should fix | Group message’s truck points to a driver; screen and sheet differ | screen and sheet agree; decision 4 |
| 2026-12-28 | S98 design, full pass | privacy, architect | privacy-scope | Should fix | Receipt opens “recorded as on claims”, which record nothing | fixed |
| 2026-12-28 | S98 design, full pass | database | role-scope | Should fix | Role can be given through the API before slice 4 | fixed |
| 2026-12-28 | S98 design, full pass | architect, database | scope-value | Should fix | Slices 1–3 too big; parts in no slice | fixed |
| 2026-12-28 | S98 design, full pass | architect, wording, privacy | scope-value | Should fix | Slice 8 is a second design with a “must” that can’t be kept | sentence and words fixed; decision 14 |
| 2026-12-28 | S98 design, full pass | architect, privacy | scope-value | Should fix | Map tested after the build; OpenFreeMap gets more than the area | fixed, 5a and 5b; decision 16 |
| 2026-12-28 | S98 design, full pass | security, database, ux | security-boundary | Should fix | Map answers unchecked; no workspace limit | fixed |
| 2026-12-28 | S98 design, full pass | architect, database | duplicated-rule | Should fix | “Already reported” has three keys; busy warning has no comparison | fixed |
| 2026-12-28 | S98 design, full pass | architect | missing-state | Should fix | Not delivered mid-way, Put back after approval, Not needed after driving | fixed |
| 2026-12-28 | S98 design, full pass | database, security, ux, wording, architect | stale-version | Should fix | Driver told doesn’t name its approval or driver | fixed |
| 2026-12-28 | S98 design, full pass | ux, database | stale-version | Should fix | Receipts inside the unsaved Edit amounts form | fixed |
| 2026-12-28 | S98 design, full pass | architect | duplicated-rule | Should fix | Dialog amounts not promised from the API’s calculation | fixed |
| 2026-12-28 | S98 design, full pass | architect, database | test-gap | Should fix | Rounding unset; examples all round numbers | fixed |
| 2026-12-28 | S98 design, full pass | ux, architect | design-mismatch | Should fix | The check drawn only for the plain case; leftover choices differ from rule 6 | fixed; the carrier’s card is in words only |
| 2026-12-28 | S98 design, full pass | database, wording | missing-state | Should fix | Group messages decided when queued, not when sent | fixed |
| 2026-12-28 | S98 design, full pass | database | migration-rollback | Should fix | Later rollbacks miss rows written into slice 1’s tables | fixed |
| 2026-12-28 | S98 design, full pass | ux, architect | missing-state | Should fix | “See it at once” untrue without Telegram | the form says Telegram; decision 18 |
| 2026-12-28 | S98 design, full pass | wording, database | wording | Should fix | Typed times have no time zone | receiver’s time; decision 19 |
| 2026-12-28 | S98 design, full pass | wording, ux | missing-state | Should fix | Copy amounts’ text not written; costs could come off twice | fixed |
| 2026-12-28 | S98 design, full pass | ux, wording | missing-state | Should fix | Reason list for “Driver can’t continue” written nowhere | fixed |
| 2026-12-28 | S98 design, full pass | ux, architect | missing-state | Should fix | Edit details has no rule or screen | ruled in the sheet, not drawn |
| 2026-12-28 | S98 design, full pass | ux | missing-state | Should fix | Giving the load with no price and miles | fixed |
| 2026-12-28 | S98 design, full pass | ux | missing-state | Should fix | No way to add a cost while Finding a driver | fixed |
| 2026-12-28 | S98 design, full pass | ux | design-mismatch | Should fix | Finished has no What happened card | fixed |
| 2026-12-28 | S98 design, full pass | ux, security | scope-value | Should fix | New load recovery is a second, half-drawn form | fixed |
| 2026-12-28 | S98 design, full pass | wording, accessibility, ux | missing-state | Should fix | Stepper names, phone form and three undrawn pages | fixed |
| 2026-12-28 | S98 design, full pass | ux, privacy | missing-state | Should fix | The list: no order, pagination or search scope | fixed |
| 2026-12-28 | S98 design, full pass | accessibility | accessibility | Should fix | Phone call targets, field-less place refusal, save bar under Co-driver, Show whole route | fixed |
| 2026-12-28 | S98 design, full pass | wording | wording | Should fix | Wording batch: Open map, carrier, load’s pay, extra pay, Left, The check, sheet against screens | fixed; the role’s name is decision 20 |
| 2026-12-28 | S98 design, full pass | privacy | privacy-scope | Later | A recovery’s own hold | later |
| 2026-12-28 | S98 design, full pass | privacy | privacy-scope | Later | Asked-only drivers’ phone and place kept after Finished | later |
| 2026-12-28 | S98 design, full pass | accessibility | accessibility | Later | Final-step warnings not read on opening | later |
| 2026-12-28 | S98 design, full pass | accessibility | accessibility | Later | h4 under h2; bare “—” | later |
| 2026-12-28 | S98 design, full pass | accessibility | accessibility | Later | Source order and both forms of Drivers asked | later |
| 2026-12-28 | S98 design, full pass | wording | wording | Later | “Clear” and “Cleared” clash with Safety’s status | later |
| 2026-12-28 | S98 design, full pass | wording | wording | Later | Six small wordings | later |
| 2026-12-28 | S98 design, full pass | architect | scope-value | Later | Whole design large for 20 a month | later; decisions 14 to 16 |
| 2026-12-28 | S98 design, full pass | architect | duplicated-rule | Later | Helpers to reuse still not named (second time) | later |
| 2026-12-28 | S98 design, full pass | privacy | test-gap | Later | Screens’ surnames are English words; company names unconfirmed | later |
| 2026-12-28 | S98 design, full pass | security, accessibility | security-boundary | Later | Map style source, theme, labels, one-finger moving | later |
| 2026-12-28 | S98 design, full pass | security | role-scope | Later | One read helper for counts, search, Claims row, Safety card | later |
| 2026-12-28 | S98 design, full pass | security | role-scope | Later | Own options route for MC and dispatcher pickers | later |
| 2026-12-28 | S98 design, full pass | security | security-boundary | Later | Receipts: sweeper, page and upload limits, reader rows | later |
| 2026-12-28 | S98 design, full pass | database | db-integrity | Later | Column types, lock strength and order | later |
| 2026-12-28 | S98 design, full pass | wording | missing-state | Later | No group message when a reported load is not needed | later |

### Section 98 slice 1a, load recovery (Dec 28)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-28 | S98 slice 1a | engineer, ux | stale-version | Should fix | A refresh behind Edit details lets old values overwrite new ones; Start enabled before the refresh lands | fixed |
| 2026-12-28 | S98 slice 1a | accessibility | missing-state | Should fix | A half-typed Delivery due is dropped, or erases the stored one | fixed |
| 2026-12-28 | S98 slice 1a | privacy, engineer | privacy-masking | Should fix | A typed name’s word with a period isn’t in knownNames | fixed |
| 2026-12-28 | S98 slice 1a | architect, wording | duplicated-rule | Should fix | Web form checks looser than the API’s; two place messages | fixed |
| 2026-12-28 | S98 slice 1a | ux, architect | stale-version | Should fix | A 409 says Reload with no Reload button | fixed |
| 2026-12-28 | S98 slice 1a | accessibility | accessibility | Should fix | Danger dialogs open past their warning | fixed |
| 2026-12-28 | S98 slice 1a | accessibility | accessibility | Should fix | Cancelling a dialog opened from the menu loses the focus | fixed |
| 2026-12-28 | S98 slice 1a | accessibility | accessibility | Should fix | Call link under 44px and small buttons 32px on phones | fixed |
| 2026-12-28 | S98 slice 1a | ux, accessibility | design-mismatch | Should fix | Phone list hides who reported or runs it | fixed |
| 2026-12-28 | S98 slice 1a | ux | design-mismatch | Should fix | Call first has no Add phone | fixed |
| 2026-12-28 | S98 slice 1a | wording, ux | design-mismatch | Should fix | Dispatcher hint missing | fixed |
| 2026-12-28 | S98 slice 1a | wording | wording | Should fix | Edit details’ warning says “start this one” | fixed |
| 2026-12-28 | S98 slice 1a | accessibility | accessibility | Should fix | Warnings’ live region is display:none until filled | fixed |
| 2026-12-28 | S98 slice 1a | database | test-gap | Should fix | Auth suite leaves an account that blocks other suites’ rollbacks | fixed |
| 2026-12-28 | S98 slice 1a | tests | test-gap | Should fix | SSN refusal tested on one field only | fixed |
| 2026-12-28 | S98 slice 1a | tests | test-gap | Later | List rules, 404s, unchanged on 409, search, dispatcherRemoved, masking kinds and Cyrillic untested | fixed |
| 2026-12-28 | S98 slice 1a | ux | design-mismatch | Later | Menu number is in no slice | fixed: named in slice 4 |
| 2026-12-28 | S98 slice 1a | wording, accessibility | wording | Later | Semi or Semi truck; empty All tab; Clear note for a reason, and which note | fixed |
| 2026-12-28 | S98 slice 1a | ux | missing-state | Later | Edit details’ warnings appear out of view | open |
| 2026-12-28 | S98 slice 1a | accessibility | accessibility | Later | Focused title can stop under the top bar | fixed |
| 2026-12-28 | S98 slice 1a | database | stale-version | Later | Keeping records empties the dispatcher without moving the version | fixed |
| 2026-12-28 | S98 slice 1a | database | deploy-overlap | Later | Monday deploy can skip a week’s deletion | fixed: in the sheet’s deploy note |
| 2026-12-28 | S98 slice 1a | architect | duplicated-rule | Later | Not-needed rule, name comparison and telHref repeated (the truck clean-up in the warning is gone) | open |
| 2026-12-28 | S98 slice 1a | privacy | privacy-scope | Later | Exact place can’t be cleared once over | open: ask the user before slice 4 |

### Section 98 slice 1b, the Load recovery group (Dec 29)
Report: docs/reviews/section-98-slice-1b.md.

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-29 | S98 slice 1b | engineer, architect, database, tests, security | missing-state | Should fix | A group message whose fifth try is cut off is marked failed and recovery managers aren’t told; five failed tries untested | fixed |
| 2026-12-29 | S98 slice 1b | database | deploy-overlap | Should fix | The “slice 4 not in the same deploy” note isn’t printed by release:list | fixed |
| 2026-12-29 | S98 slice 1b | tests | test-gap | Should fix | No test taps a button in the Load recovery group | fixed |
| 2026-12-29 | S98 slice 1b | privacy | missing-state | Should fix | /claim or /it in a photo’s caption gets no answer there | fixed |
| 2026-12-29 | S98 slice 1b | wording | wording | Should fix | “Starts” clashes with the Start button; the alerts card is untrue when people or both are chosen | fixed |
| 2026-12-29 | S98 slice 1b | engineer, privacy, architect | missing-state | Later | A group linked after claims or IT used it keeps its pin, old buttons and open tickets | open: slice 4 |
| 2026-12-29 | S98 slice 1b | privacy, security | privacy-scope | Later | Not the same group? can set claims on again in the Load recovery group | fixed |
| 2026-12-29 | S98 slice 1b | tests | test-gap | Later | GM and turned-off managers, Continue it’s refusal and group labels untested | fixed |
| 2026-12-29 | S98 slice 1b | architect | duplicated-rule | Later | Two switches for “not open until slice 4”; the group’s rule in SQL twice | fixed |
| 2026-12-29 | S98 slice 1b | wording | wording | Later | “Another group” doesn’t say which; “No delivery time yet”; a refusal without Reload | fixed |

### Section 98 slice 2a, drivers asked and giving the load (Dec 29)

Report: docs/reviews/section-98-slice-2a.md.

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| 2026-12-29 | S98 slice 2a | ux, engineer | missing-state | Should fix | Safety’s answer and the ticks stay when the truck changes | fixed |
| 2026-12-29 | S98 slice 2a | ux, engineer | late-response | Should fix | Not delivered can save the pay worked out for earlier miles | fixed |
| 2026-12-29 | S98 slice 2a | wording, engineer, privacy | wording | Should fix | “Answer changed” for any save, and a replaced name isn’t said | fixed |
| 2026-12-29 | S98 slice 2a | engineer | missing-state | Should fix | Busy warnings on Amounts to approve, when its drivers are free | fixed |
| 2026-12-29 | S98 slice 2a | engineer | missing-state | Should fix | One recovery warned about twice when both drivers have one truck | fixed |
| 2026-12-29 | S98 slice 2a | accessibility | accessibility | Should fix | Cancelling a dialog opened from a row’s menu loses the focus | fixed |
| 2026-12-29 | S98 slice 2a | security | role-scope | Should fix | Nine new routes missing from route-roles.json | fixed |
| 2026-12-29 | S98 slice 2a | tests | test-gap | Should fix | Stale, archived MC and group message tests don’t check what they say | fixed |
| 2026-12-29 | S98 slice 2a | tests | test-gap | Should fix | Broker tick for a truck alone, wrong-state refusals and an SSN in the reason untested | fixed |
| 2026-12-29 | S98 slice 2a | wording | wording | Later | Four small wordings, “City only” included | fixed |
| 2026-12-29 | S98 slice 2a | ux | missing-state | Later | Delivered says late for a time still to come | fixed |
| 2026-12-29 | S98 slice 2a | accessibility | accessibility | Later | An error stays after another field makes it right | fixed |
| 2026-12-29 | S98 slice 2a | architect, engineer | duplicated-rule | Later | Truck numbers compared two ways | fixed |
| 2026-12-29 | S98 slice 2a | architect | duplicated-rule | Later | Safety’s people in SQL twice | fixed |
| 2026-12-29 | S98 slice 2a | privacy | privacy-scope | Later | Area doc says history holds no values; 2a’s events do | fixed |
| 2026-12-29 | S98 slice 2a | engineer | missing-state | Later | Correcting the stopped truck leaves the recovery driver’s copy | fixed in 2b |
| 2026-12-29 | S98 slice 2a | architect | duplicated-rule | Later | No tick cases in the form table; two debounced callers and error handlers | open: slice 3a |
| 2026-12-29 | S98 slice 2a | ux | demo-gap | Later | LR-0011 delivered with no price or miles | fixed |
| 2026-12-29 | S98 slice 2a | engineer, architect, ux | stale-version | Later | Dialogs send the live version; no trigger found | fixed |
| 2026-12-29 | S98 slice 2a | tests | test-gap | Later | Late never tested false on time; three forms not in the table | fixed |
| 2026-12-29 | S98 slice 2a (pass 2) | wording | wording | Should fix | “By miles” in Not delivered means something else than Pay by miles | fixed |
| 2026-12-29 | S98 slice 2a (pass 2) | wording | wording | Later | “Of the 500 miles for $3,000.00” doesn’t say it is what was agreed | fixed |

### Section 98 slice 2b, another stop, a carrier and Put back (Dec 29)
| Date | Reference | Reviewer | Type | Severity | Finding | Fix |
|---|---|---|---|---|---|---|
| 2026-12-29 | S98 slice 2b | architect, engineer | refusal-order | Should fix | Edit details changes a truck without asking Safety; its 409 drops what was typed | fixed |
| 2026-12-29 | S98 slice 2b | engineer | missing-state | Should fix | First driver’s pay disappears once they finish the load | fixed |
| 2026-12-29 | S98 slice 2b | ux, architect | missing-state | Should fix | What happened mixes the first stop with the next one | fixed |
| 2026-12-29 | S98 slice 2b | ux, engineer | missing-state | Should fix | A later stop’s place can’t be corrected | fixed; its miles and pay with 3a |
| 2026-12-29 | S98 slice 2b | engineer, architect, security | missing-state | Should fix | A carrier named like an accounts-only MC can’t be recorded | fixed |
| 2026-12-29 | S98 slice 2b | wording, ux | wording | Should fix | Stop dialog doesn’t say answers are removed | fixed |
| 2026-12-29 | S98 slice 2b | wording | wording | Should fix | Not needed names a menu item New doesn’t have | fixed |
| 2026-12-29 | S98 slice 2b | wording | wording | Should fix | Miles refusals differ on page and API | fixed |
| 2026-12-29 | S98 slice 2b | privacy | privacy-scope | Should fix | Who sees a stop’s reason missing from field and doc | fixed: also out of the history |
| 2026-12-29 | S98 slice 2b | accessibility | accessibility | Should fix | Focus lost after Carrier, Add price and miles, Cancel | fixed |
| 2026-12-29 | S98 slice 2b | tests | test-gap | Should fix | Put back after a second stop, first driver after others, carrier endings untested | fixed |
| 2026-12-29 | S98 slice 2b | tests | test-gap | Should fix | 8 new routes missing from 403, 404 and wrong-state tests | fixed |
| 2026-12-29 | S98 slice 2b | database | db-integrity | Later | One open holder per recovery isn’t a unique index | fixed |
| 2026-12-29 | S98 slice 2b | tests | test-gap | Later | Stale version on 7 routes, two at once | fixed |
| 2026-12-29 | S98 slice 2b | privacy | privacy-scope | Later | A stop’s reason can’t be corrected | open: slice 8 |
| 2026-12-29 | S98 slice 2b | ux | demo-gap | Later | Three new states not in the demo | fixed for stopped again; open for Put back blocked and to Finding a driver |
| 2026-12-29 | S98 slice 2b | accessibility | accessibility | Later | Changing the truck clears ticks silently | fixed |
| 2026-12-29 | S98 slice 2b | wording | wording | Later | Drove on, miles from before, where it stopped | fixed |
| 2026-12-29 | S98 slice 2b | architect | duplicated-rule | Later | Busy condition and clearable kinds written twice | fixed |
| 2026-12-29 | S98 slice 2b pass 2 | architect | missing-state | Should fix | Edit details still refused a truck type already corrected on the recovery driver | fixed |
| 2026-12-29 | S98 slice 2b pass 2 | wording | wording | Should fix | History calls the last stop’s place the first driver’s | fixed |
| 2026-12-29 | S98 slice 2b pass 2 | ux, wording, tests | wording | Later | Edit details’ labels after stopped again; two sentences for another truck; four small tests | fixed |
| 2026-12-29 | S98 slice 2b | architect | scope-value | Later | Share `change()` before 3a | open: slice 3a |
| 2026-12-29 | S98 slice 3a | engineer, architect, database | duplicated-rule | Should fix | An old choice and its reason return with another amount after changes outside Edit amounts | fixed |
| 2026-12-29 | S98 slice 3a | wording | wording | Should fix | Broker’s extra money reads as the new total; “When” doesn’t say when what | fixed |
| 2026-12-29 | S98 slice 3a | engineer, ux, wording | missing-state | Should fix | Too many miles says to add the price and miles | fixed |
| 2026-12-29 | S98 slice 3a | ux | design-mismatch | Should fix | Price and miles card contradicts the amounts once the load ended | fixed |
| 2026-12-29 | S98 slice 3a | ux | design-mismatch | Should fix | On the way, the estimate comes fourth on a phone | fixed |
| 2026-12-29 | S98 slice 3a | engineer, wording | wording | Should fix | Pay for a part of the trip is called agreed | fixed |
| 2026-12-29 | S98 slice 3a | ux, wording | missing-state | Should fix | Every failed calculation says “Finish typing”, with no retry | fixed |
| 2026-12-29 | S98 slice 3a | privacy | privacy-scope | Should fix | “Why not the first driver?” lacks “No medical details” | fixed |
| 2026-12-29 | S98 slice 3a | accessibility | accessibility | Should fix | Driver cards’ fields don’t name the driver | fixed |
| 2026-12-29 | S98 slice 3a | engineer, architect | db-integrity | Should fix | Zero empty miles saved as 0 or null: false history line and 409 | fixed |
| 2026-12-29 | S98 slice 3a | engineer, database | db-integrity | Should fix | Put back with no miles left, then delivered, gives wrong amounts | fixed |
| 2026-12-29 | S98 slice 3a | tests | test-gap | Should fix | Balance test’s generator almost always picks the first driver | fixed |
| 2026-12-29 | S98 slice 3a | tests | test-gap | Should fix | Moved empty miles, another load’s cost, removed text, driving on and two drivers untested | fixed |
| 2026-12-29 | S98 slice 3a | architect, tests | test-gap | Should fix | Broker and Edit amounts forms not in the form table | fixed |
| 2026-12-29 | S98 slice 3a | database, privacy, wording, security, accessibility, tests | several | Later | Broker checks in the database, who sees the new history lines, three wordings, body limit, half a date, focus at 20 costs, refusal tests | fixed |
| 2026-12-29 | S98 slice 3a | architect | duplicated-rule | Later | States, payers and the 20 costs repeated in the web; start with can.editAmounts | open: slice 3b |
| 2026-12-29 | S98 slice 3a | privacy, wording | missing-state | Later | Clear for an Other cost’s name; the finished refusal says to reopen | open: slice 3b |
| 2026-12-29 | S98 slice 3a | architect, engineer | duplicated-rule | Later | Two checks of price and miles; Price and miles can go below a saved rate cut | open: before slice 5a |
| 2026-12-29 | S98 slice 3a | ux | missing-state | Later | An answered broker card has no way to correct it | open |
| 2026-12-29 | S98 slice 3a | accessibility | accessibility | Later | The phone’s save bar can cover a focused field | open |
| 2026-12-29 | S98 slice 3a pass 2 | architect, database | duplicated-rule | Should fix | Give the load keeps a choice about nothing | fixed |
| 2026-12-29 | S98 slice 3a pass 2 | accessibility | accessibility | Should fix | Focus lost after Try again works | fixed |
| 2026-12-29 | S98 slice 3a pass 2 | wording, accessibility, engineer | wording | Later | A saving on a carrier’s price, the reload words, which miles to correct | fixed |
| 2026-12-29 | S98 slice 3a pass 2 | engineer | missing-state | Later | Not delivered drops a choice Put back would need again | open: slice 3b |
| 2026-12-29 | S98 slice 3a | database | db-integrity | Later | One page open starts many queries on a pool of 10; the amounts now read one after another | open |
| 2026-12-29 | S98 slice 3a | architect | duplicated-rule | Later | The percent split written twice; transactions outside changeRecovery | open |
| 2026-12-29 | S98 slice 3a | architect | demo-gap | Later | No moved extra pay or empty miles in the demo | open |
| 2026-12-29 | S98 slice 3b | engineer, architect, tests | duplicated-rule | Should fix | Copy amounts names a rate cut nobody paid on an undelivered load | fixed |
| 2026-12-29 | S98 slice 3b | engineer, privacy, security | stale-version | Should fix | Driver told overwrites a newer record and restores cleared text | fixed |
| 2026-12-29 | S98 slice 3b | ux, wording | missing-state | Should fix | Copy amounts has no way by hand when the browser refuses | fixed |
| 2026-12-29 | S98 slice 3b | engineer | missing-state | Should fix | Truck refusal says to put back after an approval | fixed |
| 2026-12-29 | S98 slice 3b | accessibility | accessibility | Should fix | Copy result’s status region hidden while empty | fixed |
| 2026-12-29 | S98 slice 3b | wording | wording | Should fix | Approver not told who can clear | fixed |
| 2026-12-29 | S98 slice 3b | wording | wording | Should fix | Told correction reads as a changed amount | fixed |
| 2026-12-29 | S98 slice 3b | wording | wording | Should fix | “A former user” beside “someone who left” | fixed |
| 2026-12-29 | S98 slice 3b | tests | test-gap | Should fix | Clearing, told minute, undelivered approval, who is told, Reopen version untested | fixed |
| 2026-12-29 | S98 slice 3b | privacy | privacy-scope | Later | Area doc says approvals hold no names | fixed |
| 2026-12-29 | S98 slice 3b | architect | deploy-overlap | Later | Stored approval shape permanent, not written down | fixed |
| 2026-12-29 | S98 slice 3b | ux | missing-state | Later | Finished list doesn’t show a driver not told | open |
| 2026-12-29 | S98 slice 3b | wording | wording | Later | Earlier approvals omits the truck owner and “pays” | fixed |
| 2026-12-29 | S98 slice 3b | architect | duplicated-rule | Later | Editable states and choices with no usual receiver written twice (TOLD_HOW fixed) | open |
| 2026-12-29 | S98 slice 3b | accessibility | accessibility | Later | Link underline only on hover; Clear name’s label | fixed |
| 2026-12-29 | S98 slice 3b | ux | demo-gap | Later | Two approve dialog states not in the demo | open |
| 2026-12-29 | S98 slice 3b | tests | test-gap | Later | No form-values rows for how and said | fixed |
| 2026-12-29 | S98 slice 4 | engineer | missing-state | Should fix | Staff accounts’ role list leaves out Recovery manager | fixed |
| 2026-12-29 | S98 slice 4 | architect, database, engineer | deploy-overlap | Should fix | Sheet forbids 1b and 4 in one deploy; the staging list does it | fixed |
| 2026-12-29 | S98 slice 4 | security, tests, architect, ux, wording, engineer | limit-accounting | Should fix | The sheet’s 20 reports an hour isn’t built | fixed |
| 2026-12-29 | S98 slice 4 | ux, wording | missing-state | Should fix | A team lead with no dispatchers gets a form that can’t be sent | fixed |
| 2026-12-29 | S98 slice 4 | wording | wording | Should fix | The recovery manager’s bare name reads as the driver found | fixed |
| 2026-12-29 | S98 slice 4 | wording, engineer | wording | Should fix | Readers’ driver card untrue once the load ended | fixed |
| 2026-12-29 | S98 slice 4 | tests | test-gap | Should fix | Readers’ list rows and Safety’s page have no fixed field list; claim number check can’t fail | fixed |
| 2026-12-29 | S98 slice 4 | privacy, engineer | privacy-scope | Should fix | An older stop shows a later stop’s reason | fixed |
| 2026-12-29 | S98 slice 4 | architect | role-scope | Later | isSafety is “not Dispatch, not team lead” | fixed |
| 2026-12-29 | S98 slice 4 | tests | test-gap | Later | No test from a report to a linked group’s row | fixed |
| 2026-12-29 | S98 slice 4 | tests | test-gap | Later | Changing an account to the role untested | fixed |
| 2026-12-29 | S98 slice 4 | architect | duplicated-rule | Later | “Same load” SQL in two services | fixed |
| 2026-12-29 | S98 slice 4 | ux | missing-state | Later | A reporter can’t correct the phone or exact place | open |
| 2026-12-29 | S98 slice 4 | wording | wording | Later | Add note leaves out the GM and administrators | fixed |
| 2026-12-29 | S98 slice 5a | engineer | late-response | Should fix | A late map answer overwrites newer places and miles | fixed |
| 2026-12-29 | S98 slice 5a | ux, engineer | missing-state | Should fix | Price and miles blocks Save as “still being split” when nothing is asked | fixed |
| 2026-12-29 | S98 slice 5a | engineer | missing-state | Should fix | First driver’s unknown miles count as 0 at a second stop | fixed |
| 2026-12-29 | S98 slice 5a | engineer, database, wording, ux | db-integrity | Should fix | “Estimated by map” or “Typed” on miles that aren’t | fixed |
| 2026-12-29 | S98 slice 5a | architect | ai-output-trust | Should fix | The API guesses another stop from the places | fixed |
| 2026-12-29 | S98 slice 5a | ux | design-mismatch | Should fix | Edit amounts asks the map again instead of splitting the kept miles | fixed |
| 2026-12-29 | S98 slice 5a | wording | wording | Should fix | Stale map hint, advice that can’t be followed, 0 miles as no route, map total called the rate confirmation’s | fixed |
| 2026-12-29 | S98 slice 5a | accessibility, wording | accessibility | Should fix | Place error not on its field; focus lost after using the map’s total | fixed |
| 2026-12-29 | S98 slice 5a | ux, accessibility | missing-state | Should fix | Filled-in miles close without the Discard question | fixed |
| 2026-12-29 | S98 slice 5a | engineer, tests | limit-accounting | Should fix | The day’s refusal spends a person’s hourly use | fixed |
| 2026-12-29 | S98 slice 5a | tests | test-gap | Should fix | Redirect, query, no key, approval, clean-up, production host and answer limits untested | fixed |
| 2026-12-29 | S98 slice 5a | ux | demo-gap | Should fix | LR-0013’s second stop contradicts its page | fixed |
| 2026-12-29 | S98 slice 5a | all but security | several | Later | Twelve Later items, see docs/reviews/section-98-slice-5a.md | most fixed |
| 2026-12-29 | S98 slice 5a pass 2 | engineer, ux | stale-version | Should fix | Price and miles names an estimate of other places and refuses to save | fixed |
| 2026-12-29 | S98 slice 5a pass 2 | database, engineer | db-integrity | Should fix | Map label stays on earlier drivers when the first driver drove the rest | fixed |
| 2026-12-29 | S98 slice 5a pass 2 | ux, accessibility, wording | missing-state | Later | Reload without its reason, a failed split not spoken, a card’s wrong name | fixed |
| 2026-12-29 | S98 slice 5b | ux, accessibility | missing-state | Should fix | Estimate refusal, “places changed” and Reload are under the map | fixed |
| 2026-12-29 | S98 slice 5b | engineer | late-response | Should fix | Any refresh puts a moved map back to the whole route | fixed |
| 2026-12-29 | S98 slice 5b | ux | design-mismatch | Should fix | The picture’s own city names double ours in the light theme | fixed |
| 2026-12-29 | S98 slice 5b | engineer | missing-state | Should fix | A map opened in a background tab fails after 15 s and stays failed | fixed |
| 2026-12-29 | S98 slice 5b | ux, wording, engineer | design-mismatch | Should fix | First driver who stopped twice: miles in all beside the last stretch’s line | fixed |
| 2026-12-29 | S98 slice 5b | wording | wording | Should fix | A carrier’s name on the map is cut to its first word | fixed |
| 2026-12-29 | S98 slice 5b | engineer, database, ux, wording | missing-state | Should fix | “Press Estimate miles” beside a failed map or an estimate with no line, and no route credit then | fixed |
| 2026-12-29 | S98 slice 5b | tests | test-gap | Should fix | Origin-only correction and first driver stopping last untested in routeOf | fixed |
| 2026-12-29 | S98 slice 5b | architect | duplicated-rule | Later | Miles left worked out in two places; none in the dialog’s list without a price | fixed |
| 2026-12-29 | S98 slice 5b | ux | missing-state | Later | No loading state or Try again for the map | loading fixed; Try again open |
| 2026-12-29 | S98 slice 5b | accessibility | accessibility | Later | A failed map isn’t announced and can lose focus | fixed |
| 2026-12-29 | S98 slice 5b | tests | test-gap | Later | Staging list lacks the map service blocked | fixed |
| 2026-12-29 | S98 slice 5b | tests | test-gap | Later | An unreadable route is untested | fixed |
| 2026-12-29 | S98 slice 5b | security | security-boundary | Later | Map requests not held to OpenFreeMap’s host | fixed |
| 2026-12-29 | S98 slice 5b | architect | scope-value | Later | Last stretch read twice; route states in API and page | states fixed; second read open |
| 2026-12-29 | S98 slice 5b | architect | scope-value | Later | Own theme observer though next-themes is installed | fixed |
| 2026-12-29 | S98 slice 5b | privacy | privacy-scope | Later | Sheet line 226 says less than what OpenFreeMap sees | fixed |
| 2026-12-29 | S98 slice 5b | architect | wording | Later | The map’s credit lacks the sheet’s © | fixed |
| 2026-12-29 | S98 slice 5b (fix check) | engineer | missing-state | Should fix | A map that comes after its failure takes the message away and leaves an empty box | fixed |
| 2026-12-29 | S98 slice 5b (fix check) | tests | test-gap | Should fix | The demo’s calculate test failed after the miles left were added | fixed |
| 2026-12-29 | S98 slice 6 | security, ux, accessibility | design-mismatch | Should fix | Receipts open and download through raw links; Download replaces the page | fixed |
| 2026-12-29 | S98 slice 6 | engineer | stale-version | Should fix | A receipt is renamed when its cost’s kind changes, also in approvals | fixed |
| 2026-12-29 | S98 slice 6 | engineer | db-integrity | Should fix | A lost commit answer deletes a saved receipt’s file | fixed |
| 2026-12-29 | S98 slice 6 | ux, engineer, accessibility | missing-state | Should fix | Clear silently drops a chosen file | fixed |
| 2026-12-29 | S98 slice 6 | wording, privacy | wording | Should fix | Receipt hints name the wrong card and leave out bank numbers and broker papers | fixed |
| 2026-12-29 | S98 slice 6 | tests | test-gap | Should fix | Storage failures, Reopen, Not needed and limits untested | fixed |
| 2026-12-29 | S98 slice 6 | engineer | wording | Later | Two costs of one kind both have “receipt 1” | fixed |
| 2026-12-29 | S98 slice 6 | architect | duplicated-rule | Later | “Costs can change” written again (also 3a, 3b) | fixed |
| 2026-12-29 | S98 slice 6 | ux, accessibility | accessibility | Later | Closing an approval’s receipts closes the approval | fixed |
| 2026-12-29 | S98 slice 6 | accessibility | accessibility | Later | Receipts link’s label lacks the amount | fixed |
| 2026-12-29 | S98 slice 6 | wording | wording | Later | Removed-cost refusal and Clear description | fixed |
| 2026-12-29 | S98 slice 6 | security | design-mismatch | Later | Clear during a claim’s hold waits for linking; said in the area doc | fixed |
| 2026-12-29 | S98 slice 6 | tests | test-gap | Later | Administrator and older-API receipts untested (the lead’s page still is) | open |
| 2026-12-29 | S98 slice 6 | ux | scope-value | Later | Dialog closes after each receipt | open |
| 2026-12-29 | S98 slice 6 | accessibility | accessibility | Later | File button 36px high on phones | fixed |
| 2026-12-29 | S98 slice 6 | architect | duplicated-rule | Later | Hand-written PDF or photo checks; copied file response helper | open |
| 2026-12-29 | S98 slice 6 (fix check) | engineer, ux, accessibility | missing-state | Should fix | A refused download is said in a toast under the open dialog | fixed |
| 2026-12-29 | S98 slice 6 (fix check) | security, privacy | privacy-scope | Later | Saving from the document window is recorded as an open; said in the area doc | fixed |
| 2026-12-29 | S98 who agreed | privacy | missing-state | Should fix | Clear name was offered only after an approval, and never on a load marked Not needed | fixed |
| 2026-12-29 | S98 who agreed | tests | test-gap | Should fix | No web test that Edit amounts stops asking for a cleared name | fixed |
| 2026-12-29 | S98 who agreed | tests | test-gap | Should fix | No test of clearing a name only an earlier approval holds | fixed |
| 2026-12-29 | S98 who agreed | ux | missing-state | Later | Edit amounts didn’t say the name was cleared | fixed |
| 2026-12-29 | S98 who agreed | ux | design-mismatch | Later | Clear name’s Cancel didn’t go back to the approval | fixed |
| 2026-12-29 | S98 who agreed | architect | deploy-overlap | Later | The Monday rule was missing from the one-release note | fixed |
| 2026-12-29 | S98 who agreed | tests | test-gap | Later | Readers’ history was never checked for a clearing | fixed |

### Section 100 design, creating something opens in a window (Dec 30)

| Date | Change | Reviewer | Type | Severity | Finding | Outcome |
|---|---|---|---|---|---|---|
| 2026-12-30 | S100 design | architect | scope-value | Should fix | Window routes for all four forms; only New claim needs one | fixed |
| 2026-12-30 | S100 design | ux, accessibility | missing-state | Should fix | Refusal out of sight under a fixed footer | fixed |
| 2026-12-30 | S100 design | wording, ux | wording | Should fix | Two Cancels with opposite meanings | fixed |
| 2026-12-30 | S100 design | architect | missing-state | Should fix | New claim from a link has nowhere to close to | fixed |
| 2026-12-30 | S100 design | ux, architect | missing-state | Should fix | Back after saving reopens an empty form | fixed |
| 2026-12-30 | S100 design | ux, architect | missing-state | Should fix | Team lead address and amount field links missing | fixed |
| 2026-12-30 | S100 design | accessibility, architect | accessibility | Should fix | Focus on closing and on a new step | fixed |
| 2026-12-30 | S100 design | ux, wording | design-mismatch | Should fix | The last upload step lost its rows left out | fixed |
| 2026-12-30 | S100 design | ux, wording | missing-state | Should fix | Upload a different file replaces Cancel and clears choices | fixed |
| 2026-12-30 | S100 design | ux, judge | design-mismatch | Should fix | Links drawn as text; chat drawn open after filling in | fixed |
| 2026-12-30 | S100 design | architect | scope-value | Should fix | Three extra uploads moved by default | fixed |
| 2026-12-30 | S100 design | wording | wording | Later | Load failure text; import page names | fixed |
| 2026-12-30 | S100 design | accessibility | accessibility | Later | Small buttons on phones | fixed |
| 2026-12-30 | S100 slice 1 | engineer | stale-version | Should fix | Reload in a dialog over the window left the page unable to scroll | fixed |
| 2026-12-30 | S100 slice 1 | ux, accessibility, engineer | missing-state | Should fix | Reload’s warning out of sight when the change is found while typing | fixed |
| 2026-12-30 | S100 slice 1 | tests | test-gap | Should fix | The visual check no longer opened Edit amounts | fixed |
| 2026-12-30 | S100 slice 1 | accessibility, ux | accessibility | Later | Keep editing went to the top of a long form | fixed |
| 2026-12-30 | S100 slice 1 | ux | stale-version | Later | Closing an outdated window left the page behind old | fixed |
| 2026-12-30 | S100 slice 1 | tests | test-gap | Later | A missing amount’s button and its field could drift apart | fixed |
| 2026-12-30 | S100 slice 1 | architect | scope-value | Later | The old address, to delete once load recovery is on main | open |
| 2026-12-30 | S100 slice 1 | visual check | missing-state | Should fix | A second Esc closed any Dialog without an answer and locked the page (older) | fixed |
| 2026-12-30 | S100 slice 1 | visual check | test-gap | Should fix | The browser’s Leave site? question held the visual check | fixed |

| 2026-12-30 | S100 slices 2 and 4 | engineer | missing-state | Should fix | Closing the file picker with nothing chosen closed the window around it | fixed |
| 2026-12-30 | S100 slices 2 and 4 | engineer | missing-state | Should fix | Back while saving asked about changes that had just been saved | fixed |
| 2026-12-30 | S100 slices 2 and 4 | accessibility | accessibility | Should fix | A choice that re-checks the rows lost the focus | fixed |
| 2026-12-30 | S100 slices 2 and 4 | accessibility | accessibility | Should fix | A result that replaces Loading wasn’t announced | fixed |
| 2026-12-30 | S100 slices 2 and 4 | accessibility | accessibility | Should fix | Two small buttons under 40px on a phone | fixed |
| 2026-12-30 | S100 slices 2 and 4 | tests | test-gap | Should fix | The window’s later steps and its refusals weren’t opened by the visual check | fixed |
| 2026-12-30 | S100 slices 2 and 4 | tests, engineer, architect | missing-state | Should fix | An answer read in the browser no longer went through its schema | fixed |
| 2026-12-30 | S100 slices 2 and 4 | ux, engineer | missing-state | Later | Refreshing the page that holds an open window could take its result away | fixed |
| 2026-12-30 | S100 slices 2 and 4 | accessibility | accessibility | Later | The same refusal twice wasn’t said again | fixed |
| 2026-12-30 | S100 slices 2 and 4 | tests | test-gap | Later | A team lead’s and a team page’s way in weren’t opened | fixed |
| 2026-12-30 | S100 slices 2 and 4 | architect | scope-value | Later | Reading options with Try again is written in two windows | open |
| 2026-12-30 | S100 slices 2 and 4 | ux | design-mismatch | Later | The approved drop area is a button; dropping a file isn’t handled | open: the user’s choice |
| 2026-12-30 | S100 slice 3 | engineer, ux, accessibility | missing-state | Should fix | A question drawn in the window was hidden behind an open Co-driver | fixed |
| 2026-12-30 | S100 slice 3 | engineer, accessibility | missing-state | Should fix | IT’s Co-driver, the fallback on Insurance pages, covered the main button | fixed |
| 2026-12-30 | S100 slice 3 | engineer | stale-version | Should fix | Back after starting a claim showed the old list | fixed |
| 2026-12-30 | S100 slice 3 | architect | missing-state | Should fix | A list behind that can’t load took the window away | fixed |
| 2026-12-30 | S100 slice 3 | ux | design-mismatch | Should fix | The menu marked another page than the one behind the window | fixed |
| 2026-12-30 | S100 slice 3 | ux, accessibility | accessibility | Should fix | Two alert buttons small and squeezed on a phone (again) | fixed |
| 2026-12-30 | S100 slice 3 | ux | design-mismatch | Should fix | Fields of one row at different heights | fixed |
| 2026-12-30 | S100 slice 3 | accessibility | accessibility | Should fix | A handled or gone report wasn’t announced (again) | fixed |
| 2026-12-30 | S100 slice 3 | tests | test-gap | Should fix | Refusal, Back with typed text, handled and gone reports, and the page behind weren’t checked | fixed |
| 2026-12-30 | S100 slice 3 | architect | duplicated-rule | Later | The Discard question and the report id check were written twice | fixed |
| 2026-12-30 | S100 slice 3 | engineer, accessibility | accessibility | Later | Focus lost or misplaced after Cancel, Co-driver’s Close and two alert buttons | fixed |
| 2026-12-30 | S100 slices 2 and 4 | tests (pass 2) | test-gap | Should fix | Add existing dispatchers’ refusals weren’t tested | fixed || 2026-12-30 | S99 slice 7 | architect, engineer | scope-value | Should fix | S99-7-1 The People list was rebuilt on every render, on every tab | fixed (built once per answer; 500 people from 158 to 15 ms) |
| 2026-12-30 | S99 slice 7 | ux, engineer | missing-state | Should fix | S99-7-2 No email or number broke the page when a refresh lost what Google and RingCentral say | fixed (missingShown; seen in the demo with the answer lost and back) |
| 2026-12-30 | S99 slice 7 | database, ux, engineer | missing-state | Should fix | S99-7-3 An email kept open for someone showed as their Company email and hid Not recorded | fixed |
| 2026-12-30 | S99 slice 7 | tests | test-gap | Should fix | S99-7-4 Company listing where someone works and no account is had no test | fixed |
| 2026-12-30 | S99 slice 7 | engineer | missing-state | Later | S99-7-5 An open move with new accounts still says to ask the manager | fixed in slice 8 |
| 2026-12-30 | S99 slice 7 | wording | wording | Later | S99-7-6 Someone here with no MC shows only their position, not No MC yet | fixed |
| 2026-12-30 | S99 slice 7 | ux | scope-value | Later | S99-7-7 A row can match a search or company on an account it doesn’t show | fixed for a search; a company’s stay in Accounts |
| 2026-12-30 | S99 slice 7 | ux | design-mismatch | Later | S99-7-8 Phone rows differ from the approved cards, not in the sheet | fixed (in the sheet) |
| 2026-12-30 | S99 slice 7 | architect | duplicated-rule | Later | S99-7-9 The provider names and the company filter are written again in people-words.ts | fixed |
| 2026-12-30 | S99 slice 7 | tests | test-gap | Later | S99-7-10 The order of main, own, another company’s and shared is only partly tested | fixed |
| 2026-12-30 | S99 slice 7 | tests | test-gap | Later | S99-7-11 Search never by who else has it, and an extra number, are untested | fixed |
| 2026-12-30 | S99 slice 8 | engineer | missing-state | Should fix | S99-8-1 The People tab asked the manager for an account IT had made on an open move; recording it would make IT close it | fixed |
| 2026-12-30 | S99 slice 8 | ux | missing-state | Should fix | S99-8-2 A replaced number recorded as a company line still read In use | fixed |
| 2026-12-30 | S99 slice 8 | wording, ux, architect, engineer | wording | Should fix | S99-8-3 Check by hand said someone who left of someone still here | fixed |
| 2026-12-30 | S99 slice 8 | ux, engineer | missing-state | Should fix | S99-8-4 Turned off by IT, check it had no instruction and no end | fixed |
| 2026-12-30 | S99 slice 8 | accessibility | accessibility | Should fix | S99-8-5 Removal done badges spilled out at 390 | fixed |
| 2026-12-30 | S99 slice 8 | accessibility | accessibility | Should fix | S99-8-6 Compared with Google opened at Matching with its tab out of sight on a phone | fixed |
| 2026-12-30 | S99 slice 8 | privacy | wording | Should fix | S99-8-7 After their last day used an earlier holder’s date | fixed |
| 2026-12-30 | S99 slice 8 | engineer | wording | Should fix | S99-8-8 Last day is or was used the renderer’s time zone | fixed |
| 2026-12-30 | S99 slice 8 | privacy | privacy-scope | Should fix | S99-8-9 What is kept left out people turned off early | fixed |
| 2026-12-30 | S99 slice 8 | wording | wording | Should fix | S99-8-10 Tiles said Left of people still here | fixed |
| 2026-12-30 | S99 slice 8 | tests | test-gap | Should fix | S99-8-11 Staff sign-in, Google checks off, handed over and kept open untested | fixed |
| 2026-12-30 | S99 slice 8 | ux, engineer | missing-state | Later | S99-8-12 Replaced may be the one they really use, with no answer for it on the row | later: the user’s choice |
| 2026-12-30 | S99 slice 8 | architect | missing-state | Later | S99-8-13 A replaced number on a user with the holder’s staff email isn’t flagged | fixed |
| 2026-12-30 | S99 slice 8 | engineer | missing-state | Later | S99-8-14 A replaced number in two accounts has the wrong badge and link | fixed |
| 2026-12-30 | S99 slice 8 | architect | duplicated-rule | Later | S99-8-15 Open work and last day SQL written again | fixed |
| 2026-12-30 | S99 slice 8 | wording | wording | Later | S99-8-16 Remove’s window says Off, the register Turned off by IT | fixed |
| 2026-12-30 | S99 slice 8 | wording, accessibility | wording | Later | S99-8-17 List name, rules, descriptions and caption don’t follow the new cases | fixed |
| 2026-12-30 | S99 slice 8 | database | deploy-overlap | Later | S99-8-18 The sheet’s older page sentence is untrue | fixed |
| 2026-12-30 | S99 slice 8 | tests | test-gap | Later | S99-8-19 Two aside combinations untested | fixed for a leaver’s open removal; two holders later |
| 2026-12-30 | S99 slice 8 | architect | duplicated-rule | Later | S99-8-20 The demo copies the API’s lists and order | later: after the section |
| 2026-12-30 | S99 slice 8 | wording | wording | Should fix | S99-8-21 Matching rules said on again of an account never known to be off | fixed |
| 2026-12-30 | S99 slice 8 | tests | test-gap | Should fix | S99-8-22 A replaced email that is their own staff sign-in untested | fixed |
| 2026-12-30 | S99 slice 9 design | judge | missing-state | Should fix | S99-9-1 A mark was said to outlast an open setup or move, but the clean-up would have deleted it | fixed |
| 2026-12-30 | S99 slice 9 design | security, architect, database | db-integrity | Should fix | S99-9-2 An ended Google mark was only hidden and could come back; its fingerprint held no holder or main email | fixed |
| 2026-12-30 | S99 slice 9 design | database | db-integrity | Should fix | S99-9-3 RingCentral’s clean-up would delete marks of the new kind within the hour | fixed |
| 2026-12-30 | S99 slice 9 design | database | deploy-overlap | Should fix | S99-9-4 What an older web shows and the deploy order weren’t stated | fixed |
| 2026-12-30 | S99 slice 9 design | architect | duplicated-rule | Should fix | S99-9-5 Who writes the marks wasn’t said | fixed |
| 2026-12-30 | S99 slice 9 design | ux | design-mismatch | Should fix | S99-9-6 Not known any more was the row’s visible button | fixed |
| 2026-12-30 | S99 slice 9 design | ux | design-mismatch | Should fix | S99-9-7 A marked row lost its link to the compare page | fixed |
| 2026-12-30 | S99 slice 9 design | ux, accessibility, wording | missing-state | Should fix | S99-9-8 No saved line, focus rule or failure state | fixed |
| 2026-12-30 | S99 slice 9 design | ux | design-mismatch | Should fix | S99-9-9 The icon said not read and the badge said off, for an account read as on | fixed |
| 2026-12-30 | S99 slice 9 design | wording | wording | Should fix | S99-9-10 One mark worded three ways | fixed |
| 2026-12-30 | S99 slice 9 design | wording | wording | Should fix | S99-9-11 The window didn’t cover drivers calling, or say where the row stays | fixed |
| 2026-12-30 | S99 slice 9 design | wording | wording | Should fix | S99-9-12 The refusal didn’t say what to do next | fixed |
| 2026-12-30 | S99 slice 9 design | wording | wording | Should fix | S99-9-13 The compare pages’ help text became untrue | fixed |
| 2026-12-30 | S99 slice 9 design | ux | missing-state | Later | S99-9-14 A typed reason could be lost on closing | fixed |
| 2026-12-30 | S99 slice 9 design | accessibility, wording | accessibility | Later | S99-9-15 The window’s text wasn’t linked to it; "accounts marked as known" wasn’t true of every mark | fixed |
| 2026-12-30 | S99 slice 9 design | architect, database | db-integrity | Later | S99-9-16 Two RingCentral accounts, one shared window, a hash that fits the column, the other endings | fixed |
| 2026-12-30 | S99 slice 9 design | ux | missing-state | Later | S99-9-17 Nothing lists the marked replaced accounts | the user’s choice |
| 2026-12-30 | S99 slice 9 design | judge | design-mismatch | Later | S99-9-18 The phone window was drawn small, the sheet says full height | fixed |
| 2026-12-30 | S99 slice 9 design | judge | db-integrity | Later | S99-9-19 Google’s mark takes no lock today, the sheet said it does | fixed |
| 2026-12-30 | S99 slice 9 design | judge | wording | Later | S99-9-20 Approved screens still showed the old mark sentence and "differences" | fixed |
| 2026-12-30 | S99 slice 9 design | judge | wording | Later | S99-9-21 An email marked twice would count as 2 emails | fixed |
| 2026-12-30 | S99 slice 9 design | judge | design-mismatch | Later | S99-9-22 The last case on the states screen was cut off | fixed |

## Proposed checks

Proposed, not built: each waits for the user's word. Ordered by how many findings it would have caught.

1. **Built 2026-12-18, see Built checks.** ~~Masking corpus test (privacy-masking, 11 findings).~~ One fixture of fictional text holding every pattern the rules promise to mask: Latin and Cyrillic names with Russian and Kyrgyz case endings, names in brackets, short names that are also words, extensions after "ext", 4+ digit numbers, emails, codes, @usernames, group titles, VINs and plates. A test runs it through every masking function (`maskText`, `maskNumbered`, `maskForCoDriver`, `maskPlates`) and fails if any pattern survives or an everyday word is masked. Add with it a CI grep that only `modules/updates/claude.ts` talks to Anthropic, so no new Claude call skips the masked path. A new pattern found in review is added to the fixture, not to a rule.
2. **Built 2026-12-18, see Built checks.** ~~Concurrency and staleness helper (stale-version, db-integrity, refusal-order: 11 findings).~~ A test helper for any versioned mutation: send an old version (expect 409, nothing changed), send two first saves at once (expect one 200 and one 409, never 500), and a refusal case that checks nothing was spent (no code used, no Claude use counted). Plus a CI script that lists update DTOs with no `version` field, for the reviewer to confirm.
3. **Built 2026-12-18, see Built checks.** ~~Route and role inventory (role-scope, 5 findings).~~ An integration test boots the API, lists every route through Nest's DiscoveryService, and fails when one has neither `@Roles` nor `@Public` with a reason. It snapshots the role-to-route table, so a role gained or lost shows in the diff, and checks that the emergency administrator and View only get 403 on every write not in `EMERGENCY_WRITES`.
4. **Built 2026-12-18, see Built checks.** ~~Demo page check at 390px (design-mismatch, accessibility, missing-state, demo-gap: 10 findings).~~ A Playwright run on the live demo in CI that opens every page in the navigation for each role at 390, 1366 and 1920px and fails on sideways scrolling, a console error, a 404 from the demo router (a missing demo record), more than one primary button in a page header or card, or an input or icon button with no accessible name (axe-core). It also saves the screenshots the design gate asks for.
5. **Built 2026-12-18, see Built checks.** ~~Migration check script (migration-rollback, deploy-overlap: 4 findings).~~ Not built from it: a new alert kind known to every outbox sender (the deploy-overlap sheet covers it).

Additions from the panel's first two runs (Dec 18):
- **To check 2 (the API part built with it; the web dialog part is not):** a refusal's own writes survive. After a 409 that should record something (a stop, a used code), assert it was committed (S75 slice 1, S76 slice 3, S82 design). On the web, a dialog that loads once and saves a version keeps the typed text on a 409 (S75 slice 2, S76 slice 1, S81 slice 2).
- **To check 5:** built with it (see Built checks), except the previous release's label maps: the 409 test reads today's web only.
- **6. Built 2026-12-18, see Built checks.** ~~Label maps agree (wording, demo-gap: now 3 cases).~~
- **7. Each check script has fixtures (test-gap).** Every `scripts/check-*.mjs` ships a node:test suite with one failing fixture per rule, run in CI's quick job, so a rule whose pattern can't fire is seen (the "broken regexes in tests" findings; checks 5 and 6 review, items 1 and 2). check-migrations has one; check-styles and check-visual don't.
- **S90 design (Dec 22), with slice 1:** a table test over every entry in `JOBS` (its lock held, setup missing, switch off, service failing; a job without a row fails); every state and reason the API can send has words and advice; each job’s timer, late time and “every” words agree (missing-state, wording, duplicated-rule).

From S81 slice 5 (Dec 18):
- **To check 2:** each 4xx refusal of a Claude route asserts no co_driver_uses row, no claude_usage change, no pace bump and no Claude call (S75 slice 1, S76 slice 3, S82 design, S81 slice 5).
- **8. Draft output table (ai-output-trust: S80 design, S81 design, S81 slice 5 twice).** Every Claude draft route run with a mocked answer holding a bracket mark, a password, and (for group replies) account words, and must refuse each.
- **9. Focus after a self-removing button (accessibility: S76 slice 5, S82 design, S81 slice 5).** A web test helper that asserts document.activeElement isn't body after each button that unmounts itself in Co-driver and ticket components.
- **late-response** is now seen three times (S76 slice 4 twice, S81 slice 5): an async state write after await in a client component checks a "still the same" token.

From the masking corpus review (Dec 18):
- **To check 1:** a self-check that every letters-and-digits token and every known name in a secret case is covered by its secrets list, so a fixture can't list only the half that gets masked; and a spy in the Co-driver integration suites that the people and groups lists passed to the maskers aren't empty when names were seeded.
- **Duplicated masking regexes (duplicated-rule, now 2 cases):** a CI script that fails when the mark regex, the "ext" rule or the own-value whole-match appears in more than one file under apps/ (S81 slice 2, masking corpus).

From the check 2 review (Dec 18):
- **Refusal tests name their refusal (test-gap: Check 2, S81 slice 2, S76 slice 4).** `expectRefusalSpendsNothing` and `expectStaleVersion` take the expected message or reason code, so a refusal test can't pass on an earlier refusal.

From S81 slice 6 (Dec 19):
- **limit-accounting (S76 slice 2, S81 design, S81 slice 6):** a scan that fails when a controller method calling a Claude-backed service passes no AbortSignal.
- **To check 1 (privacy-masking):** every masker a Co-driver service calls is listed in the corpus MASKERS with what it promises; a staff question promises BASE + NAMES + OWN.
- **To check 8 (ai-output-trust, S81 slice 5 twice, S81 slice 6):** a help_messages row written from browser text is never a NOTE without a user or marked as Co-driver's.
- **missing-state:** a test that every value the help_tickets source CHECK allows appears in HELP_SOURCES, the DTO's IsIn, HELP_SOURCE_SQL and the web's HELP_SOURCE map.
- **demo-gap (S81 slice 2, S81 slice 6):** demo-records.test checks keys like staffGaps[].topic against the API's exported list.
- **To check 9 (accessibility):** add a visual-check rule that the selected tab is inside the viewport at 390.

From S83 slice 2 (Dec 19):
- **To check 9:** extend it to dialogs that close and refresh a table row (S76 slice 5, S82 design, S81 slice 5, S83 slice 2).
- **undoInside helper (test-gap: S83 slice 2; checks 5 and 6 undoTo rows).** `undoInside(db, name, fn)` rolls back, runs fn, re-runs the migrations in finally and asserts latestApplied === newestMigration; check:migrations fails on a bare undoTo in a spec that isn't the file's last test.
- **To duplicated masking regexes:** also flag Google's not-answering code list (TIMEOUT, NETWORK, HTTP_5XX, BAD_ANSWER, HTTP_429) written in more than one file (S81 slice 2, masking corpus, S83 slice 2).

Also seen twice, not yet worth a check: **wording** (one label map per status or kind, a CI script could flag the same enum value labelled differently in two maps) and **late-response** (a shared hook for panel requests that drops answers for a page that's gone).

Additions from the S84 design (Dec 18):
- **To check 2:** a lock-order test that runs each seat-changing route (Add seat, Change seat, seat request Done, the new removal seat route) beside completing a removal and fails on 40P01 or a 500 (S75 slice 1 ×2, S82 design, S84 design ×2).
- **To check 4 (visual):** open each dialog in the demo, do its action or Cancel, and fail when focus ends on `<body>` (S76 slice 5, S82 design, S84 design).
- **8. Status control (design-mismatch, 2 cases):** a web test that fails when a checklist Update dialog's status control isn't the Status Select (S82 design, S84 design).

From the S84 slice review (Dec 19):
- **Activity titles (wording, 2 cases):** a web test that collects every `event:` an API writes to a checklist's activity table and fails when that page's activityTitle has no branch for it (S71 B slice 3, S84 slice).
- **Live regions (accessibility, 3 cases):** a lint rule that fails on `role="status"` or `aria-live` inside a conditional render (S82 design, S84 design, S84 slice).
- **To check 4 (visual):** follow every in-page link as the current role and fail on a page that role's menu refuses (S82 design, S84 slice).
- **To "Refusal tests name their refusal":** a plain `.expect(4xx)` must assert its message too, so an earlier refusal can't make it pass (S81 slice 2, Check 2, S84 slice).
- **One employment-cycle fixture (missing-state, duplicated-rule):** notice → leave → rehire → leave today with no notice, run against every "this leaving" helper (leavingSince, endedSeats, seatChangesFor, notBack) (S84 design, S84 slice).

From the IT due past due fix (Dec 21):
- **Due-day parity (duplicated-rule):** a test that runs datedDueSql in PostgreSQL and removalDueDay in TypeScript over one fixture table (normal last day, remove now, a leaving recorded late, an evening Eastern createdAt) and fails when they differ; with a check: script that fails when a removal or leave due-day comparison ("dueOn" beside createdAt or removeNowAt in GREATEST or coalesce) appears outside it/due.ts (S80 design I-5, S82 design, S84 design ×2, S81 slices 2 and 5, S83 slice 2, IT due past due ×3).
- **To "Refusal tests name their refusal" (test-gap):** each new or changed ItService list filter needs an integration case that returns one row and leaves out a matching one, enforced by a test that lists the input.* filter keys and checks each is used in a spec (S81 slice 2, S76 slice 4, S83 slice 2, IT due past due).

From S86 design (Dec 21):
- **Seat-count parity (duplicated-rule):** one fixture (a leaver's open seat, mixed-case emails, a sign-in on two accounts) run through the register's used and the frees/takes rule, failing when they disagree (S84 design, S85 design, S86 design).
- **Lock-order helper (db-integrity):** two crossing seat changes at once (move A↔B, removal record vs request done), failing on a deadlock or a doubled count (S84 design, S84 slice, S86 design).
- **Older-body test per changed route (deploy-overlap):** post the previous version's body without the new optional field and expect the old behaviour (S81 design, S82 design, S84 design, S86 design).
- **Built-strings diff (design-mismatch):** list the titles, labels and buttons of the dialogs a design says it extends and flag any built string the screen changed (S82 design, S84 design, S86 design).
From the section 85 design review (Dec 21):
- **Phone key in one place (duplicated-rule):** a CI script that fails when a phone-key normalisation (digits only with a leading 1 dropped) appears outside onboarding/already-here.ts; accounts-register.ts:13 was the baseline and is gone (S87 slice 2), so it can start with none;
- **Tabs reachable at 390 (accessibility):** extend the visual check so every tab in a tab list is reachable without being clipped at 390px, and a badge's box never overlaps a button's;
- **One word per record kind (wording):** extend the label-map check to inline button and menu labels naming a register record kind ("Company mailbox" / "Company line");
- **Pre-filled dialogs keep the status (design-mismatch):** a checklist Update dialog opened pre-filled never preselects a status the step doesn't already have.

From the section 85 slice 1 review (Dec 21):
- **Versioned routes use the contract helpers (test-gap):** a unit test listing every versioned PATCH/PUT route that fails when its suite neither calls expectStaleVersion/expectOneOfTwoWins nor names it in contracts.ts's rest list;
- **Keys that remount (missing-state):** a check that fails when a page's key= on a component holding dialog or form state includes more than the version, unless a comment explains it;
- **Dates from the API (duplicated-rule):** a check that fails on day arithmetic (* DAY, 86_400_000) over an API timestamp in apps/web/src/features outside an allowlist (also the IT due past due rows);
- **Privacy assertions match whole values (test-gap):** an expectNoPersonalData(row, fixtures) helper matching full fixture values, and no bare /555/-style fragments.

From the section 85 slice 2 review (Dec 22):
- **Every line state worded (missing-state):** a table test over each line state, for setup, removal and leave, reachable, waiting, off and by hand; fails on an empty summary, "Checked" with nothing checked, or no account status;
- **Who holds a number, one fixture (duplicated-rule):** recorded, handed over, other company, company line and left, run through register(), accountOwners() and the removal line; fails when they disagree;
- **Focus through a busy header action (accessibility):** focus isn't on the body during and after an action that sets busy;
- **Staging case for every RingCentral fetch (test-gap):** a unit test listing the client's methods that fetch users or numbers; fails when one has no RINGCENTRAL_ONLY_EMAILS case.

From S86 slice 1 (Dec 22):
- **Visual check, text inside its box (accessibility):** fail at 390 when text extends past its own badge or card even if the page doesn't scroll, and open each tab (S85 design, S86 slice 1).
- **Demo records keep what they send (demo-gap, test-gap):** fail when a schema's .catch() drops a value the demo sent, and assert named optional fields by role (S81 slice 2, S81 slice 6, S86 slice 1, S93 slice 2).
- **Fields sent only to some roles (test-gap):** a table test listing every role that can open the route and whether it gets the field; build it if it repeats (S86 slice 1).
- The seat-count parity check from S86 design: built with slice 2 (load-boards.integration.spec.ts).
- **Dialogs at 390px (accessibility):** extend the "text inside its box" check to open dialogs, with one 45-character email in the demo, and fail when a dialog scrolls as well as its body (S85 design, S86 slices 1 and 2).
- **Compared pages (missing-state, 3 cases):** one table-driven test crossing register state, someone using the number, and RingCentral (none, enabled, disabled, second number), each cell naming its row kind or why there is none (S85 slice 2, slice 3, slice 3 fixes).
- **Emergency administrator’s buttons (role-scope, 2 cases):** a web test rendering each page as the emergency administrator that fails on a button whose route the guard refuses (S85 slice 2, slice 3).
- **To check 9:** also cancelling a dialog opened from a row’s menu, and links that remove themselves (S83 slice 2, S85 slice 3).

From System health findings 2 and 3 (Dec 22):
- **missing-state (S85 slice 2 twice, System health 2+3):** a table-driven API test that makes each job’s outside service fail, main company and MC, and asserts its System health line is Failing.
- **wording (S85 slice 1, System health 2+3):** a web test that every failure code the API can record has words in WHY and FAILURE_HELP, with advice true for jobs and messages.
- **Tables keyed by an email or number (privacy-scope):** a test that fails when such a table, with no member reference, isn’t on a list saying how Keeping records clears it (S85 slice 3, S87 design).
- **To "Who holds a number, one fixture":** add closed answers, company mailboxes, an open removal that lists the account or not, and closed accounts at another company; assert GET’s can-be-closed equals POST’s answer (S85 slices 2 and 3, S87 design).

From the section 88 design review (Dec 22, 2026), additions to checks above, not new ones:
- Lock-order helper: cross the removal's finish, a close request's finish and the new record route; fail on a deadlock or 500 (S84, S86, S88 design).
- Built-strings diff: also compare the refusal texts and status codes a sheet says it reuses (S82, S84, S86, S88 design). Also at 390px: a label the design draws on a phone must be on the built page (S93 slice 2).
- Focus after a row's button removes itself (S76 slice 5, S82, S84, S85, S88 design).
- Activity titles: every new event needs an `activityTitle` branch (S71 B slice 3, S84, S88 design).
- Masking corpus: a bare short extension from another company's account (S88 design).

From the claims bot files fix (Dec 22):
- **Raw UPDATE and DELETE answers (db-integrity, 4 cases: Forget devices, claim-bot, claim-intake, Not the same):** a lint rule or script that fails when the result of a raw query starting with UPDATE, DELETE or WITH … UPDATE is used without updatedRows, changedRows or a [rows, count] destructuring.

From IT dead links (Dec 22):
- **To check 4 (visual, accessibility: S86 slice 1, IT dead links):** at 390px, fail when a badge’s or button’s text is wider than its box, or text runs under a button; the page’s own overflow stays 0, so today’s check misses it.
- **To check 7:** fixtures for check-visual’s `probe` (404, refused, 500, no answer, signed out, a crash after the page began to answer), each with its expected answer; and for its `open` and `check` (visual check reliability, Dec 25): a page that hangs opened straight after a good one, one that crashes with no h1, one that answers only the second time, and the demo ending during the run.
- **Fields sent only to some roles (test-gap: S86 slice 1, IT dead links):** one table test of `canOpenMember` by role for every IT route that sends it.
- **Focus after a refused dialog:** extend the dialog focus checks: answer 409 and 404, remove the row, press Close, and fail if the focus is on the page body (S85 slices 1 and 3, S87 design, S87 slice 1).
- **Can-be-a-mailbox equals the save’s answer:** in "Who holds a number, one fixture", with and without an open removal (S87 slice 1).
- **One rule for a last day:** a script that fails when leftAt is formatted as a day outside leftDays without leftDateKnown, with today’s uses as the baseline (S87 slice 1).
- **Missing isn’t null:** render each changed page with its new optional fields removed, and fail when it states something the older API didn’t send (S86 design, S87 slice 1).

From the section 88 slice 1 code review (Dec 22, 2026):
- duplicated-rule (new): a script that fails on a kind-only EMAIL hand-over test (`handedOver(…, 'EMAIL')`, `usedBy` with only `kind`, in SQL or TypeScript) outside a short allowlist (seen in: S88 slice 1, items 4 and 6; same type in S84, S85, S86).
- demo-gap: build the proposed "Demo records keep what they send" (seen in: S81 slices 2 and 6, S86 slice 1; now S88 slice 1).
- db-integrity: build the proposed lock-order helper, crossing a close request's finish with the record route (seen in: S84, S86, S88 design; now S88 slice 1).
- accessibility: build the proposed "Focus after a row's button removes itself", the main email's button included (seen in: S76 slice 5, S82, S84, S85, S88 design; now S88 slice 1).
- test-gap: none new; the built route inventory catches item 14.

From the section 87 slice 2 code review (Dec 22, 2026):
- **To "Who holds a number, one fixture":** a removal that begins to list the value after it was recorded as closed, and one closed answer per place the register reads, kept when Keeping records deletes someone else (S87 slice 2).
- **One condition for a Google connection that is read (duplicated-rule):** a CI script that fails when "checksOn" on google_connections appears outside google-sources.ts and a short allowlist; READING_CONNECTION is the one to use (S87 slices 1 and 2, S88 slice 1).
- **Test helpers with an unused parameter (test-gap):** a lint rule for a spec helper whose parameter no call passes, such as close(…, kind) (S87 slices 1 and 2).

From the section 90 slice 1 code review (Dec 22, 2026):
- role-scope: extend the proposed “Emergency administrator’s buttons” test to links: every link on a page they can open must not be a 404 or refused (seen in: S85 slices 2 and 3; now S90 slice 1).
- test-gap: one table over `JOBS`, each with its “still going” case (lock, lease, 409 or in-process guard), seeded with an earlier good run and failing when a job has no case; build it with “each job’s outside service fails” (seen in: System health 2+3; now S90 slice 1).
- accessibility: a script that fails when an in-page `href="#…"` points to an id on an element that can’t take focus (seen in: S88 slice 1 and its fixes; now S90 slice 1).
- wording: snapshot every whole `stateLines` sentence per job and state (seen in: S85 slice 1, System health 2+3; now S90 slice 1).

From the section 92 design review (Dec 22):
- **Every way in closed (security-boundary, new):** a test gives an account a session, a trusted device, Google, Telegram, an unused Telegram connect link and an emailed code, secures it, and fails if any survives. A new sign-in or link table must be added to its list.
- refusal-order: extend `expectRefusalSpendsNothing` to every route that asks for an administrator's code (seen in: S75 slice 1, Check 2, S82 design; now S92 design).
- deploy-overlap: build the proposed "Missing isn’t null", with a Reset answer that has no password (seen in: S86 design, S87 slice 1; now S92 design).
- accessibility: build the two proposed focus checks (now also S92 design).

From the section 92 slice 1 review (Dec 23):
- **Old sign-in refused (security-boundary, new):** a table test that runs every change to your own sign-in, and every route using `lockAdministration`, with an older authVersion; it expects 401 and nothing changed (seen in: S92 design, S92 slice 1).
- limit-accounting: extend "Every way in closed": fail when an `attemptKey` kind keyed by a user is neither cleared by Secure account nor on a list saying why (seen in: S92 design, S92 slice 1).
- accessibility: build the focus check on cancelling a dialog opened from a row’s menu (seen in: S83 slice 2, S85 slice 3, S92 design, S92 slice 1); and fail when a button or button-like link in an Alert is under 40px at 390px.

From the section 88 slice 2 code review (Dec 23, 2026):
- missing-state: build "Compared pages", adding closed accounts of a leaver whose number or address is now someone else's (seen in: S85 slices 2 and 3; now S88 slice 2).
- role-scope: build "Emergency administrator's buttons"; this is its third case (seen in: S85 slices 2 and 3; now S88 slice 2).
- missing-state (new): a web test that each checklist page with a `google` or `rc` prop calls `router.refresh()` after a save and on Refresh (seen in: S88 slice 2; build it if it repeats).
- accessibility: "To check 4 (visual)" and "Focus after a refused dialog" again: open each dialog from a row's menu, press Cancel, then save, then answer 409; fail when the focus is on the page body, the save button is still on or closing asks to discard (now also: S99-9c-2, S99-9c-3).
- db-integrity: one table test of every clean-up after a read (Google main, Google MC, RingCentral) with checks off, key refused, connection removed and an open move: only the marks the sheet says end are deleted (S99-9-1, S99-9-3, S99-9c-1).
- test-gap: run the register's Google saves once for the main company and once for an MC (S99-5-11, S99-9c-5).
- accessibility: build "Focus after a row's button removes itself" and "Focus after a refused dialog", with the account request page (seen in: S76 slice 5, S82, S84, S85, S87, S88 slice 1; now S88 slice 2).
- missing-state (new): one table test for `requestOffers` over Google state, the choice, forwarding and refusal, one answer each (seen in: S88 slice 2, twice).

From the section 87 slice 3 review (Dec 23):
- missing-state and test-gap: extend the proposed "Who holds a number, one fixture" with a holder whose removal is open, finished and reversed, and two holders in each place (open setup, record, other company), checking heldBy for each (seen in: S85 slices 2 and 3, S87 design, S87 slices 1 and 2; now S87 slice 3).
- wording: extend the proposed "Built-strings diff" to list any sentence in register-words.ts, plural ones included, that the sheet doesn't have (seen in: S82, S84, S86, S88 design; now S87 slice 3).
- duplicated-rule (new): a script that fails when assignedRingCentralPhoneNumber and ringCentralNumber are picked by kind outside COLUMNS in account-closures.ts and a short allowlist (seen in: S87 slice 2; now S87 slice 3).
- stale-version: a table test over every route that takes `again`, sending it after the person replaced the password; each route states its answer, and Reset must refuse with nothing changed (seen in: S92 design, S92 slice 2).
- test-gap: use `expectRefusalSpendsNothing` for every 409 of the section 92 routes, comparing the password hash, what is left and the event count (seen in: S92 slice 1, S92 slice 2).
- deploy-overlap: one API test listing every capability flag GET security and Staff accounts send, failing when one the web reads is missing (seen in: S86 design, S87 slice 1, S92 design, S92 slice 2).
- accessibility: fail when a `tone="danger"` Dialog has an input but no `focusTitle`, with a short allowlist (seen in: S92 design, S92 slice 1, S92 slice 2).

- **From S89 design (proposed, not built):** a script that fails when a raw query on a table with a "connectionId" column (rc_*, google_*) has no "connectionId" in its WHERE, ON CONFLICT or INSERT columns, with an allowlist for whole-table maintenance (db-integrity; seen in S89 slice 1a (12 of 12 statements needed their own test), S75 slice 1 ×2, S83 slice 2, S89 design). check:migrations failing when a migration drops or replaces a unique constraint that an ON CONFLICT target in dev's code names (deploy-overlap; S81, S82, S84, S86, S89 designs). The route-roles inventory failing when an EMERGENCY_EXACT pattern matches a route whose service has no emergency test (role-scope; S75 slices 1–2, S85 slices 2–3, S89 design).
- missing-state: one table test over the words of every lock state (kind, ended, codes ended first, own account, alert or card), failing when "Nobody got in" shows while a lock after wrong codes is on the page (seen in: S92 design, S92 slice 3).
- missing-state: a test listing every Needs you row key as sent to the plan or never sent; a new key fails until it is listed, and canPlan reads the same list (seen in: S90 slice 2, S92 slice 3).
- accessibility: To check 9: fail also when focus lands on an element with no text or name after a control goes (seen in: S92 design, S92 slice 1, S92 slice 3).
- **From S89 slice 1b (proposed, not built):** the in-page link script also fails on an id a page shares with the shell (S88 slice 1, S90 slice 1, now here); a danger Dialog with an input and no `focusTitle` (S92 design and slices 1–2, now here); focus after a dialog cancelled from a row’s menu and after a busy button (S83 slice 2, S85 slices 2–3, S92, now here); and a table of test step by code checking that the words and the guide’s step agree (S85 slice 1, S90 slice 2, now here).

From the section 93 design review (Dec 23):
- accessibility: build the already proposed “Focus after a row’s button removes itself”, with Try again (S76 slice 5, S82, S84, S85, S87, S88, S93 design).
- missing-state/wording: extend “every failure code has words” to skip codes, each marked counts or doesn’t (S85 slice 1, System health 2+3, S90 slice 2, S93 design).
- missing-state: a table test of the System health banner over job state × not delivered, stuck, waiting and reached nobody: no empty title, and never “No undelivered” above a red row (S90 design, S93 design, S93 slice 2, with Telegram set up or not).

From the section 93 slice 1 code review (Dec 23)
- wording: extend "every failure code has words": render each code once from a failing job and once from an old message while every job is Working, and compare with a reviewed snapshot (S85 slice 1, System health 2+3, S90 slice 2, S93 design, S93 slice 1).
- test-gap: extend the proposed expectNoPersonalData helper to captured logger calls, matching whole fixture values and failing when a value was never used in the test (S93 slice 1).
- test-gap: one table test running every NEVER_RETRY email code through each of the three outboxes, expecting one attempt and FAILED (S93 slice 1).
- missing-state: a table test for each outbox with a staff recipient, failure code × account on or off now: the count, turnedOff and canRetry agree (S93 slice 2; written for the staff outbox).

From the section 89 slice 1c code review (Dec 23)
- wording: a table test over refusal code (RC_TOKEN_400, RC_TOKEN_401, KEY_UNREADABLE) and place (alert, dialog description, secret hint, Overview row), each stating what must be entered; extends "every failure code has words" (S85 slice 1, System health 2+3, S90 slice 2, S93 design and slice 1, S89 slice 1c). The alert and hint are covered since 1c.
- accessibility: extend the proposed focus checks: after a refused save with no field, focus is on the message, not body (S83 slice 2, S85 slices 2–3, S92, S89 slices 1b and 1c).
- test-gap: fake outside services record the credentials they receive, and every add or replace test asserts the exact values sent (S89 slices 1b and 1c).

From RingCentral without a main account (Dec 24):
- **test-gap:** one shared test helper for MC Google connections that throws when the domain is the suite’s GOOGLE_WORKSPACE_DOMAIN, so a fixture can’t hold a state the service refuses.
- **deploy-overlap:** a script that lists the API paths the web on dev and main reads, and fails when a branch removes one its sheet’s “During the deploy” doesn’t name (S89 slice 2b, S92 slice 4).

From the S95 design (Dec 24):
- **duplicated-rule:** the proposed script that fails on kind-only EMAIL hand-over tests also covers RINGCENTRAL (S84, S85, S86, S88 slice 1, S95 design).
- **db-integrity:** one test over each recorded field (email, number): correct the value and expect the row open with the main record kept (S88 design, S95 design).
- **missing-state:** one test that Undo leaving and Cancel notice handle every removal event that records work (S88 design, S95 design).
- **accessibility:** build "Focus after a row's button removes itself", with a dialog opened from the window (now also S95 design).
From the S95 slice 2 review (Dec 24):
- **deploy-overlap:** "Missing isn't null", now also S95 slice 2 (also S86 design, S87 slice 1, S92 design and slice 4, S94 design and slice 2): render each changed page with its new optional fields removed.
- **db-integrity:** extend the proposed recorded-field test: correct it, reformat it, then cancel the removal (S88 design, S95 design, S95 slice 2).
- **refusal-order:** the stale-version helper also sends an old version after the row has left its list, expecting 409 RELOAD (S75 slice 1, S76 slice 3, S81 slice 5, S95 slice 2).

From the full review's fixes 1–3 (Dec 25):
- **privacy-masking:** a test that lists every person-name column in the test database, and the name keys of the jsonb fields, and fails unless each is in knownNames or on a short reviewed list with a reason (S76 slices 2, 4 and 5, this review).
- **wording:** a web test that fails on absolute promises in Claude and Co-driver copy (“No names”, “names left out”, “Nothing about a person”), except on a reviewed list (AIC-1, this review).

From the S96 design (Dec 25):
- **missing-state / security-boundary:** one table test over every write to `claim_chats` (message, rename, bot out and back, upgrade with and without a record, Yes, No, Not the same, Edit): none turns a group on without a person’s decision. Built with S96 slice 1.
- **deploy-overlap:** "Missing isn’t null", now also S96 design: the older web reads an empty purpose as "tick the box".
- **accessibility:** build "Focus after a self-removing button" (now also S96 design).

From the S97 design (Dec 28):
- **security-boundary:** an API test that lists the tables named like session, challenge, token, code or link, and fails unless restore:prepare clears each one or names it as kept (also S92 slice 1).
- **missing-state:** the proposed refusal-code table test also covers the jobs’ failure codes, and RESTORED on every page that shows a message’s state.
- **migration-rollback:** run restore:prepare twice on a schema walked back with undoTo.

From the S98 design (Dec 28):
- **scope-value (amounts), with its slice 3:** a table test runs the one check over every payer, delivered or not, one or two recovery drivers, and each broker choice.
- **role-scope:** every load recovery GET as the emergency administrator answers 403 (also S75 slices 1 and 2).
- **deploy-overlap:** build the waiting rule that a sender claims only kinds it knows (sheets/deploy-overlap.md).
- **accessibility:** check 9 also covers header buttons that change the state (also S94, S95 slice 1).
- **privacy-scope:** a typed list of every group purpose saying whether keyword reading may read it, so a new purpose fails typecheck until answered.

From the S98 design, full pass (Dec 28):
- **privacy-scope:** the list above also answers IT help and claims reading for every group purpose, with a test that fails until a new purpose is listed (second finding of this kind on S98).
- **privacy-masking:** a test listing every column that holds a person's name against knownNames' sources and an exempt list, as KNOWN_REFERENCES does for Keeping records (also S76 slices 2 and 4).
- **wording:** a script that compares each quoted line in a sheet's "Refused, and why" and "Messages" with the screens' source, and fails on a near match that differs (also S98 pass 2).
- **missing-state:** a script that lists every button and menu label in a section's screens with no drawn dialog or page, and every state in the sheet's table with no screen (also S98 pass 1, twice).
- **test-gap:** a script that checks names in pages*.cjs, demo records and tests against a short list of English words (also S76 slice 2).
From the S95 slice 3 review (Dec 28):
- **late-response:** in the visual check, from an open window follow a link to a full page, press Back, then close: the breadcrumbs say IT tasks and the focus is on the row (S76 slice 4, S81 slice 5, S89 slices 2a and 2b, S95 slice 3).
- **missing-state:** a web test that every folder whose layout has a parallel slot has its own error.tsx; built for it/tasks with S95 slice 3.
- **design-mismatch:** the visual check scrolls IT tasks, opens a task and a dialog, and the sidebar and top bar are still at the top (S95 slices 2 and 3).
- **stale-version:** every 409 that says Reload has a Reload button on its page (S92 design and slice 4, S95 slices 1 and 3).

From S98 slice 1a (Dec 28):
- **accessibility:** four proposed checks were met again: a Dialog with an input and no focusTitle; focus after cancelling a dialog opened from a menu; controls under 40px at 390px; `empty:hidden` on a live region.
- **stale-version:** every 409 that says Reload has a Reload button (also S92, S95 slices 1, 3 and 5).
- **privacy-masking:** every name shape a DTO accepts, periods included, comes out of knownNames whole (also S98 design, full pass).
- **test-gap:** the API test run fails when a suite leaves rows in users.
- **duplicated-rule:** one table of good and bad form values run through both formProblems and the DTO; build it before slice 2a adds fields.

From S102 slice 2 (Dec 31):

- **deploy-overlap:** release:list also matches a bold "**Deploy:**" note, with a fixture test (S102-D-14, S102-V-4, S102-B-2).
- **privacy-scope:** every field of Edit details is marked shown or hidden for viewers; a change of only hidden ones gives no step, and an unmarked new field fails (S102-V-1, S102-B-1).
- **duplicated-rule:** a web test compares each OWN list in view-grants.ts with the API's view-access.ts (S102-7, S102-B-6).

From S98 slice 1b (Dec 29):
- **deploy-overlap:** a script that fails when an added docs line says “same deploy” or “must not reach production” and release:list wouldn't print it (also S94 design and S97 slice 1).
- **missing-state:** one test over every outbox that a row given up while being claimed has the same follow-up as one that fails its fifth try.
- **test-gap, privacy-scope:** the list of every group purpose (S98 design) also answers what a tap and a captioned command do there.

From S98 slice 2b (Dec 29):
- **accessibility:** the focus check on cancelling a dialog opened from a menu also follows a dialog that opens another (also S98 slices 1a and 2a, S83 slice 2, S85 slice 3, S92).
- **test-gap:** for each controller, every changing route in route-roles.json appears in its suite’s 403 and older-version tables (also S98 slice 2a).
- **wording, duplicated-rule:** form-values.json also holds the expected sentence for each bad value, checked on the page and the API (also S98 slices 1a and 2a).
- **stale-version:** `isStale` accepts only the “changed since you opened it” refusal, with a test that other 409s keep Save (also S98 slice 1a, S92, S95 slices 1, 3 and 5).

From S98 slice 3a (Dec 29):
- **test-gap:** fail when a load recovery DTO field, nested ones included, has no row in form-values.json or a short allowlist (also S98 slice 2a, twice).
- **privacy-scope:** every free-text Why or note field in Load recovery has the “No medical details” hint (also S98 slice 2b).
- **duplicated-rule:** one table test over every route that changes pay, miles, price or the broker’s answer: no saved choice has a zero amount after it; built with the fixes, add a new route to it.
- **wording:** the proposed expected sentence in form-values.json also catches the miles message that drifted (also S98 slices 1a, 2a and 2b).

From S98 slice 5a (Dec 29):
- **late-response:** build the proposed hook that returns the input it answered, with a test that an answer for other input is never used (S76 slice 4, S81 slice 5, S89 slices 2a and 2b, S98 slice 2a).
- **limit-accounting:** every limited route’s 429 and “not set up” refusals go through `expectRefusalSpendsNothing` (S76 slice 2, S98 slice 4).
- **accessibility:** build “Focus after a row’s button removes itself” (S81 slice 5, S98 slice 3a).
- **test-gap:** a stand-in for an outside service records the whole request, and one shared test covers redirects, the key and the exact parameters (new; build it if it repeats).

From S98 slice 4 (Dec 29):
- **test-gap, privacy-scope:** build "Fields sent only to some roles" (above): role by route, list and detail, with the exact keys each gets (third time).
- **deploy-overlap:** the "same deploy" script (below) again; it wouldn't catch a staging list that contradicts the rule.
- **missing-state:** built with the fixes: features/users/roles.test.ts, every role in the API's list is offered in Staff accounts.

From S98 slice 3b (Dec 29):
- **test-gap:** build the proposed check that fails when a load recovery DTO field has no row in form-values.json (S98 slices 2a, 3a, 3b).
- **test-gap:** build the proposed table putting every changing route in its suite’s older-version test (S98 slices 2a, 2b, 3b: Reopen).
- **duplicated-rule:** for every amounts fixture, pay less “taken off” plus “added” in copyText equals what the driver gets (S98 slices 3a, 3b).
- **accessibility:** a script that fails on role="status" with empty:hidden, if it repeats (S98 slice 3b).

From S98 slice 2a (Dec 29):
- **accessibility:** build the focus check on cancelling a dialog opened from a row’s menu (also S83 slice 2, S85 slice 3, S92 design, S92 slice 1, S98 slice 1a).
- **test-gap:** `expectStaleVersion` also requires the “changed since you opened it” words, so a 409 for the status can’t pass as a stale version (extends built check 2).
- **test-gap:** a test that lists every free-text DTO field and fails when one lacks `@NoSsn`, with an allowlist (also S98 slice 1a).
- **role-scope:** check:branch’s quick checks fail when a controller gains a route that route-roles.json lacks, so it shows before the review (also S95 slice 2).
- **late-response:** a hook that asks while someone types returns the input it answered, with a test that an answer for other input is never shown or sent (also S76 slice 4, S81 slice 5, S89 slices 2a and 2b).
- **duplicated-rule:** the table of good and bad form values proposed in slice 1a is built (docs/load-recovery/form-values.json); add tick cases, run by both the page’s and the API’s checks.

From S100 slices 2 to 4 (Dec 30):
- **accessibility:** the visual check measures small buttons inside open windows at 390px, not only on pages (S100 slices 2, 3 and 4).
- **accessibility:** an `Alert` that replaces Loading or takes a form’s place without a `role` fails a script check (S100 slices 2 and 3).

From S100 design (Dec 30):
- **missing-state:** extend the proposed "expect its answer in view" check: at 390px and 1366x768 a refused press in each form window shows its reason on screen (S95 slices 3 and 4, S98 slice 5b).
- **accessibility:** extend the proposed window check: open each form from a link with a query and from a menu, close it, and expect the focus on the opener (S95 slice 3, S98 slices 1a and 2a).

Additions from section 102's design (Dec 31):
- role-scope, security-boundary: extend the built route and role inventory so route-roles.json lists any access marker besides `@Roles`, and each marked route is tried with and without it (seen in: S75 slice 1, S75 slice 3, S102-D-3).
- duplicated-rule: one table test over every role, tick on and off, that `state()` and `securityOverview` agree on two-step, and that the recovery-manager rule agrees with its SQL (seen in: due-day parity, S86 design seat-count parity, S102-D-1 and D-4).
- accessibility: the live-region lint rule already proposed would also cover D-8 once built (seen in: S82 design, S84 design, S84 slice, S102-D-8).

## Built checks

- **1. Masking corpus (built 2026-12-18, the user's word).** `apps/api/test/masking-corpus.ts` holds fictional text with every pattern the rules promise to mask (25 kinds, 34 cases: emails, phones, long numbers, codes, VINs, extensions after "ext", @usernames, group titles, Latin and Cyrillic names with Russian and Kyrgyz case endings, -ия/-ья stems, vowel endings, brackets, short and everyday-word names, the person's own names, numbers and emails, plates, a claim's parties and numbers) and 9 cases of everyday words that must reach Claude as written. `masking-corpus.spec.ts` runs it through `maskText`, `maskForCoDriver`, `maskStepText` (Co-driver step questions, taken out of co-driver.ts for this), `maskNumbered`, `maskPlates` and claims' `Marks.mask`; each function is held only to the patterns its use promises, the rest listed as not promised. Known gaps are in its KNOWN_GAPS list, a ratchet: a gap that gets fixed fails the test until its line is removed. `anthropic-boundary.spec.ts` fails when anything but updates/claude.ts imports the Anthropic SDK, when Anthropic's address or key is named outside the listed files, or when a module not on its list uses ClaudeClient. Both run in CI's API tests. First run: two gaps fixed (the spoken dative Нурие of an -ия name; a Kyrgyz plate 01KG 123ABC, found in review), four left open (rows above: May as a name (Max-style short names were fixed after), Line/Linen over-masked, a plate in four spaced groups, a Kyrgyz plate after bare номер). A new pattern found in review is added to the corpus, not to a rule.
- **3. Route and role inventory (built 2026-12-18, the user's word).** `apps/api/test/route-roles.integration.spec.ts`, in CI's API integration shards. It boots the real AppModule and lists every route through Nest's DiscoveryService (495 routes, 321 of them changes, on dev). It fails when a route has neither `@Roles` (handler or class) nor `@Public()`, and when a public route isn't in the test's commented PUBLIC_ROUTES or PUBLIC_PREFIXES (the applicant and driver controllers). `docs/workflow/route-roles.json` is the role → routes snapshot plus EMERGENCY_ALLOWED, the administrator writes the guard still lets the emergency administrator send; a role gained or lost, or a write newly let through, shows in its diff (rewrite it with `UPDATE_ROUTE_ROLES=1 npm run test:api -- route-roles.integration`). It sends every change outside View only's own sign-in (`auth/`) as View only, and every change outside EMERGENCY_ALLOWED as the emergency administrator, with an empty body and made-up ids, and expects 403 (the guard answers before validation), with controls that the same sessions get past the guard where allowed. KNOWN_PROBLEMS in the test is a ratchet; empty when built. First run found three writes the emergency administrator could reach through the file-link pattern (fixed with the check); POST it/guides/check, reached through `/check$` and refused only in its service, was fixed after (the file checks are named). Not covered: object-level scope (whose record, which MC, a switch being on) and refusals made in services, which the security reviewer still checks.

- **4. Visual check (built 2026-12-18, the user's word; out of CI since Dec 25, 2026, the user's decision: too slow on GitHub's smaller machines for a private repository).** `npm run check:visual` (scripts/check-visual.mjs), run on a session's own computer when pages changed, and on staging after each merge to dev. It opens every menu page of every role in the live demo, and one page of each kind they link to (plus a short list of pages only a tab reaches), at 1366 and 390px, one tab per processor up to 4 (about 3 minutes, 280 page loads; staging about 14). It fails on a new sideways scroll, browser error, read with no demo record, second main button in a header or card, or control with no accessible name. Known problems are in docs/workflow/visual-baseline.json, a ratchet like the style check. First baseline (10 known problems, all real on dev): IT guides › Help requests scrolls sideways at 390; the Documents page and an application page throw because the demo lacks their records; claim photo previews have no demo record; IT tasks' Possible requests card has two main buttons. Not covered yet: dialogs and panels, contrast, 1920. The page reviewers still look at those. Since Dec 22, 2026 it also fails on dead links: a 404, or Access denied for a role that is shown the link. Each role is asked about one link of every kind its pages show, and each record is asked for once (up to 30 of a kind on staging); it stops if it no longer recognises a dead page. Since Dec 25, 2026: the demo runs with Turbopack for the check only (`DEMO_FOR_CHECK=1`; the live demo keeps webpack, and so does the check in a worktree whose node_modules is a link), because webpack filled a small machine's memory and restarted in mid-run, so links gave no answer (GitHub's 2 processors and 8 GB, Dec 24); here a full run went from over 8 minutes to about 3. A page that never opens is now a problem (before, the browser's own error page counted as fine); a link with no answer or a server error is asked for once more, alone and with 90 seconds, before it counts; and each run takes its own free port, so two sessions can run it on one computer. It talks to the browser over a pipe: in long runs the WebSocket it used dropped by itself, and the check then waited forever. The log says the machine's size, each stage's time, restarts and links asked again.
- **5. Migration check (built 2026-12-18, the user's word).** `npm run check:migrations` (scripts/check-migrations.mjs), a step in CI's quick job after a shallow fetch of dev. Every migration not in docs/workflow/migration-baseline.json (the 125 that existed; the list never grows) must: have a timestamp no other migration uses, above dev's newest when it is new on the branch; agree in file and class name; not drop, rename, retype, set NOT NULL or add a NOT NULL column with no default in `up` (ALTER TYPE … ADD VALUE is fine) without a `// migration-check: <why>` comment a reviewer confirms; refuse (RAISE EXCEPTION or throw new, never in a comment) in `down` before the first statement that loses data, or carry the same comment; and be named, in a string, by an API test that calls `undoTo`. Its own fixtures (scripts/check-migrations.test.mjs, 11 cases, each shown to fail when its rule is removed) run first in CI. `--all` also reports the baselined ones (30 problems, see the rows of Dec 18). With it, `apps/web/src/lib/conflict-reasons.test.ts` lists every 409 reason code the API sends (a new one fails until the pages calling it are checked) and fails a web file that handles a 409 and calls a module sending codes without reading `error.reason?.code`, unless its REVIEWED list says why that's right (8 files today: they show the server's words, or their route's 409 has no code). Not covered: paths built from variables, the previous release's web, new alert kinds.
- **6. Label maps agree (built 2026-12-18, the user's word).** `apps/web/src/lib/label-maps.test.ts` reads every object in the web, the demo and the API whose keys are enum values and whose values are words (about 450), and compares two maps when they share 3+ values and agree on at least half: one family. A value they label differently fails unless the test's commented KNOWN list has it; an entry no longer seen fails too. An added entry doesn't fail, so reviewers check every line added to KNOWN. First run: the demo's SIGN_IN (fixed) and 35 known differences, some as meant (short forms, role names), the open and later ones in the rows of Dec 18. Not covered: labels written inline in pages and sentences, and maps that disagree on most values.

- **2. Versions, concurrency and refusals (built 2026-12-18, the user's word).** `apps/api/test/contracts.ts`: `expectStaleVersion` (an older version answers 409 and changes nothing), `expectOneOfTwoWins` (two first saves at once: one success and one 409, never 500, one row), `expectRefusalSpendsNothing` (no code, Claude use, rate-limit or written row spent) and `expectRefusalKeeps` (a refusal's own record, such as a stop, is committed with its 409). Applied as `contract:` tests in the IT guides, Co-driver, MC Google connections, claims workflow, offboarding (IT checklist steps, IT targets), help requests and leave-corrections suites: about 25 of the 166 versioned mutations; the file lists the rest. Known bugs it finds go in `KNOWN_CONTRACT_FAILURES` (a ratchet: `it.failing` until fixed) with an open row here; empty at the start. `apps/api/test/versionless-updates.spec.ts` (unit tests, every commit) lists PATCH/PUT routes whose body has no `version` against `versionless-updates.json`, each with a reason (4 today: MFA policy, applicant update switches, alert routes, staff accounts); a new one fails until a reviewer adds it, and the list only shrinks. First run found one bug: a stale Replace key spent the administrator's authenticator code before its 409 (fixed on the same branch). The reviewers still look at versioned routes the contracts don't cover, and at the web keeping typed text on a 409.

## Later list

Items a review marked Later. Each leaves the list when built or dropped.

| Date | Change | Item | Type |
|---|---|---|---|
| 2026-12-17 | S81 design | Store 2-step and last sign-in with the directory read instead of a Check now button | scope-value |
| 2026-12-18 | S81 slice 2 | One mark rule (MASK_KINDS) for the API, the web and Co-driver; SaveGuide beside GuideDialog | duplicated-rule |
| 2026-12-18 | S82 design | Slice 3 as a warning only; drop Undo; a menu count for stops waiting | scope-value |
| 2026-12-18 | S84 design | Refuse step notes that look like a password ("password/pw/pass:" and a token) so none reaches Co-driver | privacy-scope |
| 2026-12-18 | S84 design | Per-seat ticks inside Update instead of buttons, if IT finds N dialogs slow | scope-value |
| 2026-12-18 | Check 2 | Staff account edits (PATCH /api/users/:id) take no version: two administrators editing one account at once, last writer wins per field | stale-version |
| 2026-12-18 | Check 2 | Scanner: an optional `version?` needs its service guard listed; print versioned routes (PATCH, PUT, POST) no `contract(` names, replacing the hand lists | test-gap |
| 2026-12-18 | Check 2 | Co-driver note: read the ticket version before the rate limit | refusal-order |
| 2026-12-18 | IT board Done cap | Draw the Done cap (10 + Show N more) on ItBoardDoneScreen and ItBoardPhoneScreen | design-mismatch |
| 2026-12-18 | IT board Done cap | One ShowMore component for the board, Needs you and the morning plan | scope-value |
| 2026-12-18 | IT board Done cap | splitColumn helper and board-columns.test.ts for the Done split | test-gap |
| 2026-12-19 | S83 slice 2 | Guard Test connection's pass by the group it tested (main and MC) | db-integrity |
| 2026-12-19 | S83 slice 2 | Compare: record a shared email's Add on the due holder, not holders[0] | missing-state |
| 2026-12-19 | S83 slice 2 | One helper for the Manager test step; the web reads the API's passed instead of OWN_STEPS/UNANSWERED | duplicated-rule |
| 2026-12-19 | S83 slice 2 | One google action log for presses with no checklist; accountForDomain instead of x@domain in groupAccounts | scope-value |
| 2026-12-19 | S83 slice 2 | compareGroup: limit before rebuilding the comparison; allowed() after GROUP_OFF | refusal-order |
| 2026-12-19 | S83 slice 2 | Tests: MC MANAGE_GROUP timeout, compareGroup as the emergency administrator, GOOGLE_ACTION titles, Compare Remove of a group Manager | test-gap |
| 2026-12-19 | S83 slice 2 | Compare dialog: Close instead of the main button after a refusal retrying won't fix | missing-state |
| 2026-12-19 | S83 slice 2 | Compare Add/Remove: 40px on phones; name the buttons with the email | accessibility |
| 2026-12-19 | S83 slice 2 | possessive() for MC names in History and Compare; whose(row) in the dialog title and toast; "couldn't be recorded" | wording |
| 2026-12-19 | S83 slice 2 | dispatch_events CHECK: NOT VALID + VALIDATE next time | migration-rollback |
| 2026-12-21 | IT due past due | A demo removal recorded after its last day (dueDay later than dueOn) | demo-gap |
| 2026-12-21 | IT due past due | Removal page reads overdue from the API instead of comparing with the browser's date | duplicated-rule |
| 2026-12-21 | IT due past due | An evening-Eastern createdAt test pinning the list's and the removal page's dueDay | test-gap |
| 2026-12-21 | S85 design | Draw the expiring-JWT reminder and Not known any more; phone button names; StatCard label vs arrow on phones (Google too) | missing-state |
| 2026-12-21 | S85 design | Hourly read vs read on demand; Mark as known in A or later (left to the user) | scope-value |
| 2026-12-22 | S86 slice 1 | Over worked out in the web and in counts.overPaid: one function with slice 2's seatLine | duplicated-rule |
| 2026-12-22 | Register states | Retire the old values of moves finished before Dec 22 (count on production first), then drop movedAway | scope-value |
| 2026-12-22 | System health 2+3 | A video given up after its last try turns the job green; decide with finding 6 | missing-state |
| 2026-12-22 | System health 2+3 | A transfer Google no longer knows: FAILED after a lasting 404 (the user decides), cancelled follow-ups not checked | missing-state |
| 2026-12-22 | S88 design | Long addresses don't break in dialog titles (shared Dialog) | accessibility |
| 2026-12-22 | S88 design | Co-driver's ownValues skips bare extensions inside companyAccounts | privacy-masking |
| 2026-12-23 | S88 slice 2 | View only never gets keptBy; alerts from the file import; the hourly limit on the request route; old finished removals in the register: untested | test-gap |
| 2026-12-23 | S88 slice 2 | “Kept for” from sharing without a hand-over never ends while that person works here | missing-state |
| 2026-12-23 | S88 slice 2 | keptAccounts repeats the “record counts” rule in SQL, and runs once per kept email | duplicated-rule |
| 2026-12-23 | S88 slice 2 | removalOnNotice and correctRemoval are two copies; closing and splitting an account is written in three modules | duplicated-rule |
| 2026-12-23 | S88 slice 2 | A late removal names whoever recorded the notice, even if deactivated | role-scope |
| 2026-12-23 | S88 slice 2 | If the group test lapses between page load and press, the row says nothing after a reload | missing-state |
| 2026-12-23 | S88 slice 2 | Focus lost if the whole request finishes or is cancelled behind an open Google dialog | accessibility |
| 2026-12-22 | S92 design | Limit how often one account can be unlocked in an hour | security-boundary |
| 2026-12-22 | S92 design | Record Telegram connected and disconnected in the security history | privacy-scope |
| 2026-12-24 | S94 design | Add "check what they changed" to the password screen's Next list | scope-value |
| 2026-12-24 | S94 design | See history link in the lock alert | scope-value |
| 2026-12-24 | S94 design | MC name on Google rows, the domain under it | wording |
| 2026-12-24 | S94 design | Removing an MC's Google connection isn't in each person's own history | security-boundary |
| 2026-12-24 | S94 design | An end date for security history, starting with trusted-device sign-ins | privacy-scope |
| 2026-12-24 | S94 design | FilterBar tabs are always announced as "Status" | accessibility |
| 2026-12-24 | S94 design | Shared page buttons are 32px on phones | accessibility |
| 2026-12-24 | S94 design | Fewer sort choices on Security › People | scope-value |
| 2026-12-24 | S94 slice 1 | Drop `events` from GET security, the web schema and the old-route test once the section 94 web is in production | scope-value |
| 2026-12-24 | S94 slice 1 | Move escapeLike from dispatch/member-list to apps/api/src/common | scope-value |
| 2026-12-24 | S94 slice 1 | FilterBar's Clear, and page numbers on other lists, lose the focus; filter results aren't read out | accessibility |
| 2026-12-24 | S94 slice 1 | Units' Only mine tick snaps back until the server answers | missing-state |
| 2026-12-24 | S94 slice 1 | "Not in this history" for someone who was an administrator | security-boundary |
| 2026-12-24 | S94 slice 2 | Role, Show and Sort show the old value until the server answers, in the shared filter bar | missing-state |
| 2026-12-24 | S94 slice 2 | Drop `google` from GET users with GET security's `events`, once this web is in production | scope-value |
| 2026-12-24 | S94 slice 2 | Staff accounts' Role select has 14px text on phones | accessibility |
| 2026-12-24 | S95 design | Heading levels inside the task window (its title over the cards’) | accessibility |
| 2026-12-24 | S95 design | 44px on phones for small buttons in content the window shares with the full page | accessibility |
| 2026-12-28 | Handed-over accounts, leaving sent twice | On leave and moving to another MC treat an email or number handed over to someone as theirs, as leaving does | missing-state |
| 2026-12-28 | Handed-over accounts, leaving sent twice | Find what sends one save twice (a request id logged by the BFF and the API), then one shared answer in place of sameLeaving | scope-value |

From S90 slice 2 (Dec 23):
- wording (third case, worth building): every failure code the API can record, RingCentral’s and Google’s included, has words in `WHY` and `FAILURE_HELP` (S85 slice 1, System health 2+3, S90 slice 2).
- missing-state: “each job’s outside service fails” also asserts the job reaches Needs you after its Late time, for the main company and an MC, with the Dispatch group failing alone as its own case (S85 slice 2 twice, System health 2+3, S90 slice 2).
- demo-gap: “Demo records keep what they send” fails when a list the demo is meant to fill is empty (S81 slices 2 and 6, S86 slice 1, S88 slice 1, S90 slice 2).
| 2026-12-22 | S89 design | Revoke the last RingCentral access token on Remove or Replace | security-boundary |
| 2026-12-22 | S89 design | Phone screens for an MC's RingCentral page and Replace dialog | missing-state |
| 2026-12-22 | S89 design | CodeInput hides "Send a new code" for authenticator codes | wording |
| 2026-12-22 | S89 design | Demo RingCentral dates relative to today | demo-gap |
| 2026-12-22 | S91 design | A "Mark the step Completed too" box in the Assign and recording dialogs | missing-state |
| 2026-12-22 | S91 design | Hide Turn on recording when "callers not told" is already known | missing-state |
| 2026-12-23 | S89 new numbers | Phone: keep the dialog buttons fixed at the bottom with Show 100 | layout |
| 2026-12-23 | S89 add users | Phone compare tile label touches its arrow | layout |
| 2026-12-23 | S89 slice 1c | Replace isn’t disabled without the encryption key | missing-state |
| 2026-12-23 | S89 slice 2a | The checks switch repeats pausedReason’s conditions | duplicated-rule |
| 2026-12-23 | S89 slice 2a | After 2b, ask the user whether to retire the main company’s account | scope-value |
| 2026-12-23 | S89 slice 2b | One set of words for why an account is paused; name the account in the alert’s title | duplicated-rule |
| 2026-12-23 | S89 slice 2b | The chosen account in the URL, with Compared with Google’s | missing-state |
| 2026-12-23 | S89 slice 2b | Focus when a refused read removes the Read button | accessibility |
| 2026-12-23 | dev CI #625 | Give the dispatch team-name backfill test one spelling that wins | flaky-test |
| 2026-12-23 | S93 slice 3 | ux, wording | missing-state | Should fix | Try again offered when the channel isn't set up and the API always refuses | fixed |
| 2026-12-23 | S93 slice 3 | privacy, wording | wording | Should fix | Dialog promises a still-needed check some kinds don't have, and 5 tries when a refusal ends on the first | fixed |
| 2026-12-23 | S93 slice 3 | wording | wording | Should fix | "If you've fixed it" never says what "it" is | fixed |
| 2026-12-23 | S93 slice 3 | engineer, wording | wording | Should fix | REJECTED advice for a message blames the chat when the bot's token can be the cause | fixed |
| 2026-12-23 | S93 slice 3 | tests | test-gap | Should fix | Codes built from an HTTP status escape the words test; HTTP_400, TOKEN_HTTP_403 and others have none | fixed |
| 2026-12-23 | S93 slice 3 | wording, engineer | wording | Later | "Can't reach the service" shown for failures where it was reached | fixed |
| 2026-12-23 | S93 slice 3 | ux | missing-state | Later | No hint to fix the recipient's own problem before the only try | later |
| 2026-12-23 | S93 slice 3 | wording | wording | Later | "Fix this first" over text that says to wait | fixed |
| 2026-12-23 | S93 slice 3 | wording | wording | Later | Joined job and message advice has two colons | fixed |
| 2026-12-23 | S93 slice 3 | accessibility | accessibility | Later | Messages not delivered title takes focus without room for the top bar | fixed |
| 2026-12-23 | S93 slice 3 | privacy, architect | wording | Later | safety.md and applicant-updates.md list the old codes | fixed |
| 2026-12-23 | S93 slice 3 | tests | test-gap | Later | Try again for an applicant update untested through its route | fixed |
| 2026-12-23 | S93 slice 3 | architect | test-gap | Later | Reasons written in SQL and DELETE_* codes aren't covered by the typed list | fixed |
| 2026-12-23 | S93 slice 3 | architect | duplicated-rule | Later | FIX_FIRST repeats words from WAITING_HELP and FAILURE_HELP | fixed for WAITING_HELP; the rest later |
| 2026-12-23 | S93 slice 4 | ux, architect, engineer | missing-state | Should fix | Look at links open lists that hide the record: decided applications, scheduled removals, people leaving or left, COIs | fixed |
| 2026-12-23 | S93 slice 4 | engineer | limit-accounting | Should fix | Listed as reaching nobody though another copy was dropped because the matter was done | fixed |
| 2026-12-23 | S93 slice 4 | wording, ux | wording | Should fix | Drivers' skipped reminders get staff advice; a failed message with the same code can hide it | fixed |
| 2026-12-23 | S93 slice 4 | wording | wording | Should fix | "What came in that day" for a line that covers 7 days | fixed |
| 2026-12-23 | S93 slice 4 | wording | wording | Should fix | "Claims from Telegram" for the page called From Telegram | fixed |
| 2026-12-23 | S93 slice 4 | architect | limit-accounting | Should fix | Setup done and access removed also leave a bell notice, but IN_BELL lacks them | fixed |
| 2026-12-23 | S93 slice 4 | tests | test-gap | Should fix | No test that system-health sends reachedNobody; the web schema drops it silently | fixed |
| 2026-12-23 | S93 slice 4 | tests | test-gap | Should fix | The driver's own reminder is never tested | fixed |
| 2026-12-23 | S93 slice 4 | accessibility | accessibility | Later | Same-named page links in the card | fixed |
| 2026-12-23 | S93 slice 4 | wording | wording | Later | A daily Safety message is named "Daily or weekly summary" | fixed |
| 2026-12-23 | S93 slice 4 | engineer | wording | Later | "safety Managers" in lower case | fixed |
| 2026-12-23 | S93 slice 4 | wording | wording | Later | Applicant advice doesn't say what they weren't told | fixed |
| 2026-12-23 | S93 slice 4 | engineer | limit-accounting | Later | A truck group change can be listed when its only recipient made it | later |
| 2026-12-23 | S93 slice 4 | tests | test-gap | Later | Other bell notices, and the real queueItAlert, not tested | fixed |
| 2026-12-23 | S93 slice 4 | tests | demo-gap | Later | Demo's reachedNobody not checked by value | fixed |
| 2026-12-23 | S93 slice 4 | architect | test-gap | Later | New alerts with a bell notice, and new outboxes, are added by hand | later |
| 2026-12-24 | S92 wording | wording | wording | Should fix | The history still said Unlocked by an administrator after Clear wrong passwords | fixed |
| 2026-12-24 | S92 wording | wording | wording | Later | "leave them to end" on the card of many locks; the sheet's menu line still said Unlock for 10 to 19 | fixed |
| 2026-12-24 | S94 design | security, wording | security-boundary | Should fix | History's coverage overstated after a takeover | fixed in the design |
| 2026-12-24 | S94 design | ux | missing-state | Should fix | Alert links open People, not the history | fixed in the design |
| 2026-12-24 | S94 design | ux, architect | scope-value | Should fix | See history a slice after the view it opens | fixed in the design |
| 2026-12-24 | S94 design | architect, database, ux, accessibility | scope-value | Should fix | "Google email differs" can't happen | fixed in the design |
| 2026-12-24 | S94 design | architect, database, security, privacy | design-mismatch | Should fix | MC RingCentral switch keeps no direction | fixed in the design |
| 2026-12-24 | S94 design | wording, architect, database | wording | Should fix | Row words incomplete or untrue | fixed in the design |
| 2026-12-24 | S94 design | privacy, architect | privacy-scope | Should fix | Whole metadata still reaches the browser | fixed in the design |
| 2026-12-24 | S94 design | database, wording, architect | deploy-overlap | Should fix | Required events, missing Google field, release words | fixed in the design |
| 2026-12-24 | S94 design | database | db-integrity | Should fix | Page order has no tie-break | fixed in the design |
| 2026-12-24 | S94 design | ux, wording | missing-state | Should fix | 10 to 19 wrong passwords shows no reason | fixed in the design |
| 2026-12-24 | S94 design | ux, wording, accessibility | missing-state | Should fix | Clear filters undefined | fixed in the design |
| 2026-12-24 | S94 design | ux, wording | missing-state | Should fix | Alerts not placed; Show them opens a mixed list | fixed in the design |
| 2026-12-24 | S94 design | ux, accessibility, wording | missing-state | Should fix | Phone rows lose email, You and the alert | fixed in the design |
| 2026-12-24 | S94 design | accessibility | missing-state | Should fix | No phone screen for one person | fixed in the design |
| 2026-12-24 | S94 design | accessibility | accessibility | Should fix | Focus lost after self-removing controls | fixed in the design |
| 2026-12-24 | S94 design | accessibility | accessibility | Should fix | Trusted-devices tick under 40px | fixed in the design |
| 2026-12-24 | S94 design | architect, database | duplicated-rule | Should fix | Kind-to-tab map has no home or test | fixed in the design |
| 2026-12-24 | S94 design | wording, ux | wording | Should fix | Off means account and two-step | fixed in the design |
| 2026-12-24 | S94 design | privacy, security | privacy-scope | Should fix | "Isn't logged" too strong | fixed in the design |
| 2026-12-24 | S94 design | wording, privacy, judge | design-mismatch | Should fix | Examples the workspace refuses | fixed in the design |
| 2026-12-24 | S94 slice 1 | engineer | missing-state | Should fix | A department added with its files says only "added" | fixed |
| 2026-12-24 | S94 slice 1 | accessibility | accessibility | Should fix | Filters, the tick and paging jump to the page top, above the alerts | fixed |
| 2026-12-24 | S94 slice 1 | accessibility, ux | missing-state | Should fix | Trusted-devices tick snaps back until the server answers | fixed |
| 2026-12-24 | S94 slice 1 | wording | wording | Should fix | Empty state says "choose All" on All | fixed |
| 2026-12-24 | S94 slice 1 | tests | test-gap | Should fix | Equal-times paging test doesn't check the id order | fixed |
| 2026-12-24 | S94 slice 1 | privacy, wording | security-boundary | Later | "Not in this history" follows the current role | for the user |
| 2026-12-24 | S94 slice 1 | accessibility, architect | accessibility | Later | FilterBar Clear and page numbers lose the focus | fixed for this list's pages; rest later |
| 2026-12-24 | S94 slice 1 | tests | test-gap | Later | readHistory, filters together on page 2, action titles with a code untested | fixed |
| 2026-12-24 | S94 slice 1 | wording | wording | Later | "The locks above" with no locks; "Forwarding off no longer confirmed" | fixed |
| 2026-12-24 | S94 slice 1 | architect | scope-value | Later | GET security's old 100 events; escapeLike in dispatch | later |
| 2026-12-24 | S94 slice 2 | tests | test-gap | Should fix | Google sign-in suite expects a linked admin to be unlinked | fixed |
| 2026-12-24 | S94 slice 2 | accessibility | accessibility | Should fix | Role select has 14px text on phones | fixed |
| 2026-12-24 | S94 slice 2 | tests | test-gap | Should fix | Ended-lock order test has one person and can't fail | fixed |
| 2026-12-24 | S94 slice 2 | accessibility | accessibility | Later | People heading takes focus without room for the top bar | fixed |
| 2026-12-24 | S94 slice 2 | tests | deploy-overlap | Later | Missing googleLinked from an older API untested | fixed |
| 2026-12-24 | S94 slice 2 | accessibility | accessibility | Later | Focus goes to another person's alert when the row is gone | fixed |
| 2026-12-24 | S94 slice 2 | accessibility | missing-state | Later | Role, Show and Sort show the old value until the server answers | open |
| 2026-12-24 | S94 slice 2 | tests | demo-gap | Later | Demo test doesn't assert each reason or both Google states | fixed |
| 2026-12-24 | S94 slice 2 | architect | scope-value | Later | GET users' google field has no page reader once this web is in production | open |
| 2026-12-24 | S94 slice 2 | accessibility | accessibility | Later | Staff accounts' Role select has 14px text on phones | open |
| 2026-12-24 | S94 slice 2 | architect | duplicated-rule | Later | Lock order written in people-list.ts and lock-words.ts | fixed |
| 2026-12-24 | S94 former administrators note | tests | test-gap | Should fix | The team-change test had one change and couldn’t fail | fixed |
| 2026-12-24 | S94 former administrators note | tests | test-gap | Later | No created record and one old role change untested | fixed |
| 2026-12-24 | S94 former administrators note | engineer | scope-value | Later | IT’s old team lead sign-ins count as an unknown role | left, says too much only |
| 2026-12-24 | S89 guide correction | ux, wording, architect, engineer | wording | Should fix | Step 4 no longer named the app’s Credentials tab that the form’s hints and refusals point to | fixed |
| 2026-12-24 | S89 guide correction | ux, wording, engineer | missing-state | Should fix | RC_403 words ended at “Don’t give the role more rights” with no next action | fixed |
| 2026-12-24 | S89 guide correction | ux, wording, engineer | missing-state | Should fix | MORE_THAN_READ gave causes but no action (new JWT, Replace credentials), in unclear English | fixed |
| 2026-12-24 | S89 guide correction | wording, engineer | wording | Later | Step 5 suggested a JWT with no expiry works; the API refuses it | fixed |
| 2026-12-24 | S89 guide correction | ux, engineer | wording | Later | Step 5’s “the private window” means nothing when only the JWT is renewed | fixed |
| 2026-12-24 | S89 guide correction | ux, wording | wording | Later | Step 6’s notes lost their “If the test fails” lead-in | fixed |
| 2026-12-24 | S89 guide correction | architect, wording | duplicated-rule | Later | Area doc line 10 (and AGENTS.md) said the integration user makes the app; the Super Admin does | area doc fixed, AGENTS.md open |
| 2026-12-24 | S89 guide correction | ux | design-mismatch | Later | LIST_NOKEY in pages100.cjs kept the old key alert words | fixed |
| 2026-12-24 | S89 guide correction | tests | test-gap | Later | Guide test didn’t check that the four permissions are the only ones | fixed |
| 2026-12-24 | S89 guide correction | tests | test-gap | Later | Step 6’s titles and step numbers not tied to mcStepWords and guideStepFor | fixed |
| 2026-12-28 | S97 design | privacy | privacy-scope | Later | Leave other short-lived tables (codes, sign-in attempts, directory reads) out of the nightly copy | later |
| 2026-12-28 | S97 slice 1 | own, wording | deploy-overlap | Should fix | age 1.4.0's keys were refused, and the image's age couldn't use them | fixed |
| 2026-12-28 | S97 slice 1 | engineer, architect | deploy-overlap | Should fix | The image couldn't be built: the root postinstall needs scripts/ | fixed |
| 2026-12-28 | S97 slice 1 | database, engineer | missing-state | Should fix | pg_dump's lock wait reports a statement timeout, which no hint matched | fixed |
| 2026-12-28 | S97 slice 1 | privacy, security, wording | privacy-scope | Should fix | The test list saved an opened copy of staging | fixed |
| 2026-12-28 | S97 slice 1 | security | security-boundary | Should fix | The key test printed the private key | fixed |
| 2026-12-28 | S97 slice 1 | privacy, security | privacy-scope | Should fix | Set-up didn't say whose vault holds a private key | fixed |
| 2026-12-28 | S97 slice 1 | security, architect, database | security-boundary | Should fix | The job's Auto-Deploy wasn't set to wait for CI | fixed |
| 2026-12-28 | S97 slice 1 | ux | design-mismatch | Should fix | A late copy also said "Server restarted" | fixed |
| 2026-12-28 | S97 slice 1 | tests | test-gap | Should fix | Unit tests passed if the unlocked file was sent | fixed |
| 2026-12-28 | S97 slice 1 | tests | test-gap | Should fix | The exit code Render's email needs was untested | fixed |
| 2026-12-28 | S97 slice 1 | ux, wording | missing-state | Should fix | No next step for a failed first run | fixed |
| 2026-12-28 | S97 slice 1 | ux, architect, wording, privacy | missing-state | Should fix | Removing the job left its line Late for good | fixed |
| 2026-12-28 | S97 slice 1 | wording | wording | Should fix | Set-up steps out of order, repeated or unclear | fixed |
| 2026-12-28 | S97 slice 1 | tests | test-gap | Later | inCopies, default privileges, all four codes, monthly retry and hints untested | fixed |
| 2026-12-28 | S97 slice 1 | security, database, tests | security-boundary | Later | The sign-in can write every job's line; the words said only its own | fixed |
| 2026-12-28 | S97 slice 1 | wording | wording | Later | "Files for about 3" isn't true before slice 4 | fixed (sentence left out until then) |
| 2026-12-28 | S97 slice 1 | wording | wording | Later | "No new copy" can be untrue; "Run the grants"; my-key.txt in the restore steps | fixed |
| 2026-12-28 | S97 slice 1 | database | deploy-overlap | Later | The copy runs at 4 AM in summer | fixed |
| 2026-12-28 | S97 slice 1 | privacy | privacy-scope | Later | *.dump and *.age not ignored by git | fixed |
| 2026-12-28 | S97 slice 1 | engineer, database, ux | missing-state | Later | A copy that never worked can stay out of Needs you while the API restarts often | open |
| 2026-12-28 | S97 slice 1 | architect | test-gap | Later | Nothing in CI built the image | fixed (backup-image.yml) |
| 2026-12-28 | S97 slice 1 | security | security-boundary | Later | Inherited access to the backup project wasn't checked | fixed |
| 2026-12-28 | S97 slice 1 (pass 2) | architect | deploy-overlap | Should fix | The image check on main could hold back the production API | fixed |
| 2026-12-28 | S97 slice 1 (pass 2) | wording, database | security-boundary | Should fix | Taking the job out left its sign-in and Google key working for 190 days | fixed |
| 2026-12-28 | S97 slice 1 (pass 2) | wording, security | wording | Should fix | The restore steps use Git Bash, where age may not ask for a passphrase | open (slice 2 practice) |
| 2026-12-29 | S99 design | architect, security | security-boundary | Should fix | Not in RingCentral can't be told from can't check | fixed |
| 2026-12-29 | S99 design | architect, security | security-boundary | Should fix | Alias rule hides a leaver's renamed account | fixed |
| 2026-12-29 | S99 design | security, architect, ux | role-scope | Should fix | Emergency administrator: numbers undefined | fixed |
| 2026-12-29 | S99 design | security, wording, ux | missing-state | Should fix | Green all-off text can be untrue | fixed |
| 2026-12-29 | S99 design | architect, security, ux, accessibility | design-mismatch | Should fix | Home counts don't match what they open | fixed |
| 2026-12-29 | S99 design | architect, security | missing-state | Should fix | Rows that fit no list | fixed |
| 2026-12-29 | S99 design | architect | scope-value | Should fix | No module owns the route; the shared function needs its own slice | fixed |
| 2026-12-29 | S99 design | architect | missing-state | Should fix | Newer answer rule has no dates or scope | fixed |
| 2026-12-29 | S99 design | architect | missing-state | Should fix | Refused key drops known-active rows | fixed |
| 2026-12-29 | S99 design | ux, wording | scope-value | Should fix | The main button hides a still-on row | fixed |
| 2026-12-29 | S99 design | ux | missing-state | Should fix | Not closed lost | fixed |
| 2026-12-29 | S99 design | ux | missing-state | Should fix | Known rows keep the red alert | fixed |
| 2026-12-29 | S99 design | ux, wording | missing-state | Should fix | Several accounts and not-checked reasons | fixed |
| 2026-12-29 | S99 design | wording | wording | Should fix | "Off" and "had no account" untrue in some states | fixed |
| 2026-12-29 | S99 design | ux, wording, accessibility | missing-state | Should fix | Empty search, unchecked block, alert titles | fixed |
| 2026-12-29 | S99 design | security | missing-state | Should fix | New home rows offer an empty morning plan | fixed |
| 2026-12-29 | S99 design | accessibility | accessibility | Should fix | Actions column too narrow | fixed |
| 2026-12-29 | S99 design | architect | scope-value | Later | A line for people working here repeats the compare pages | fixed |
| 2026-12-29 | S99 design | security | privacy-scope | Later | The route picks its fields | fixed |
| 2026-12-29 | S99 design | accessibility | missing-state | Later | The page loads both answers together | fixed |
| 2026-12-29 | S99 design | wording | wording | Later | Singular home row and the Needs you text in the sheet | fixed |
| 2026-12-29 | S99 design (pass 2) | security | security-boundary | Should fix | A leaver's shared account that is on left the warnings | fixed |
| 2026-12-29 | S99 design (pass 2) | architect | duplicated-rule | Should fix | Compared with Google drops a refused account the register keeps | fixed |
| 2026-12-29 | S99 design (pass 2) | architect | missing-state | Should fix | A staff sign-in kept from dispatch could be listed as still on | fixed |
| 2026-12-29 | S99 design (pass 2) | ux, wording | missing-state | Should fix | No alert for the emergency administrator's numbers list | fixed |
| 2026-12-29 | S99 design (pass 2) | ux | missing-state | Should fix | The link from a marked row opened the wrong tab | fixed |
| 2026-12-29 | S99 design (pass 2) | wording | missing-state | Should fix | No dialog words for three Already off cases | fixed |
| 2026-12-29 | S99 design (pass 2) | wording | wording | Should fix | The blue alert called someone else's account off | fixed |
| 2026-12-29 | S99 design (pass 2) | accessibility | accessibility | Should fix | The badge ran into the button below 720px | fixed |
| 2026-12-29 | S99 design, all groups | ux, wording | missing-state | Should fix | The person's window showed "Still on" without the row's advice | fixed |
| 2026-12-29 | S99 design, all groups | ux, architect | design-mismatch | Should fix | Confirm it's off closed a whole record while half of it was on | fixed |
| 2026-12-29 | S99 design, all groups | ux, wording | missing-state | Should fix | Who can undo it, and where, wasn't said | fixed |
| 2026-12-29 | S99 design, all groups | wording | wording | Should fix | One act had three names; the undo window was untrue under Still on | fixed |
| 2026-12-29 | S99 design, all groups | architect | scope-value | Should fix | An account that is off still held its email and blocked archiving its MC | fixed |
| 2026-12-29 | S99 design, all groups | architect | missing-state | Should fix | A leaver's email not in Google stayed a difference on the compare page | fixed |
| 2026-12-29 | S99 design, all groups | security | security-boundary | Should fix | A number that is off could hide a RingCentral user that is on | fixed |
| 2026-12-29 | S99 design, all groups | security | security-boundary | Should fix | An "off" read could be older than their leaving | fixed |
| 2026-12-29 | S99 design, all groups | security | missing-state | Should fix | Green could rest on an old read | fixed |
| 2026-12-29 | S99 design, all groups | security, architect, wording | security-boundary | Should fix | "Turned off by IT" while a read said it was on | fixed |
| 2026-12-29 | S99 design, all groups | security, privacy | privacy-scope | Should fix | The code in the compare link could be worked back to a number | fixed |
| 2026-12-29 | S99 design, all groups | architect | missing-state | Should fix | "Replaced" could flag a number someone else uses now | fixed |
| 2026-12-29 | S99 design, all groups | architect | missing-state | Should fix | RingCentral's copy ends after 30 days | fixed |
| 2026-12-29 | S99 design, all groups | architect | scope-value | Should fix | The route's place, and slices too large | fixed |
| 2026-12-29 | S99 design, all groups | ux, wording | missing-state | Should fix | A person's company, and empty words | fixed |
| 2026-12-29 | S99 design, all groups | ux, accessibility | missing-state | Should fix | Missing window states | fixed |
| 2026-12-29 | S99 design, all groups | ux, accessibility | design-mismatch | Should fix | Five tabs were cut off on a tablet | fixed |
| 2026-12-29 | S99 design, all groups | accessibility | accessibility | Should fix | Small names on a phone; focus and spoken counts | fixed |
| 2026-12-29 | S99 design, all groups | wording | wording | Should fix | "Something missing" was close to "Missing details" | fixed |
| 2026-12-29 | S99 design, all groups | wording | design-mismatch | Should fix | The advice didn't allow for accounts still in use | fixed |
| 2026-12-29 | S99 design, all groups | privacy | privacy-scope | Should fix | Search could list every former employee | fixed |
| 2026-12-29 | S99 design, all groups | privacy | privacy-scope | Should fix | "Never a personal email" wasn't true of load board sign-ins | fixed |
| 2026-12-29 | S99 design, all groups | privacy | privacy-scope | Should fix | The list of what the API answers was incomplete; "On leave" was new to IT | fixed |
| 2026-12-29 | S99 design, all groups, pass 2 | security, architect | missing-state | Should fix | Close the record offered while half of it is unchecked | fixed |
| 2026-12-29 | S99 design, all groups, pass 2 | security, architect | duplicated-rule | Should fix | Red rows with nothing to open on the compare pages | fixed |
| 2026-12-29 | S99 design, all groups, pass 2 | security | security-boundary | Should fix | Turning checks off could make an account that was on read Off | fixed |
| 2026-12-29 | S99 design, all groups, pass 2 | architect | missing-state | Should fix | A handed-on email could blame a colleague’s phone user | fixed |
| 2026-12-29 | S99 design, all groups, pass 2 | judge | design-mismatch | Should fix | Sample people contradict each other between screens | fixed |
| 2026-12-29 | S99 design, all groups, pass 2 | judge | missing-state | Should fix | A link to a row a filter hides | fixed |
| 2026-12-29 | S99 design, all groups, pass 2 | judge | role-scope | Should fix | "No new action" was untrue | fixed |
| 2026-12-29 | S99 slice 1 | wording | wording | Should fix | Advice on a leaver's own RingCentral user doesn't say which user to disable | fixed |
| 2026-12-29 | S99 slice 1 | ux | missing-state | Should fix | A renamed leaver's Google account doesn't show or find its main address | fixed |
| 2026-12-29 | S99 slice 1 | wording | wording | Should fix | Paused Google account worded differently from RingCentral's | fixed |
| 2026-12-29 | S99 slice 1 | tests | test-gap | Should fix | "No buttons on a refused key" test can't fail | fixed |
| 2026-12-29 | S99 slice 1 | tests | test-gap | Should fix | Hiding an answered leaver's Dispatch group row is untested | fixed |
| 2026-12-29 | S99 slice 1 | tests | test-gap | Should fix | Own user on a company line, answered unrecorded number and unknown status untested | fixed |
| 2026-12-29 | S99 slice 1 | engineer | missing-state | Later | Leaver's enabled user not counted when their number is recorded for someone here | later (slice 2) |
| 2026-12-29 | S99 slice 1 | engineer | missing-state | Later | Leaver's address as an alias of a company mailbox reads Left, still active | later (ask the user before slice 2) |
| 2026-12-29 | S99 slice 1 | engineer | late-response | Later | Group row ignores a newer read of one person | fixed |
| 2026-12-29 | S99 slice 1 | accessibility | accessibility | Later | Focus lost when Read now finds the key refused | fixed |
| 2026-12-29 | S99 slice 1 | architect | duplicated-rule | Later | Google's paused repeats pausedReason across two reads | fixed |
| 2026-12-29 | S99 slice 1 | architect | duplicated-rule | Later | RingCentral rule still inside the private rows() | later (first step of slice 2) |
| 2026-12-29 | S99 slice 1 | ux | missing-state | Later | Matching rules don't explain answered accounts missing until the next read | fixed |
| 2026-12-29 | S99 slice 1 | tests | test-gap | Later | register()'s setupAt and leftWhen untested | later (slice 2) |
| 2026-12-29 | S99 slice 1 | tests | demo-gap | Later | Demo tests pass if paused or ownUser is dropped | fixed |
| 2026-12-29 | S99 slice 1 (fixes) | wording | wording | Should fix | "confirmed closed" in the Matching rules is no word the workspace uses | fixed |
| 2026-12-29 | S99 slice 1 (fixes) | ux | accessibility | Should fix | Main address in the Google cell can't wrap | fixed |
| 2026-12-29 | S99 slice 1 (fixes) | tests | test-gap | Should fix | Company line on a leaver's own user: the test can't fail (rows() hides a row keyed by a user's id) | fixed |
| 2026-12-29 | S99 slice 1 (fixes) | ux | accessibility | Later | Focus jumps to the paused alert after a failed read | fixed |
| 2026-12-29 | S99 slice 2 | wording | wording | Should fix | S99-2-1 Own-user row told IT not to turn off a leaver's user | fixed |
| 2026-12-29 | S99 slice 2 | engineer | missing-state | Should fix | S99-2-2 A closed row back in Check by hand had no button and the save refused it | fixed |
| 2026-12-29 | S99 slice 2 | architect, engineer | missing-state | Should fix | S99-2-3 A leaver's user with no leaver's row vanished when its copy ended | fixed |
| 2026-12-29 | S99 slice 2 | database, engineer | db-integrity | Should fix | S99-2-4 The 30-day clean-up could delete the users it must keep | fixed |
| 2026-12-29 | S99 slice 2 | security, privacy | role-scope | Should fix | S99-2-5 The emergency administrator got which numbers RingCentral's read has | fixed |
| 2026-12-29 | S99 slice 2 | security, tests | role-scope | Should fix | S99-2-6 New route missing from route-roles.json | fixed |
| 2026-12-29 | S99 slice 2 | privacy, tests | privacy-scope | Should fix | S99-2-7 A kept RingCentral user stayed after IT answered or the person was deleted | fixed |
| 2026-12-29 | S99 slice 2 | engineer | missing-state | Should fix | S99-2-8 Record as closed never offered when the other half is in use here | fixed |
| 2026-12-29 | S99 slice 2 | wording | wording | Should fix | S99-2-9 Own-user rows said the number is off, or on, when it isn't | fixed |
| 2026-12-29 | S99 slice 2 | engineer | missing-state | Should fix | S99-2-10 No connected account shown when checks are off | fixed |
| 2026-12-29 | S99 slice 2 | architect, engineer | design-mismatch | Should fix | S99-2-11 Extras opened a removal that may not list the number | fixed |
| 2026-12-29 | S99 slice 2 | privacy | privacy-scope | Should fix | S99-2-12 Retention words named no exception for kept users | fixed |
| 2026-12-29 | S99 slice 2 | accessibility | accessibility | Should fix | S99-2-13 Mailbox warning not tied to the field | fixed |
| 2026-12-29 | S99 slice 2 | ux | design-mismatch | Should fix | S99-2-14 Last read lines above the tabs | fixed |
| 2026-12-29 | S99 slice 2 | tests | test-gap | Should fix | S99-2-15 RingCentral states, other half, lists and answered fields untested | fixed |
| 2026-12-29 | S99 slice 2 | privacy | privacy-scope | Later | S99-2-16 Someone else's rows sent a colleague's sign-in day and address | fixed |
| 2026-12-29 | S99 slice 2 | judge | missing-state | Later | S99-2-17 Two different dates ordered Still on | fixed |
| 2026-12-29 | S99 slice 2 | ux, wording | wording | Later | S99-2-18 Not closed window wrong on a Still on row | fixed |
| 2026-12-29 | S99 slice 2 | ux | missing-state | Later | S99-2-19 Search missed the main address shown | fixed |
| 2026-12-29 | S99 slice 2 | accessibility | accessibility | Later | S99-2-20 Google's search area focused with no name | fixed |
| 2026-12-29 | S99 slice 2 | ux | design-mismatch | Later | S99-2-21 Over by 1 shown twice | fixed |
| 2026-12-29 | S99 slice 2 | wording | wording | Later | S99-2-22 RingCentral named to the emergency administrator; two hard sentences | fixed |
| 2026-12-29 | S99 slice 2 | architect | scope-value | Later | S99-2-23 Comparison ran twice per page (fixed); the old Needs attention has no end date | later (slice 3) |
| 2026-12-29 | S99 slice 2 | architect | duplicated-rule | Later | S99-2-24 Row key written several times | fixed (S99 slice 6) |
| 2026-12-29 | S99 slice 2 | tests | test-gap | Later | S99-2-25 listsOf, readCompareFrom, numbersOpen untested; agreement test compared lengths | fixed |
| 2026-12-29 | S99 slice 2 (2nd) | ux, architect, engineer | missing-state | Should fix | S99-2-26 A Check by hand row offered a compare page that can't show it | fixed |
| 2026-12-29 | S99 slice 2 (2nd) | engineer | wording | Should fix | S99-2-27 Two windows named nobody on a row closed already | fixed |
| 2026-12-29 | S99 slice 2 (2nd) | engineer | missing-state | Should fix | S99-2-28 Not closed promised to flag a row its older answer covers | fixed |
| 2026-12-29 | S99 slice 2 (2nd) | privacy | privacy-scope | Should fix | S99-2-29 Retention words hid a kept user nobody can answer for | fixed |
| 2026-12-29 | S99 slice 2 (2nd) | tests | test-gap | Should fix | S99-2-30 An assertion added in the fixes could not fail | fixed |
| 2026-12-29 | S99 slice 2 (2nd) | wording, architect | wording | Later | S99-2-31 Untrue or hard words once a copy has ended | fixed |
| 2026-12-29 | S99 slice 3 | ux, wording, architect | wording | Should fix | S99-3-1 The window said an account can’t be checked when what the reads say didn’t load | fixed: no Confirm it’s off without that answer |
| 2026-12-29 | S99 slice 3 | wording | wording | Should fix | S99-3-2 An own-user row could be confirmed because the number was released | fixed |
| 2026-12-29 | S99 slice 3 | architect, database, security, engineer, tests | duplicated-rule | Should fix | S99-3-3 The save missed that the other half was on, on a row a removal closed or a company mailbox | fixed: worked out inside the save |
| 2026-12-29 | S99 slice 3 | engineer, ux, wording | wording | Should fix | S99-3-4 A company mailbox or line was worded as someone else’s, or as free to give | fixed |
| 2026-12-29 | S99 slice 3 | wording | wording | Should fix | S99-3-5 What to check read as a fact | fixed; the sheet’s sentence changed |
| 2026-12-29 | S99 slice 3 | accessibility | accessibility | Should fix | S99-3-6 A long address in a window’s title couldn’t wrap | fixed in the shared window |
| 2026-12-29 | S99 slice 3 | tests | test-gap | Should fix | S99-3-7 "Saves no answer" test couldn’t fail | fixed |
| 2026-12-29 | S99 slice 3 | tests | test-gap | Should fix | S99-3-8 recordOnly over HTTP and the mixed save were untested | fixed: 409 and 400 over HTTP, the save in the service suite |
| 2026-12-29 | S99 slice 3 | ux | design-mismatch | Should fix | S99-3-9 The approved screen shows a note that record can’t keep | fixed: sheet; the screen is corrected with the checks-off window |
| 2026-12-29 | S99 slice 3 | engineer | missing-state | Later | S99-3-10 No Close the record on a removal-closed row opened again | fixed |
| 2026-12-29 | S99 slice 3 | engineer | wording | Later | S99-3-11 The other half’s refusal said number, not own user | fixed |
| 2026-12-29 | S99 slice 3 | wording, ux | wording | Later | S99-3-12 Two refusals didn’t say where to go | fixed; the sheet’s sentences changed |
| 2026-12-29 | S99 slice 3 | wording | wording | Later | S99-3-13 Close the record named one half of two | fixed |
| 2026-12-29 | S99 slice 3 | tests | test-gap | Later | S99-3-14 Three refusals untested with recordOnly | fixed |
| 2026-12-29 | S99 slice 3 | accessibility | accessibility | Later | S99-3-15 A window’s key warning wasn’t linked to it | fixed for these windows |
| 2026-12-29 | S99 slice 3 | architect | scope-value | Later | S99-3-16 covered was required, with no end date | fixed: optional; it.md says when to remove it |
| 2026-12-29 | S99 slice 3 | tests | test-gap | Later | S99-3-17 Demo row and three wordings untested | fixed |
| 2026-12-29 | S99 slice 3 | architect, ux, wording | missing-state | Should fix | S99-3-19 Without the reads, Record as company mailbox became the main button of a leaver’s row (from a fix) | fixed: in the menu |
| 2026-12-29 | S99 slice 3 | engineer, ux, wording | wording | Should fix | S99-3-20 Close the record said "off already" of a half that is someone else’s now (from a fix) | fixed |
| 2026-12-29 | S99 slice 3 | wording | wording | Should fix | S99-3-21 The own-user hint showed only from the number’s row | fixed |
| 2026-12-29 | S99 slice 3 | engineer | missing-state | Later | S99-3-22 A removal-closed row opened again whose other half can’t be checked has no button; the person’s page can close it | later |
| 2026-12-29 | S99 slice 3 | ux | missing-state | Later | S99-3-18 A typed note is lost on Cancel (since section 87) | later |
| 2026-12-30 | S99 checks off | engineer | missing-state | Should fix | S99-off-1 A company line whose leaver’s own RingCentral user is on was counted twice and called closed | fixed; tested by doing it |
| 2026-12-30 | S99 checks off | engineer, security | role-scope | Should fix | S99-off-2 The list of routes and roles lacked the new route | fixed |
| 2026-12-30 | S99 checks off | wording | wording | Should fix | S99-off-3 With more than 5 still on, the text pointed only at the lines shown | fixed: points at the register |
| 2026-12-30 | S99 checks off | wording | wording | Should fix | S99-off-4 A leaver’s own user row didn’t always say which user to disable | fixed |
| 2026-12-30 | S99 checks off | accessibility, wording | accessibility | Should fix | S99-off-5 The announced text said an old read’s account is on now, and nothing when only off ones move | fixed |
| 2026-12-30 | S99 checks off | accessibility, engineer | accessibility | Should fix | S99-off-6 Checking… disabled the focused button and was never announced | fixed; checked in the browser |
| 2026-12-30 | S99 checks off | accessibility, ux | accessibility | Should fix | S99-off-7 The link’s target card landed under the sticky header | fixed; checked in the browser |
| 2026-12-30 | S99 checks off | ux | missing-state | Should fix | S99-off-8 After Cancel, Save changes showed the old or failed answer again | fixed: it reads again; checked in the browser |
| 2026-12-30 | S99 checks off | tests | test-gap | Should fix | S99-off-9 The route’s roles, addresses and remove or checks were untested | fixed |
| 2026-12-30 | S99 checks off | tests | test-gap | Should fix | S99-off-10 The main company’s Google was never tested with an account in it | fixed |
| 2026-12-30 | S99 checks off | tests | test-gap | Should fix | S99-off-11 Confirmed, marked as known and sign-ins were untested in the API | fixed |
| 2026-12-30 | S99 checks off | wording | wording | Later | S99-off-12 A user IT can’t confirm was said to wait for IT | fixed: until the checks are on again |
| 2026-12-30 | S99 checks off | engineer | missing-state | Later | S99-off-13 A second own user was said to leave the register when it stays | fixed |
| 2026-12-30 | S99 checks off | wording | wording | Later | S99-off-14 Remove’s description didn’t say on checklists | fixed |
| 2026-12-30 | S99 checks off | tests | test-gap | Later | S99-off-15 The count of marks on a Google connection was untested | fixed |
| 2026-12-30 | S99 checks off | architect | scope-value | Later | S99-off-16 The register’s sub-points sat under the wrong bullet; the save bar’s doc lacked waiting | fixed |
| 2026-12-30 | S99 checks off | wording | wording | Later | S99-off-17 Two questions in one window lose their own titles; no page has two today | later |
| 2026-12-30 | S99 checks off | accessibility | accessibility | Later | S99-off-18 A slow answer pushes Remove’s field down on a phone | later |
| 2026-12-30 | S99 checks off | tests | test-gap | Later | S99-off-19 The save bar’s waiting has no automated test | later: on the staging test list |
| 2026-12-30 | S99 checks off | engineer | missing-state | Later | S99-off-20 Checks already off, then Remove: accounts last seen on aren’t named | later: told to the user |
| 2026-12-30 | S99 checks off, pass 2 | wording | wording | Should fix | S99-off-21 A screen reader heard that no account is on when the workspace can’t know | fixed |
| 2026-12-30 | S99 checks off, pass 2 | accessibility | accessibility | Should fix | S99-off-22 After Checking…, an old Saved could be announced again | fixed |
| 2026-12-30 | S99 checks off, pass 2 | ux | late-response | Later | S99-off-23 A window whose question went away could open by itself later | fixed |
| 2026-12-30 | S99 checks off, pass 2 | tests | test-gap | Later | S99-off-24 A second own user under one number is untested | later: needs a person with two company emails |
| 2026-12-30 | S99 checks off, pass 2 | engineer | wording | Later | S99-off-25 Two own users of one number read as 1 of these 2 goes | later |
| 2026-12-30 | S99 slice 4 | engineer | missing-state | Should fix | S99-4-1 A home row focused its list without scrolling there itself, so with a loading screen it could land off screen | fixed |
| 2026-12-30 | S99 slice 4 | tests | test-gap | Should fix | S99-4-2 RingCentral’s home count had no test for marked as known or for checks turned off | fixed |
| 2026-12-30 | S99 slice 4 | tests | test-gap | Should fix | S99-4-3 The older API’s fallback had no test | fixed |
| 2026-12-30 | S99 slice 4 | engineer | deploy-overlap | Later | S99-4-4 Any failure, not only an older API, asked a second slow route | fixed |
| 2026-12-30 | S99 slice 4 | ux | wording | Later | S99-4-5 Still on counted accounts marked as known without saying so, unlike the home row | fixed |
| 2026-12-30 | S99 slice 4 | tests | test-gap | Later | S99-4-6 Google on an open removal wasn’t tested in the home count | fixed |
| 2026-12-30 | S99 slice 4 | tests | test-gap | Later | S99-4-7 The order and colour of Needs you’s rows have no automated test | later: needsYouRows is in a page file the web’s tests can’t load |
| 2026-12-30 | S99 slice 5 | accessibility, ux | missing-state | Should fix | S99-5-1 Google’s tiles landed on a list still filtered to Not in the workspace | fixed |
| 2026-12-30 | S99 slice 5 | ux | missing-state | Should fix | S99-5-2 Searching a former worker’s name said nothing matches | fixed (also someone who moved) |
| 2026-12-30 | S99 slice 5 | wording | wording | Should fix | S99-5-3 An account closed here on a move was badged Not in the workspace | fixed (Closed here, still enabled or active) |
| 2026-12-30 | S99 slice 5 | wording | wording | Should fix | S99-5-4 A former worker’s search title contradicted its text and the sheet | fixed |
| 2026-12-30 | S99 slice 5 | architect, engineer, tests, database | duplicated-rule | Should fix | S99-5-5 A handed-over number could show a closed account’s extension over IT’s setup | fixed |
| 2026-12-30 | S99 slice 5 | tests | test-gap | Should fix | S99-5-6 The no-count assertion couldn’t fail and the home rows weren’t asked | fixed |
| 2026-12-30 | S99 slice 5 | tests | test-gap | Should fix | S99-5-7 A load board account’s and a leaver’s own user’s company were untested | fixed |
| 2026-12-30 | S99 slice 5 | tests | test-gap | Later | S99-5-8 The demo test passed without companies, places or outside | fixed |
| 2026-12-30 | S99 slice 5 | architect, engineer | duplicated-rule | Later | S99-5-9 An MC with the main company’s name would be listed twice | fixed |
| 2026-12-30 | S99 slice 5 | accessibility | accessibility | Later | S99-5-10 Show all was 32px high on phones on both compare pages | fixed |
| 2026-12-30 | S99 slice 5 | tests | test-gap | Later | S99-5-11 Smaller cases untested: the nobody tile, In all companies, extension search, a marked RingCentral row, the one MC with their email, the main company’s Google | fixed but the last two |
| 2026-12-30 | S99 slice 5 | engineer | missing-state | Later | S99-5-12 A number nobody has in two RingCentral accounts is in neither the card nor the search | accepted: the compare page lists it; in the sheet |
| 2026-12-30 | S99 slice 5 | ux | demo-gap | Later | S99-5-13 The demo’s (202) 555-0166 wasn’t under Bluebird | fixed |
| 2026-12-30 | S99 slice 5 | wording | wording | Later | S99-5-14 A search result marked as known didn’t say so | fixed |
| 2026-12-30 | S99 slice 5 | wording | wording | Later | S99-5-15 The RingCentral area doc still said Nobody here | fixed |
| 2026-12-30 | S99 slice 5 | ux | missing-state | Later | S99-5-16 The compare pages’ breadcrumb loses the chosen company | later: the browser’s Back keeps it |
| 2026-12-30 | S99 slice 5 | architect | scope-value | Later | S99-5-17 Split accounts-register.tsx | fixed in part (S99 slice 6: the cards, a row’s state and the window are their own files) |
| 2026-12-30 | S99 slice 6 | wording | wording | Should fix | S99-6-1 The window didn’t say who else holds an account, or whose a leaver’s account is now | fixed |
| 2026-12-30 | S99 slice 6 | wording | wording | Should fix | S99-6-2 Handed over read as if the person gave it away | fixed |
| 2026-12-30 | S99 slice 6 | tests | test-gap | Should fix | S99-6-3 The company “now” had no test for someone here with only an ended period or support link | fixed (shown to fail without the rule) |
| 2026-12-30 | S99 slice 6 | architect | duplicated-rule | Later | S99-6-4 The company-now rule is written again; one open-periods fragment, not mcSql | fixed (S99 slice 7: mcNowSql, tested against memberPlace) |
| 2026-12-30 | S99 slice 6 | architect | duplicated-rule | Later | S99-6-5 Row ids typed again in person-words.ts (with S99-2-24) | fixed |
| 2026-12-30 | S99 slice 6 | accessibility | accessibility | Later | S99-6-6 The hidden value split the visible words of Show in Needs attention | fixed |
| 2026-12-30 | S99 slice 6 | tests | test-gap | Later | S99-6-7 People named only through an extra or keptFor were untested | fixed (every name is checked, and one named only by keptFor; nobody is there through an extra alone, since a user is matched by a recorded email) |
| 2026-12-30 | S99 slice 6 | tests | test-gap | Later | S99-6-8 Which filter Show clears, and its status line, had no repo test | fixed for the line; the choice stays in the page |
| 2026-12-30 | S99 slice 6 | database, architect | scope-value | Later | S99-6-9 leftDays and openItWork are read again for everyone | fixed (S99 slice 7: read once and passed on) |
| 2026-12-30 | S99 slice 6 | ux | design-mismatch | Later | S99-6-10 State and advice on the right, unlike the screen, not in the sheet | fixed (in the sheet) |
| 2026-12-30 | S98 own heading, no Safety | wording, ux, architect | wording | Should fix | “Another truck: ask Jo about this one” didn’t say what to ask | fixed |
| 2026-12-30 | S98 own heading, no Safety | tests | test-gap | Should fix | The readers’ LOAD_GIVEN check passed whatever metadata was sent | fixed |
| 2026-12-30 | S98 own heading, no Safety | tests | test-gap | Later | No test read an event kept from when Safety was asked | fixed |
| 2026-12-30 | S98 own heading, no Safety | architect, ux, wording | design-mismatch | Later | The screens’ source and the sheet’s slice 8 notes still told the old way | fixed (said beside them) |
| 2026-12-30 | S98 own heading, no Safety | architect | scope-value | Later | Correcting only the truck asks for the hours tick again | kept: the user removed only Safety’s part |
| 2026-12-30 | S98 own heading, no Safety | engineer | deploy-overlap | Later | On staging the older web and the new API don’t fit for some minutes | accepted: staging only |

From S92 slice 4 (Dec 23):
- **deploy-overlap:** "Missing isn't null", now seen four times (S86 design, S87 slice 1, S92 design, S92 slice 4): parse a saved answer from main's API with each changed page's schema.
- **accessibility:** a Dialog with an input and no `focusTitle` fails, whatever its tone (S92 design, slices 1, 2 and 4, S89 slice 1b).
- **missing-state:** a table test over every dialog that makes a password or changes sign-in: a lost answer says "We don’t know if it worked", and each reload refusal offers Reload (S92 design, S92 slice 4).
- wording: snapshot the whole Try again dialog (first words, description, box, button) for each channel state × failure code (S93 slice 1, S93 slice 3)
- accessibility: a script that fails when a CardHeader has headingRef but no headingId, so a focused title always clears the top bar (S93 slice 3)
- test-gap: API tests that work out "today" with CURRENT_DATE or a UTC date fail from 7 PM Eastern; a check that refuses CURRENT_DATE in apps/api/test (CI on dev, Dec 23)

From S89 slice 2a (Dec 23):
- **accessibility:** build “Focus after a row’s button removes itself”, with a control that disables itself when pressed (S76 slice 5, S82, S84, S85, S87, S88, S93 design, S89 slice 2a).
- **accessibility:** the visual check fails on a button under 40px at 390px, cards included (S83 slice 2, S92 slice 1, S89 slices 1c and 2a).
- **wording:** a refusal code gives the same advice on the checklist, System health, the Overview and its own page (S85 slice 1, S90 slice 2, S93, S89 slices 1c and 2a).
- **test-gap:** a check that refuses CURRENT_DATE for a due day in API tests, or CI’s database session on another timezone (google-connections and google-actions, Dec 23).

From S89 slice 2b (Dec 23):
- **role-scope:** each MC fixture gets unique marker values (connection id, user name, email); the test calls every GET the emergency administrator may open and fails if one appears, with a number two accounts hold (S75 slice 1, S89 slice 2b).
- **late-response:** the “still the same” check for state written after an await, with a page’s account picker as a case (S76 slice 4 twice, S81 slice 5, S89 slices 2a and 2b).
- **wording:** the refusal-code table test covers the compare page too, and fails when an MC’s words mention the server’s settings or the main company’s account (S85 slice 1, S90 slice 2, S93, S89 slices 1c, 2a and 2b).

From S93 slice 4 (Dec 23):
- **missing-state:** a table test of alert kind × the record's state after it: the linked list's filter includes that record.
- **test-gap / demo-gap:** "Demo records keep what they send" also fails when an API answer's optional `.catch()` field is dropped (S81 slices 2 and 6, S86 slice 1, S93 slices 2 and 4).
- **test-gap:** a typed record over every alert kind saying which bell notice it leaves, or none, so a new kind fails typecheck until answered.

From the S94 design (Dec 24):
- **deploy-overlap:** "Missing isn't null", now also S94 design: parse a saved answer from main's API with each changed page's schema.
- **accessibility:** build "Focus after a self-removing button", filter and tab links included (now also S94 design).
- **accessibility:** the visual check fails on controls under 40px at 390px, checkbox labels included (now also S94 design).
- **duplicated-rule:** every security event kind has a tab and words; built with S94 slice 1.

From S94 slice 1 (Dec 24):
- **accessibility:** "Focus after a self-removing button" also with FilterBar's Clear and a page number.
- **accessibility:** at 390, scroll to a list's filter, change it, and fail if it leaves the screen; build it if this repeats.

From S94 slice 2 (Dec 24):
- **accessibility:** fail when a `CardHeader` has `headingRef` but no `headingId` (also S93 slice 3; safety/decision-card.tsx and safety/screening-card.tsx would fail too).
- **accessibility:** fail on a bare `text-sm` or `text-xs` on an input, select or textarea (`sm:text-sm` is fine).
- **accessibility:** "Focus after a self-removing button" also with a row action that removes its own row.
- **deploy-overlap:** "Missing isn't null", now also S94 slice 2.
- **demo-gap:** each list's reasons and states in one table, each needing a demo record (also S88 slice 1).

From S95 slice 1 (Dec 24):
- **accessibility:** the visual check fails on controls under 40px at 390px, checkbox labels included (now also S95 slice 1).
- **accessibility:** "Focus after a self-removing button" also with a dialog's Reload, which disables the button it came from.
- **stale-version:** each dialog's Reload says what is lost and returns the focus to where it was opened.
- **test-gap:** type removal fixtures as RemovalProfile, so a shared number without its value fails typecheck.
From the S89 guide correction (Dec 24):
- **missing-state / wording:** the refusal-code table test also checks that every failed or warning line of Test connection names an action (a step, a button or “tell the workspace’s developer”), not only a cause (S85 slice 1, S90 slice 2, S93, S89 slices 1c, 2a and 2b).
- **wording:** a hint or error saying “<name> tab (step N)” finds that name in step N of guideSteps; build it if it repeats.
- **deploy-overlap:** backup-image.yml builds the nightly copy's image, starts its tools, and locks and opens a file with two fresh age keys; built with S97 slice 1.
- **missing-state:** every hint for a tool's message is tested with the tool's real words; built for the nightly copy with S97 slice 1 (also S97 design).
- **privacy-scope:** a docs script that fails when `age -d` or `--decrypt` in docs/backups writes to a file or the screen (S97 design, S97 slice 1).

From the S98 design (Dec 28): name the existing rules to reuse (onHoldSql, driverLicenseRules, alertTargets) and put “may drive this unit” in one function; Add a cost from the estimate card; empty miles as miles × rate on Edit amounts.

From the S98 design, full pass (Dec 28): a recovery's own hold (reason, who, when) for disputes and before a claim is linked; empty the phone and place of drivers who were only asked, at Finished; final-step dialogs read their warning on opening; the Amounts card's headings as h3 and hidden words for “—”; the page's source order is the phone's, with both forms of Drivers asked rendered; “Clear” and “Cleared” clash with Safety's status; six small wordings (Give the load's "doesn't message anyone", Start saying you become its recovery manager, "Whoever pays the drivers does", the Safety card's "Couldn't deliver", "Driver didn't go", "Took over at"); name the helpers to reuse, for the second time (alertTargets, TOLD_HOW, uploadedPdf, ledTeams, mfaRequired); the screens' surnames are English words, and the invented company names should be checked against real carriers; if the map picture stays, bundle MapLibre and its style, allow only OpenFreeMap's host, a quiet style for each theme, labels always shown; one exported "who reads a recovery" helper for counts, search, the Claims row and the Safety card; an options route of its own for the MC and dispatcher pickers; receipts: the sweeper removes a cleared file, a page limit, an upload limit; integer cents with a cap, FOR NO KEY UPDATE, the recovery locked before drivers and before a claim; a group message when a reported load is marked as not needed.
From S95 slice 4 (Dec 28):
- **accessibility:** "Focus after a self-removing button" also presses each Google button and follow-up in an open window (S76 slice 5, S82, S84, S85, S87 to S89, S93 to S95).
- **design-mismatch:** the proposed window-and-dialog check opens each dialog and expects the window's title (the person) in its header (S95 design, S95 slice 4).
- **missing-state:** with the window scrolled down, press Check now and expect its answer in view (S95 slices 3 and 4).

From S95 slice 5 (Dec 28):
- **stale-version:** the proposed "every 409 that says Reload has a Reload button" check also accepts a page that refreshes itself and keeps the typed text (S92, S95 slices 1, 3 and 5).
- **late-response:** the proposed window check also follows a Co-driver ticket link from a scrolled page outside IT tasks and expects the title in view (S95 slices 3 and 5).

From S98 slice 5b (Dec 29):
- **missing-state:** the proposed "expect its answer in view" check also presses Estimate miles: at 390px and 1366x768 a refused press shows its reason on screen (S95 slices 3 and 4, S98 slice 5b).
- **wording:** one test runs a carrier, a driver and a missing name through every place Load recovery names a holder (S98 slice 5a pass 2 and 5b).

From S99 design (Dec 29):
- **role-scope:** the proposed "unique marker values per MC" test also covers the register's new route, read as the emergency administrator (S75 slice 1, S89 slice 2b).
- **duplicated-rule:** a table test of register state × read state: the compare kind, the register's list and the home count agree (S85 slice 2, S87 slice 2); part of S99 slice 1.
- **missing-state:** a typed list of the Needs you row keys that says whether each goes to the plan; build it if it repeats.
- **design-mismatch:** a small check that the sample people in one section's screens agree: the same email or number has the same holder on every screen (S99 all groups).

From S99 slice 1 (Dec 29):
- **duplicated-rule:** "One condition for a Google connection that is read" also fails when keyRefusedAt and testPassedAt are turned into a reason outside pausedReason (S87 slices 1 and 2, S89 slice 2a, S99 slice 1).
- **accessibility:** "Focus after a self-removing button" also covers Read now when the answer replaces its block with an alert.
- **wording:** the refusal-code table test also compares the paused words of the Google and RingCentral compare pages.
- **duplicated-rule:** last-read.spec.ts is the table of register state and read state for the two shared functions; slice 2 extends it to the compare kind, the register's list and the home count.
- **test-gap:** a test that stamps an answer now() right after a read stamped now() passes only within the same millisecond; give answers an explicit distance.

From S99 slice 2 (Dec 29):
- **role-scope:** run route-roles.integration in npm run check:branch by name, since branches have no CI (S95 slice 2, S99 slice 2).
- **role-scope:** built for the register: the emergency administrator's answers are compared with and without RingCentral's copy (register-says.integration); the same for the other pages they read (S75 slice 1, S89 slice 2b).
- **missing-state:** every Check by hand row in the lineOf table has a button, a named other half or an instruction, and the save accepts each offered answer (S99 design, S99 slice 2).
- **wording:** built for own-user rows (says-words.test.ts): reason × own user × people here; no row says both on and off, or both on and don't turn it off (S99 slices 1 and 2).

From S98 slice 6 (Dec 29):
- **design-mismatch:** a script that fails on an `<a href>` to a web server `/file` or `/download` route; use the shared viewer or `DownloadButton`.
- **limit-accounting, test-gap:** every limited route's refusals go through `expectRefusalSpendsNothing`, receipts included (S76 slice 2, S98 slices 4, 5a and 6).
- **accessibility:** the proposed “controls under 40px at 390px” also covers file buttons (S94 design, S95 slice 1, S98 slice 6).
- **db-integrity:** one shared test helper that makes a commit's answer fail after saving, and expects the row and its file to stay; build it if it repeats.
- **duplicated-rule:** built for the register: the save refuses while the other half is on, for a leaver’s row, one a removal closed, one answered for and a company mailbox (register-says.spec, S99 slice 3).
- **accessibility:** the visual check opens windows at 390px with a 45-character address and fails when the title meets the close button (S99 slices 1 and 3).
- **test-gap:** every optional DTO field the web sends is posted once over HTTP (S90 slices 1 and 2, S99 slice 3).

From S99 checks off (Dec 30):
- **role-scope:** route-roles.integration in npm run check:branch by name: missed again on a branch (S95 slice 2, S99 slice 2, S99 checks off).
- **accessibility:** a link to a card with an id expects its title below the sticky header; a script check for `scroll-mt-20` on cards with an id.

From S99 slice 5 (Dec 30):
- **test-gap:** the demo records test fails when a field a schema marks `.optional().catch(…)` is missing from the demo’s answer, unless it is on a short named list (S99 slice 1, S99 slice 5).
- **test-gap:** a lint rule against `expect.any(Number)` on count fields in the API suites (S99 slices 1, 2 and 5).
- **accessibility:** the proposed “controls under 40px at 390px” was met again (S99 slice 5): worth building now.

From S99 slice 6 (Dec 30):
- **wording:** a table test over account state × holder here or left × another holder here: a leaver’s row never reads only “In use”, and “Held by N people” names the others (S99 slices 1, 2 and 6; its main cases are in person-words.test.ts).
- **duplicated-rule, test-gap:** one API table test of the company someone works at now, run against readPeople and memberPlace (S99 slices 5 and 6); with slice 7’s one rule.

From S99 slice 7 (Dec 30):
- **missing-state:** render the register on each tab, then again without `says`, and expect Needs attention, not an error; or a lint rule against non-null assertions in apps/web/src/features (S99-4-3, S99-7-2).
- Built with slice 7, in demo-records.test.ts: what the API says is missing is exactly what the row can’t show (S99-6-7, S99-7-3), and every person’s company is in the Company list (S99-5-7, S99-5-8, S99-7-4).
- **accessibility:** at 390px, fail when a badge’s text is wider than its box, and open each `?list=` link and expect the chosen list to be named in view (S81 slice 2, S86 slice 1, S99-8-5, S99-8-6).
- **missing-state:** every Check by hand row has a button or an instruction, also for accounts of someone still here (S99-8-4).
- **wording:** a table test over left or still here × every count, title and tile: never "left" of someone here (S99-8-3, S99-8-7, S99-8-10).
- **wording:** a lint rule against `toLocaleDateString('en-CA')` with no `timeZone` in apps/web/src (S99-8-8).

### Section 101 design, one layout for long forms (Dec 30)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 30 | S101 design | ux, accessibility, architect | missing-state | Should fix | S101-D-1: warnings above the fields that trigger them; phone and truck matches not placed | fixed |
| Dec 30 | S101 design | accessibility | accessibility | Should fix | S101-D-2: moved warnings might not be read out | fixed in the sheet |
| Dec 30 | S101 design | ux | missing-state | Should fix | S101-D-3: a refused save wasn't drawn | fixed |
| Dec 30 | S101 design | wording | wording | Should fix | S101-D-4 to 6: a wrong example, two changed messages, a second name for Price and miles | fixed |
| Dec 30 | S101 design | wording, architect | design-mismatch | Should fix | S101-D-7: load number required in Edit details; the first stop's labels not named | fixed |
| Dec 30 | S101 design | architect | scope-value | Should fix | S101-D-8 and 9: an automatic check that can't count well; Add unit listed as too narrow | fixed; the check is the user's decision |

### Section 101 slice 1, Load recovery's three forms (Dec 30)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 30 | S101 slice 1 | architect | scope-value | Later | S101-1-1: the shared parts need a group description and a place beside the refusal for the next two forms | slice 2 |
| Dec 30 | S101 slice 1 | engineer, accessibility | accessibility | Later | S101-1-2: on one column a late warning can move the fields after it on an iPhone | open, staging test |
| 2026-12-30 | S99 slice 9 | engineer, database | db-integrity | Should fix | S99-9c-1 A Google read ending after its checks went off deleted every kept-on mark | fixed |
| 2026-12-30 | S99 slice 9 | ux | missing-state | Should fix | S99-9c-2 A refused Mark as known on Compared with Google kept its button and asked to discard the reason | fixed |
| 2026-12-30 | S99 slice 9 | accessibility | accessibility | Should fix | S99-9c-3 Closing or saving Mark as known on Compared with Google lost the focus | fixed |
| 2026-12-30 | S99 slice 9 | ux | design-mismatch | Should fix | S99-9c-4 A kept row's read line was bold, not grey as approved | fixed |
| 2026-12-30 | S99 slice 9 | tests | test-gap | Should fix | S99-9c-5 Keep it on was never saved for the main company's Google in a test | fixed |
| 2026-12-30 | S99 slice 9 | ux, wording | wording | Later | S99-9c-6 After Don't keep it on, the line says Needs attention even if the account was turned off meanwhile | open: approved words |
| 2026-12-30 | S99 slice 9 | ux | missing-state | Later | S99-9c-7 The failed-undo alert stays after a company, Show or People change | fixed |
| 2026-12-30 | S99 slice 9 | accessibility | accessibility | Later | S99-9c-8 The failed-undo alert may be off screen on a phone | fixed |
| 2026-12-30 | S99 slice 9 | wording | wording | Later | S99-9c-9 "Nothing changed for" also shows when the answer was lost | open: approved words |
| 2026-12-30 | S99 slice 9 | wording | wording | Later | S99-9c-10 The compare pages' help on Keep it on is hard to follow and doesn't name the menu item | fixed |
| 2026-12-30 | S99 slice 9 | architect | duplicated-rule | Later | S99-9c-11 The page repeats the API's "changed meanwhile" words | fixed |
| 2026-12-30 | S99 slice 9 | tests | test-gap | Later | S99-9c-12 Two endings and an open setup are untested for Keep it on | fixed, except kept open for someone: its holders change with it |
| 2026-12-30 | S99 slice 9 | accessibility | missing-state | Later | S99-9c-13 (pass 2, older) On Compared with Google a failed Not known any more says nothing | open |

### Section 101 slice 2, Add one person and Add one existing driver (Dec 30)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 30 | S101 slice 2 | engineer, ux | accessibility | Should fix | S101-2-1: after a same-name refusal, Enter in a field pressed "They're different people, add them" (older than the slice) | fixed |
| Dec 30 | S101 slice 2 | engineer, ux | design-mismatch | Should fix | S101-2-2: an unanswered question in Accounts was said at the top and took the focus there | fixed |
| Dec 30 | S101 slice 2 | ux | accessibility | Should fix | S101-2-3: the notes on whose an email or number is or was weren't read out (older than the slice) | fixed |
| Dec 30 | S101 slice 2 | engineer, ux | missing-state | Later | S101-2-4: "different people" could stand under a refusal it doesn't answer | fixed |
| Dec 30 | S101 slice 2 | ux | accessibility | Later | S101-2-5: a small answer button on a phone; a group's description not linked to the group | fixed |
| Dec 30 | S101 slice 2 | staging test | wording | Should fix | S101-2-6: two people with the same first name couldn't be told apart in "Whose is it?" (older than the slice) | fixed |
| Dec 30 | S101 slice 2 | staging test | wording | Should fix | S101-2-7: a form for one person or driver said "This row is left out", a file's words (older than the slice) | fixed |
| Dec 30 | S101 slice 2 | staging check | missing-state | Later | S101-2-8: once, a setup clicked on IT tasks (GM, 390px) did not open its window within 45 seconds; opened 6 of 6 times when tried again, cause not known, page not touched by this slice | open, watch the next staging check |
| Dec 31 | S98 one name, Started | engineer, privacy | privacy-masking | Later | S98-N-1: a filler typed as a driver's name ("Unknown") goes on the list of names hidden from Claude, so that word is hidden everywhere | fixed Dec 31 |
| Dec 31 | S98 one name, Started | ux, engineer | wording | Later | S98-N-2: the busy warning compares whole names, so two drivers with one same name match and "Sam" doesn't match "Sam Rivera" | fixed Dec 31 |

### Section 102 design, Can also run load recoveries (Dec 31)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S102 design | architect | role-scope | Should fix | S102-D-1: one rule for access and for "is a recovery manager" would alert the GM and administrators and limit their clearing | fixed in the sheet and screens |
| Dec 31 | S102 design | security, database, architect | role-scope | Should fix | S102-D-2: IT turning a sign-in on gives the tick back; stepping down stops the recovery work | fixed in the sheet and screens |
| Dec 31 | S102 design | security, architect | security-boundary | Should fix | S102-D-3: how the tick passes the guard isn't stated | fixed in the sheet and screens |
| Dec 31 | S102 design | architect | duplicated-rule | Should fix | S102-D-4: two-step, alerts and account fields decide by role alone | fixed in the sheet and screens |
| Dec 31 | S102 design | privacy | privacy-scope | Should fix | S102-D-5: the map's authorization doesn't cover people with the tick | fixed in the sheet and screens |
| Dec 31 | S102 design | privacy | privacy-scope | Should fix | S102-D-6: the health-reason change isn't marked to confirm | fixed in the sheet and screens |
| Dec 31 | S102 design | accessibility, ux, wording | missing-state | Should fix | S102-D-7: a role or status change removes access silently; the 400 names a hidden tick | fixed in the sheet and screens |
| Dec 31 | S102 design | ux, wording, accessibility | missing-state | Should fix | S102-D-8: never ticked, two-step already on and Add aren't drawn; the changing line isn't announced | fixed in the sheet and screens |
| Dec 31 | S102 design | wording, privacy | wording | Should fix | S102-D-9: the tick's lines are true only for a team lead and leave out phones, place and receipts | fixed in the sheet and screens |
| Dec 31 | S102 design | security, ux, wording, architect | security-boundary | Should fix | S102-D-10: only with B, changing the dispatcher gets around the limit; hand-over and words unclear | fixed in the sheet and screens |
| Dec 31 | S102 design | ux, wording, architect | missing-state | Should fix | S102-D-11: the Recovery manager filter is missing when only the tick is held | fixed in the sheet and screens |
| Dec 31 | S102 design | accessibility | missing-state | Later | S102-D-12: a 403 leaves the dialog with no Reload | fixed in the sheet and screens |
| Dec 31 | S102 design | wording, ux | missing-state | Later | S102-D-13: no count of open recoveries or call to take over | fixed in the sheet and screens |
| Dec 31 | S102 design | database | deploy-overlap | Later | S102-D-14: putting the previous release back isn't covered | fixed in the sheet and screens |
| Dec 31 | S102 design | architect | demo-gap | Later | S102-D-15: a second Team lead in the demo costs more than stated | fixed in the sheet and screens |
| Dec 31 | S102 design | wording | wording | Later | S102-D-16: history and reason hint don't use the tick's words | fixed in the sheet and screens |
| Dec 31 | S102 design | accessibility | accessibility | Later | S102-D-17: the shared Checkbox's name includes its description | open (Later) |
| Dec 31 | S102 design | ux | scope-value | Later | S102-D-18: My team filter and a line on My team | open (Later) |

### Section 102 slice 1, Can also run load recoveries (Dec 31)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S102 slice 1 | security, database, engineer | stale-version | Should fix | S102-1: the window sent the tick on every save, so an older page gave back one that was taken away | fixed |
| Dec 31 | S102 slice 1 | security | role-scope | Should fix | S102-2: someone who stopped leading before their leave kept the tick, and IT turning them on brought it back | fixed |
| Dec 31 | S102 slice 1 | accessibility | accessibility | Should fix | S102-3: IT's Turn off window didn't read out the warning about load recoveries | fixed |
| Dec 31 | S102 slice 1 | wording | wording | Should fix | S102-4: the line about open recoveries named only another recovery manager, not the GM or an administrator | fixed |
| Dec 31 | S102 slice 1 | ux | missing-state | Should fix | S102-5: nothing was said when a recovery manager by role loses load recovery with open ones | fixed |
| Dec 31 | S102 slice 1 | ux | demo-gap | Should fix | S102-6: IT's Turn off window with the warning couldn't be opened in the demo | fixed |
| Dec 31 | S102 slice 1 | architect | duplicated-rule | Should fix | S102-7: Staff accounts counted open recoveries with its own copy of the rule | fixed |
| Dec 31 | S102 slice 1 | tests | test-gap | Should fix | S102-8: leaving with the tick, on and already off, had no test | fixed |
| Dec 31 | S102 slice 1 | tests | test-gap | Should fix | S102-9: approving their own team's load, and not clearing what their approval names, had no test | fixed |
| Dec 31 | S102 slice 1 | tests | test-gap | Should fix | S102-10: stopping during a leave had no test | fixed |
| Dec 31 | S102 slice 1 | engineer, architect | db-integrity | Later | S102-11: saving an account deleted a view-only department this release doesn't know | fixed |
| Dec 31 | S102 slice 1 | wording, ux | wording | Later | S102-12: a new tick on an inactive account said they are asked to sign in again | fixed |
| Dec 31 | S102 slice 1 | tests | test-gap | Later | S102-13: a refused role change with the tick, the menu's number, the reason's text and the rollback with an inactive account had no test | fixed |
| Dec 31 | S102 slice 1 | architect | docs | Later | S102-14: dispatch.md didn't say that these sign-ins also take the tick away | fixed |
| Dec 31 | S102 slice 1 | wording | wording | Later | S102-15: Settings › Sign-in says everyone but administrators chooses two-step for themselves (older than the slice) | open (Later) |
| Dec 31 | S102 slice 1 | ux | missing-state | Later | S102-16: IT's window doesn't say how many open recoveries still name the person | open (Later) |
| Dec 31 | S102 slice 1 | ux | missing-state | Later | S102-17: the line counts the open recoveries but does not say which ones | open (Later) |
| Dec 31 | S102 slice 1 | architect | scope-value | Later | S102-18: whether the tick survives a leave is read from the history | open (Later) |
| Dec 31 | S102 slice 1 | judge | test-gap | Later | S102-19: sending the tick only when it was changed had no test | fixed |
| Dec 31 | S102 slice 1 | judge | test-gap | Later | S102-20: saving an account keeps a department this release doesn't know, with no test | fixed |

Additions from section 103's design (Dec 31):
- accessibility: extend the proposed window check: after any window opened from a row closes, the focus is on that row's link or button, never the page body (seen in: S87 slice 1, S92 slice 1, S89 slice 1b).
- missing-state: with S103 slice 1, a web test of the shared row: presses on a button, a marked group, a window inside the row and selected text don't open it; a plain cell and a Status badge do (S103-1, S103-6). Built in slice 1: apps/web/src/components/row-open.test.ts.
- design-mismatch: a script that compares a screen's tab and badge words with the web's label maps (seen in: S99-3-9, S102-V-6, a loose match).

### Section 102 slice 2 design, View Load recovery (Dec 31)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S102 slice 2 design | privacy, security, architect | privacy-scope | Should fix | S102-V-1: the fields and history steps a viewer gets were not named: notes, reasons, the count of drivers asked | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | privacy | privacy-scope | Should fix | S102-V-2: the tick didn't say that viewers see what went wrong, which can be an accident or a police stop | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | architect, security | duplicated-rule | Should fix | S102-V-3: the sheet allowed a second copy of the reading query, or widening who may report | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | database, architect | deploy-overlap | Should fix | S102-V-4: an older page takes the tick off, the web had no order, and an older release put back was not covered | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | wording, ux, accessibility | missing-state | Should fix | S102-V-5: a team lead with and without the slice 1 tick read two opposite things; the state was not drawn | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | ux, wording | design-mismatch | Should fix | S102-V-6: the Never part of view-only access box was missing | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | ux, accessibility, architect | missing-state | Should fix | S102-V-7: the empty list told viewers to use a button they don't have | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | ux, wording | wording | Should fix | S102-V-8: the no-access page would have called load recovery Safety | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | ux | design-mismatch | Should fix | S102-V-9: a recovery's page lacked You can look, not change and the way back | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | accessibility | accessibility | Should fix | S102-V-10: four departments in one label run off a phone | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | privacy | privacy-scope | Later | S102-V-11: no files choice for this department was not stated | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 design | architect | demo-gap | Later | S102-V-12: the cost of the demo menu copy was not stated | fixed in the sheet and screens |
| Dec 31 | S102 slice 2 | privacy, engineer | privacy-scope | Should fix | S102-B-1: an Edit details of only a phone, the exact place, a note, a reason or the claim still gave a viewer a "Details changed" step | fixed |
| Dec 31 | S102 slice 2 | database | deploy-overlap | Should fix | S102-B-2: the deploy and rollback warnings were only in the sheet, so the release list didn't show them | fixed |
| Dec 31 | S102 slice 2 | tests | test-gap | Should fix | S102-B-3: a tick left on a team lead or manager counting for nothing had no test | fixed |
| Dec 31 | S102 slice 2 | tests | test-gap | Should fix | S102-B-4: a cleared note's step staying hidden from a viewer had no test | fixed |
| Dec 31 | S102 slice 2 | tests | test-gap | Later | S102-B-5: refused ticks asserted only 400, not the reason or that nothing was saved or recorded | fixed |
| Dec 31 | S102 slice 2 | architect | duplicated-rule | Later | S102-B-6: the web's roles that include load recovery were typed out twice | fixed |
| Dec 31 | S102 slice 2 | tests | test-gap | Later | S102-B-7: View only's landing page, the claims manager and the emergency administrator weren't covered for this tick | fixed |
| Dec 31 | S102 slice 2 | tests | test-gap | Later | S102-B-8: load-recovery-search.ts had no unit test | fixed |
| Dec 31 | S102 slice 2 | architect | duplicated-rule | Later | S102-B-9: andList repeats listed (now one) and several older private copies | open (Later): the older copies |
| Dec 31 | S102 slice 2 | architect | scope-value | Later | S102-B-10: viewDepartments on every GET /users row is only for the deploy overlap; remove it once no older API can answer | open (Later) |
| Dec 31 | S102 staging test | Claude | unhandled-state | Should fix | S102-T-1: after Reload, someone who lost the tick met a bare 404 on a load that isn't their team's; now the page says it isn't available, with a way back | fixed |

### Section 104 design, Setup links (Dec 31)

Nothing is built: each row is a gap in the drawing or the rules sheet. Report: docs/reviews/section-104-sign-up-links-design.md.

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S104 design | security, architect, database | security-boundary | Should fix | S104-D-1: the sheet didn't state the account's password state while a link waits, or what Google sign-in answers | fixed in the design |
| Dec 31 | S104 design | privacy | privacy-scope | Should fix | S104-D-2: the sheet didn't cover a setup message forwarded to the help bot | fixed in the design |
| Dec 31 | S104 design | security | security-boundary | Should fix | S104-D-3: the planned signed-in check covered opening, not saving | fixed in the design |
| Dec 31 | S104 design | security, database | security-boundary | Should fix | S104-D-4: the planned save didn't list ending sessions, the history row or the lock order | fixed in the design |
| Dec 31 | S104 design | security, privacy | security-boundary | Should fix | S104-D-5: the planned routes and how the secret is sent were not named | fixed in the design |
| Dec 31 | S104 design | security, architect, ux | role-scope | Should fix | S104-D-6: slice 1 had no rule for someone with a link who becomes an administrator | fixed in the design |
| Dec 31 | S104 design | database | missing-state | Should fix | S104-D-7: No link could show for someone who has a password | fixed in the design |
| Dec 31 | S104 design | architect, database | stale-version | Should fix | S104-D-8: the 10-minute warning wasn't defined across links and passwords | fixed in the design |
| Dec 31 | S104 design | ux, accessibility, wording | missing-state | Should fix | S104-D-9: checking and unreachable weren't drawn; two causes shared one card | fixed in the design |
| Dec 31 | S104 design | accessibility | missing-state | Should fix | S104-D-10: password errors and saving weren't drawn | fixed in the design |
| Dec 31 | S104 design | wording | wording | Should fix | S104-D-11: the stopped link's reason was untrue for a cancelled link or an account that is off | fixed in the design |
| Dec 31 | S104 design | ux | missing-state | Should fix | S104-D-12: New link beside unsaved changes would make a link that the save ends | fixed in the design |
| Dec 31 | S104 design | ux, database | missing-state | Should fix | S104-D-13: adding someone as Inactive promised a link | fixed in the design |
| Dec 31 | S104 design | ux | design-mismatch | Should fix | S104-D-14: the link window's main button closed it instead of copying | fixed in the design |
| Dec 31 | S104 design | wording | wording | Should fix | S104-D-15: the message's deadline had no time zone | fixed in the design |
| Dec 31 | S104 design | privacy, wording | wording | Should fix | S104-D-16: screens stated who used or sent a link, which can't be known | fixed in the design |
| Dec 31 | S104 design | accessibility, wording | accessibility | Should fix | S104-D-17: only a short toast said a link had ended, with wrong advice for an account that is off | fixed in the design |
| Dec 31 | S104 design | wording, ux | missing-state | Should fix | S104-D-18: what New link shows afterwards wasn't drawn | fixed in the design |
| Dec 31 | S104 design | accessibility | accessibility | Should fix | S104-D-19: no rule for focus when the pressed button disappears | fixed in the design |
| Dec 31 | S104 design | ux | design-mismatch | Should fix | S104-D-20: the drawn list lacked Also views and the role filter | fixed in the design |
| Dec 31 | S104 design | ux, wording | missing-state | Should fix | S104-D-21: reset links had no waiting, expired or cancelled words | fixed in the design |
| Dec 31 | S104 design | ux | missing-state | Should fix | S104-D-22: slice 3 had no screen | fixed in the design |
| Dec 31 | S104 design | architect | scope-value | Later | S104-D-23: slice 1 looks bigger than 3 days | fixed (the slice is split in two) |
| Dec 31 | S104 design | architect | scope-value | Later | S104-D-24: Cancel link may not be needed | fixed (no Cancel link) |
| Dec 31 | S104 design | ux | missing-state | Later | S104-D-25: an expired link is noticed only in the list | open (Later) |
| Dec 31 | S104 design | privacy | privacy-scope | Later | S104-D-26: no end stated for the link's row | fixed in the design |
| Dec 31 | S104 design | database | migration-rollback | Later | S104-D-27: the planned rollback also refuses for accounts that are off | fixed in the design |
| Dec 31 | S104 design | security | security-boundary | Later | S104-D-28: the refusal for your own account wasn't listed | fixed in the design |
| Dec 31 | S104 design | architect | scope-value | Later | S104-D-29: no date for removing the old password fields | fixed in the design |
| Dec 31 | S104 design | accessibility | accessibility | Later | S104-D-30: password manager fields weren't mentioned | fixed in the design |
| Dec 31 | S104 design | wording | wording | Later | S104-D-31: two lines could name the next step better | fixed in the design |
| Dec 31 | S104 design (fixes) | security, database, privacy | missing-state | Should fix | S104-D-32: clearing a used link’s hash would have hidden the page that says it was already used | fixed in the design |
| Dec 31 | S104 design (fixes) | architect, security | security-boundary | Should fix | S104-D-33: Sign in with Google was covered while a reset link waits, not after it ended | fixed in the design |
| Dec 31 | S104 design (fixes) | architect, privacy | deploy-overlap | Should fix | S104-D-34: the message for a used administrator link needed its own words, so a new alert kind, against the sheet’s no quiet time | fixed in the design |
| Dec 31 | S104 design (fixes) | accessibility, ux | wording | Should fix | S104-D-35: unsaved changes always said saving ends the link; a name change doesn’t | fixed in the design |
| Dec 31 | S104 design (fixes) | wording | wording | Should fix | S104-D-36: the Reset window didn’t say Google sign-in stops too, and a new reset link had no title | fixed in the design |
| Dec 31 | S104 design (fixes) | ux | design-mismatch | Should fix | S104-D-37: the message after a save had a second main button beside Add staff member | fixed in the design |

### Section 104 design again, Sign-up links (Dec 31)

The user chose one link per person that the person fills in, so the design was drawn again. The rows above belong to the first drawing.

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S104 design (sign-up links) | security | security-boundary | Should fix | S104-D-38: approval couldn't tell a stranger's sign-up from the real person's | fixed in the design |
| Dec 31 | S104 design (sign-up links) | accessibility, ux, wording | design-mismatch | Should fix | S104-D-39: Review had the safety check last, no load recovery tick, and didn't say Approve gives access | fixed in the design |
| Dec 31 | S104 design (sign-up links) | security, architect | role-scope | Should fix | S104-D-40: the roles a link can be for were a list of exceptions with no single owner | fixed in the design |
| Dec 31 | S104 design (sign-up links) | security | role-scope | Should fix | S104-D-41: an IT specialist could start from a link | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux, accessibility, wording | missing-state | Should fix | S104-D-42: a failure on Send wasn't said to keep the form | fixed in the design |
| Dec 31 | S104 design (sign-up links) | wording, ux | missing-state | Should fix | S104-D-43: a corrected email left the person signing in with the wrong one | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux, database, architect | missing-state | Should fix | S104-D-44: what a used link answers after 7 days or approval wasn't settled | fixed in the design |
| Dec 31 | S104 design (sign-up links) | wording, ux | wording | Should fix | S104-D-45: pages said the link still works without checking it | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux | missing-state | Should fix | S104-D-46: no way forward for someone without a work email | fixed in the design |
| Dec 31 | S104 design (sign-up links) | accessibility | accessibility | Should fix | S104-D-47: focus and announcements not stated for page changes and rows that go | fixed in the design |
| Dec 31 | S104 design (sign-up links) | database, architect | duplicated-rule | Should fix | S104-D-48: Approve can't use UsersService.create as it is | fixed in the design |
| Dec 31 | S104 design (sign-up links) | privacy, database, architect | privacy-scope | Should fix | S104-D-49: the daily clean-up named doesn't exist | fixed in the design |
| Dec 31 | S104 design (sign-up links) | privacy, database | privacy-scope | Should fix | S104-D-50: the note outlived a cancelled or expired link | fixed in the design |
| Dec 31 | S104 design (sign-up links) | privacy | privacy-scope | Should fix | S104-D-51: a link forwarded to the help bot would be kept on a ticket | fixed in the design |
| Dec 31 | S104 design (sign-up links) | privacy | privacy-masking | Should fix | S104-D-52: names of waiting sign-ups not in knownNames | fixed in the design |
| Dec 31 | S104 design (sign-up links) | security | security-boundary | Should fix | S104-D-53: the public page shared staff's sign-in limit | fixed in the design |
| Dec 31 | S104 design (sign-up links) | security | security-boundary | Should fix | S104-D-54: the promised Google offer only follows a forced password change | fixed in the design |
| Dec 31 | S104 design (sign-up links) | database | deploy-overlap | Should fix | S104-D-55: sign-ups had no route of their own; GET /users is a bare array | fixed in the design |
| Dec 31 | S104 design (sign-up links) | database | migration-rollback | Should fix | S104-D-56: the rollback could lose unused links and finished rows | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux, wording | missing-state | Should fix | S104-D-57: an inactive account with the same email was a dead end | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux | missing-state | Should fix | S104-D-58: the 14-day deletion wasn't shown | fixed in the design |
| Dec 31 | S104 design (sign-up links) | database, wording, architect | missing-state | Should fix | S104-D-59: the Telegram message could reach nobody, and "your link" was untrue for others | fixed in the design |
| Dec 31 | S104 design (sign-up links) | wording | wording | Should fix | S104-D-60: Safety role names weren't the workspace's | fixed in the design |
| Dec 31 | S104 design (sign-up links) | wording | wording | Should fix | S104-D-61: "Who is it for?" asked for a name | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux | design-mismatch | Should fix | S104-D-62: the menu count wasn't drawn | fixed in the design |
| Dec 31 | S104 design (sign-up links) | accessibility | accessibility | Should fix | S104-D-63: Cancel link's accessible name lacked its visible words and repeated | fixed in the design |
| Dec 31 | S104 design (sign-up links) | architect | scope-value | Later | S104-D-64: slice 1 looks bigger than 3 days | fixed in the design |
| Dec 31 | S104 design (sign-up links) | security | security-boundary | Later | S104-D-65: shared, cancelled and declined links leave no Security history | fixed in the design |
| Dec 31 | S104 design (sign-up links) | architect | scope-value | Later | S104-D-66: the personal-email warning needs a provider list | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux | missing-state | Later | S104-D-67: the approval message shows once, and the approver may not be the sharer | fixed in the design |
| Dec 31 | S104 design (sign-up links) | ux | missing-state | Later | S104-D-68: many unused links push the staff list down | fixed in the design |
| Dec 31 | S104 design (sign-up links) | database | db-integrity | Later | S104-D-69: hashing outside the transaction not stated | fixed in the design |
| Dec 31 | S104 design (sign-up links) | wording | wording | Later | S104-D-70: Add by hand renamed without saying so; "You're approved" differs from the screen | fixed in the design |
| Dec 31 | S104 design (sign-up links) | accessibility | accessibility | Later | S104-D-71: autofill values not mentioned | fixed in the design |
| Dec 31 | S104 design (sign-up links) | privacy | privacy-scope | Later | S104-D-72: backup copies not mentioned | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | security, architect, database | limit-accounting | Should fix | S104-D-73: a wrong code counted inside the refused approval would be undone, so 5 tries never ended | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | accessibility | accessibility | Should fix | S104-D-74: a failed send and the end of the tries were not read out | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | accessibility | missing-state | Should fix | S104-D-75: how a code may be typed (capitals, spaces, too short) was not stated | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | privacy | privacy-masking | Should fix | S104-D-76: a name typed in small letters would not join the hidden names | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | wording | wording | Should fix | S104-D-77: Check if it was sent also sends; now Send again | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | wording | wording | Should fix | S104-D-78: the wrong code warning missed the person who has no code | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | ux, security | late-response | Should fix | S104-D-79: after a lost answer the fields could still be changed | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | ux | design-mismatch | Should fix | S104-D-80: the load recovery tick was drawn without what it gives | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | database | db-integrity | Later | S104-D-81: the locked check did not compare the code when the first send was still saving | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | security | limit-accounting | Later | S104-D-82: made-up links could use up the limit for all sends | fixed in the design |
| Dec 31 | S104 design (sign-up links), pass 2 | privacy | privacy-scope | Later | S104-D-83: "never stored" left out that the code is kept as a hash | fixed in the design |

### Section 103 design, Rows open their record (Dec 31)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S103 design | accessibility, architect, ux | missing-state | Should fix | S103-1: the quiet area followed the table's action mark, which is on Status badges and missing on contact controls | fixed in the sheet and screens |
| Dec 31 | S103 design | ux | missing-state | Should fix | S103-2: nothing showed that a row opens once its button is removed | fixed in the sheet and screens |
| Dec 31 | S103 design | wording | wording | Should fix | S103-3: Applications' name is not a link today, so the rule left no way in | fixed in the sheet and screens |
| Dec 31 | S103 design | architect, ux | design-mismatch | Should fix | S103-4: Getting ready's name and Open go to different places | fixed in the sheet |
| Dec 31 | S103 design | wording, ux | wording | Should fix | S103-5: Next step words were invented and "Open" had no replacement | fixed in the sheet and screens |
| Dec 31 | S103 design | architect | missing-state | Should fix | S103-6: a press inside a window opened from a row would open the row | fixed in the sheet |
| Dec 31 | S103 design | ux, accessibility, architect | scope-value | Should fix | S103-7: rows that press a button need a second set of rules and lose the focus | fixed: not now by default |
| Dec 31 | S103 design | architect, ux, wording | design-mismatch | Should fix | S103-8: Open unit and the connections' other Open buttons were not listed | fixed in the sheet |
| Dec 31 | S103 design | accessibility, architect | accessibility | Should fix | S103-9: no focus ring drawn on return from a task | fixed in the sheet and screens |
| Dec 31 | S103 design | wording | wording | Should fix | S103-10: "Buttons that go", "stays as it is", the register's tabs and Replace key were unclear or wrong | fixed in the sheet and screens |
| Dec 31 | S103 design | wording, ux | design-mismatch | Should fix | S103-11: screens drew badges, tabs and columns the pages don't have | fixed in the screens |
| Dec 31 | S103 design | architect | missing-state | Later | S103-12: middle button and double-click need a browser test | tried in Chrome and Edge Dec 31; Firefox and Safari are steps of the staging list |
| Dec 31 | S103 design | wording, ux | wording | Later | S103-13: some lists are hard to find from their names; view-only Units not named | fixed in the sheet and screens |
| Dec 31 | S103 design | ux | design-mismatch | Later | S103-14: Supports and updaters is in neither list | fixed in the sheet |
| Dec 31 | S103 design | accessibility | design-mismatch | Later | S103-15: phone screens draw tabs where the page has a select | fixed in the screens |
| Dec 31 | S103 design | architect | scope-value | Later | S103-16: one listener for the workspace instead of one per table | fixed: the shell starts one |
| Dec 31 | S103 design, pass 2 | ux | missing-state | Should fix | S103-17: a working connection lost Open and showed only its More menu | fixed in the sheet: the arrow |
| Dec 31 | S103 design, pass 2 | wording | wording | Should fix | S103-18: "Waiting for scans" is untrue when the catch-up link has run out | fixed in the sheet and screens |
| Dec 31 | S103 design, pass 2 | wording | design-mismatch | Should fix | S103-19: the Claims phone screen drew a shorter status than the real one | fixed in the screens |

### Section 103 slice 1, Rows open their record (Dec 31)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S103 slice 1 | engineer, ux | missing-state | Should fix | S103-20: a near miss in the Contact cell opened the person: padding not quiet, and no quiet area with only a Telegram handle | fixed |
| Dec 31 | S103 slice 1 | engineer, architect, accessibility, ux | missing-state | Should fix | S103-21: the Actions cell of decided promotions was dead in a lit row | fixed |
| Dec 31 | S103 slice 1 | tests | test-gap | Should fix | S103-22: the middle button's refusals had tests that couldn't fail | fixed |
| Dec 31 | S103 slice 1 | tests | test-gap | Should fix | S103-23: no double-click step or Safari in the staging list; Firefox and Safari not tried (S103-12) | fixed in the staging list |
| Dec 31 | S103 slice 1 | accessibility | accessibility | Later | S103-24: the Team lead link in view-only Teams is a small target on phones | fixed |
| Dec 31 | S103 slice 1 | ux | demo-gap | Later | S103-25: no unsubmitted application in the live demo | fixed |
| Dec 31 | S103 slice 1 | tests | test-gap | Later | S103-26: inputs, labels, forms and role=dialog in a row have no test | fixed |
| Dec 31 | S103 slice 1 | tests | test-gap | Later | S103-27: nothing checks that a list marks its buttons quiet or leaves tick-box rows unmarked | fixed in slice 2: components/row-lists.test.ts |
| Dec 31 | S103 slice 1 | architect | scope-value | Later | S103-28: AGENTS.md doesn't say a list item must be a flex row for the phone arrow | fixed |
| Dec 31 | S103 slice 1, pass 2 | tests | test-gap | Should fix | S103-29: the fix dropped the check that the right button opens no tab | fixed |
| Dec 31 | S103 slice 1, pass 2 | tests, engineer | demo-gap | Should fix | S103-30: the new unsubmitted applicant lost Give more time and Reset code limit in the live demo | fixed, with a test |
| Dec 31 | S103 slice 1, pass 2 | tests, engineer | demo-gap | Later | S103-31: the demo's search showed that applicant without a name | fixed |
| Dec 31 | S103 slices 2 and 3 | engineer | design-mismatch | Should fix | S103-32: Accounts register › Load boards was on the sheet's list of rows that open but not marked | fixed |
| Dec 31 | S103 slices 2 and 3 | tests | test-gap | Should fix | S103-33: row-lists.test.ts skipped three lists in silence, and didn't see a lowercase button, same-file helpers or quiet: false | fixed |
| Dec 31 | S103 slices 2 and 3 | tests, wording, architect | wording | Later | S103-34: the staging list said names open on Staff accounts, Accounts register › People and IT guides; their button does | fixed |
| Dec 31 | S103 slices 2 and 3 | tests | test-gap | Later | S103-35: the focus and ring after the IT window closes, and the title when the task left the list, had no test | fixed: focusBack has unit tests; finding the link again is staging step 13 |
| Dec 31 | S103 slices 2 and 3 | tests | test-gap | Later | S103-36: existingMissing's five answers had no test | fixed |
| Dec 31 | S103 slices 2 and 3 | wording, architect | wording | Later | S103-37: safety.md and a comment still described the removed Open unit button | fixed |
| Dec 31 | S103 slices 2 and 3 | architect | wording | Later | S103-38: AGENTS.md said only a flex row gets the phone arrow, but three lists are grids | fixed |
| Dec 31 | S103 slices 2 and 3 | architect | scope-value | Later | S103-39: the phone grid template is written by hand in three lists; move it to globals.css with a fourth | open |
| Dec 31 | S103 slices 2 and 3 | ux | design-mismatch | Later | S103-40: Safety home's Getting ready opened the top of the driver page, not Ready for the road | fixed |
| Dec 31 | S103 slices 2 and 3 | ux | design-mismatch | Later | S103-41: older: on a phone, IT tasks' sign-in rows show the same button twice | open |
| Dec 31 | S103 slices 2 and 3 | accessibility | accessibility | Later | S103-42: older: after a Not tested Google connection passes its test, the focus has no button to return to | open |
| Dec 31 | S103 slices 2 and 3, pass 2 | judge | test-gap | Later | S103-43: row-lists.test.ts doesn't follow cells imported from another file, so the phone contact strip's quiet mark was unguarded | fixed: the test names that strip |

Additions from section 103's slice 1 (Dec 31):
- missing-state, test-gap: a web test that reads the lists with data-row-link and fails on something to press with no quiet mark, or a tick box (S103-1, S103-20, S103-21, S103-27, S103-33, S103-43). Built: apps/web/src/components/row-lists.test.ts.
- design-mismatch: row-lists.test.ts names the lists that must open, from the sheet: today removing a file's only mark passes (S103-14, S103-32).
- demo-gap: a demo test that the applications list has a submitted and an unsubmitted row (S102-6, S103-25). Built: apps/web/src/demo/demo-records.test.ts.

### Section 104 slice 1a, the sign-up link and its page (Dec 31)

| Date | Change | Source | Type | Severity | Finding | Now |
|---|---|---|---|---|---|---|
| Dec 31 | S104 slice 1a | engineer, privacy, wording | privacy-scope | Should fix | S104-1: the bot announced a sign-up link in the group when it couldn't delete it | fixed |
| Dec 31 | S104 slice 1a | engineer, security, privacy, wording, architect | wording | Should fix | S104-2: IT's alert and the ticket spoke only of a password for a sign-up link | fixed |
| Dec 31 | S104 slice 1a | engineer, ux | missing-state | Should fix | S104-3: after a lost answer, a refused email said "can't be reached" with no way back to the form | fixed |
| Dec 31 | S104 slice 1a | tests | test-gap | Should fix | S104-4: what the page does with each failure had no test | fixed |
| Dec 31 | S104 slice 1a | accessibility | accessibility | Should fix | S104-5: Try again and "Open the whole link again" didn't take the focus | fixed |
| Dec 31 | S104 slice 1a | tests | test-gap | Should fix | S104-6: forwarded and private links, and the private message after a failed delete, untested | fixed |
| Dec 31 | S104 slice 1a | tests | test-gap | Later | S104-7: a sign-up with an existing account's email untested | fixed |
| Dec 31 | S104 slice 1a | architect | duplicated-rule | Later | S104-8: the password rule's words and check in two web files | fixed |
| Dec 31 | S104 slice 1a | ux | design-mismatch | Later | S104-9: the sheet says the form stays when the workspace can't be reached; the build shows the lost state | fixed in the sheet |
| Dec 31 | S104 slice 1a | accessibility | accessibility | Later | S104-10: a refused copy says nothing; the hidden code text may be selected too | selection fixed; the shared Copy button open |
| Dec 31 | S104 slice 1a | accessibility | accessibility | Later | S104-11: an error on the already focused field may not be read | open |
| Dec 31 | S104 slice 1a | tests | test-gap | Later | S104-12: cancel against send, and nothing written after refusals, untested | fixed |
| Dec 31 | S104 slice 1a | wording | wording | Later | S104-13: the lost state's leave question is untrue | fixed |
| Dec 31 | S104 slice 1a | wording | wording | Later | S104-14: a forwarded link's reply doesn't mention the original | fixed |
| Dec 31 | S104 slice 1a | architect | duplicated-rule | Later | S104-15: more copies of oneLine and of reading a link's secret | open |
| Dec 31 | S104 slice 1a | database | deploy-overlap | Later | S104-16: an administrator turned off through the older API keeps unused links | fixed in the sheet |
| Dec 31 | S104 slice 1a, pass 2 | wording | wording | Later | S104-17: Account security described IT's alert as about a password only | fixed |

Additions from section 104's slice 1a (Dec 31):
- accessibility: build the already proposed "Focus after a self-removing button", with Try again on public pages (S76 slice 5, S81 slice 5, S82, S93 design, S104-5).
- test-gap: a refused write also asserts that no row and no event was written (S102-B-5, S104-12).
