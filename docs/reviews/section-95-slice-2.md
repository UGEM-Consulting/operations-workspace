# Review: section 95 slice 2 (numbers at other companies in a removal, with Undo leaving)

Dec 24, 2026. Range 8eb3ef4c..4775e325 on `claude/it-task-modal`. Reviewers: engineer, architect, database, security, privacy, tests, UX, accessibility, wording, then the judge.

**Verdict: ready to merge after the 9 Should fix items. No Blockers.** All 9 are fixed in the commit after this range, with most of the Later items.

## Should fix (fixed)
1. **Role snapshot** (security, tests): the new route is in route-roles.json, for the administrator and IT specialist only.
2. **The same number typed another way lost its record** (engineer, tests): the event is marked sameNumber and isn't counted as a change; tested with the step open and Completed.
3. **An older API** (database, architect, UX): the step names the companies, and the side card keeps "Remove each RingCentral user by hand".
4. **Undo leaving, a number partly off** (UX, wording): "Ask IT to turn these on again by hand: they get no checklist for it."
5. **A number that left the removal** (engineer): an old page gets 409 with Reload, not a bare 404.
6. **"Everything is recorded" too early** (UX): not before the last day, and with a number to keep it says to move that first.
7. **Who recorded a number** (UX): named in Activity and on a row saved in part.
8. **Status in Update** (UX): as wide as approved.
9. **The refusal with no main number, or one handed over** (tests): both tested.

## Later, also fixed
- A cleared record says why ("to record again, because the number or who uses it changed"); clearing is by account when a number is corrected, so another account and a cancelled removal's page are right too.
- A bare extension at another company is masked in step notes sent to Claude (older code).
- The words on Rehire's card and on a corrected number in a Close request; a Blocked step keeping its reason is tested; two area doc lines.

## Later, open
- A number cleared or added (not corrected) while a Close request is open.
- handedOver.elsewhere stays only for an older API; other-numbers.ts and shared-accounts.ts import each other.
- No index on dispatch_events."memberId" (add it in a slice with a migration).

## Pass 2 (fixes)
Engineer, architect, database, tests, UX and wording: every finding fixed. Two new wording points, both fixed: the history of a cleared record read as the phone turned on again, and "move the number to keep to …" was hard to read.

## Dropped
- Numbers covered by a step completed before the deploy ask again after a correction (it asks rather than guesses); a "Nothing to close" row splitting (intended); history words in a tab opened before the deploy; an older API completing a number recorded in part (the account stays Active, the safe direction).
