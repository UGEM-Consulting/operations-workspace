# Section 102 design review: Can also run load recoveries (Dec 31, 2026)

Reviewers: UX, accessibility, wording, architect, privacy, security, database; then the judge. Every Should fix is fixed in the sheet and the screens, and so are the Later items except S102-D-17 (the shared Checkbox) and S102-D-18 (two ideas). The fixes were looked at in new screenshots; the reviewers did not check them again.

VERDICT: No Blockers. Ready for the user's approval once the Should fix items are in the sheet and screens. S102-D-10 matters only with choice B.

I read the sheet, the screens' source, all seven reviews and the code named below. I opened 3 screenshots: Tick 1366, OwnTeam 1366 and Tick phone 390. Nothing was run.

**BLOCKERS**
None.

**SHOULD FIX**

1. **S102-D-1 [role-scope] One rule can't serve both access and "is a recovery manager"** (architect) — sheet, "One rule in one place"
   - Problem: access is `LOAD_RECOVERY_ROLES`, which includes the GM and administrators. Alerts (`RECOVERY_ALERT_RECIPIENTS_SQL`), `alertsFor` and `mine` in approved.ts are only `RECOVERY_MANAGER`.
   - Scenario: built as written, the GM and administrators get recovery alerts ("Never the GM" in the area doc) and can't clear text in their own approvals.
   - Fix: name two rules. `isRecoveryManager` = the role, or one of the five roles with the tick: alerts, `alertsFor`, `mine`, two-step. `runsLoadRecovery` = that, or the GM or an everyday administrator: access, menu number, reader or manager. The SQL form gets a test that it agrees. Reuse `LOAD_RECOVERY_READERS` for the five roles. CONFIRMED

2. **S102-D-2 [role-scope] IT can give the tick back, and stepping down stops the recovery work** (security, database, architect) — "States"
   - Problem: `turnOffAccount` and IT's TURN_ON (it/sign-ins.ts) change only status, password and sessions, so "as it was" restores the tick with no administrator. An active linked account that leads no team also raises TURN_OFF.
   - Scenario: Taylor stops leading and IT turns the account off, so nobody runs recoveries. Months later Taylor leads again, IT turns it on, and pay, health reasons and approving are back.
   - Fix: the tick goes off, recorded, for 'no-longer-team-lead' and 'member-left'. It stays for leave and for an administrator's own off and on. Add: if they stop leading but still run recoveries, an administrator first changes the role to Recovery manager; IT's turn-off window says "Also runs load recoveries". CONFIRMED

3. **S102-D-3 [security-boundary] How the tick passes the guard isn't stated** (security, architect) — "the guard of each route"
   - Problem: `AuthGuard.authorize` checks only `@Roles`. Widening it to the five roles leaves each service's own check as the only lock.
   - Fix: keep `@Roles(...LOAD_RECOVERY_ROLES)` and add one explicit marker on this controller that the guard reads. `requireLoadRecovery` stays. route-roles.json lists the marked routes. Tests: 403 without the tick for all five roles on non-reader routes; 403 for IT, View only, claims and the emergency administrator even with the column true. Say what `POST report` answers someone with the tick. CONFIRMED

4. **S102-D-4 [duplicated-rule] Places that decide by role alone will miss the tick** (architect) — "Two-step", "Messages and alerts"
   - Problem: `mfaRequired(role, policy)` is used in both `state()` and `securityOverview`, `alertsFor` takes a role, and `publicUser` lists its fields by hand.
   - Scenario: Taylor must set up two-step, but Admin › Security shows it as not required.
   - Fix: list these places, plus `HISTORY_KINDS`, history-words.ts and "Every recovery manager" in updates/groups.ts. Test that `state()` and `securityOverview` agree. CONFIRMED (those last three by the reviewer's reading only)

5. **S102-D-5 [privacy-scope] The map's authorization doesn't cover these people** (privacy) — sheet; AGENTS.md, Scope
   - Problem: AGENTS.md allows OpenFreeMap for the browser of "a recovery manager, the GM or an everyday administrator". The tick adds up to five roles.
   - Fix: say in the sheet that their browser also loads the map (what it sees) and that they can use Estimate miles, with no new kind of data. On approval, update AGENTS.md and load-recovery.md. CONFIRMED

6. **S102-D-6 [privacy-scope] The health-reason change isn't marked for the user to confirm** (privacy) — "Why a driver can't continue"
   - Problem: load-recovery.md says twice that Dispatch and team leads "never" see it.
   - Fix: mark it "(default, confirm)", add "also on finished recoveries from before the tick", and name both sentences to change. CONFIRMED

7. **S102-D-7 [missing-state] Changing the role or status removes access silently, and the 400 names a tick that isn't there** (accessibility, ux, wording) — "States", "Refused"; Off screen
   - Scenario: Team lead becomes IT, the tick vanishes from the window, and open recoveries keep Taylor's name with no warning.
   - Fix: show the "When you save…" line in the tick's place, and for Inactive too. For Recovery manager, GM or administrator, say the role already includes it. The tick stays between the five roles. The web sends it as off when hidden; the API refuses only a tick sent as on, so an older web's role change still works. The 400 says: "This role can't also run load recoveries. Reload the page and try again, or choose another role." CONFIRMED

8. **S102-D-8 [missing-state] The tick's other states and two-step words are missing** (ux, wording, accessibility) — Tick and Off screens
   - Problem: never ticked, already uses two-step, and Add staff member are neither drawn nor worded. "Signs in again" also differs from Also view's "when they next sign in".
   - Fix: no line under a tick that was never on; "When you save…" only when a saved tick is taken off. Write the three two-step sentences, shown once when Also view is ticked too. Draw at least never ticked. Put the changing line in an always-present `role="status"`, linked to the checkbox. CONFIRMED

9. **S102-D-9 [wording] The tick's lines are true only for a team lead** (wording, privacy) — `GIVES`
   - Problem: Safety already sees the reason, and dispatch managers and Safety already see every team's recoveries. Phones, the exact place and receipts aren't mentioned.
   - Fix: "In Load recovery they can also:". All: "See the price, what each driver is paid, phones, the exact place and receipts" and "Run recoveries and approve the amounts, as a recovery manager does". Team lead: "See every team's recoveries". Team lead and Dispatch manager: the health line. CONFIRMED

10. **S102-D-10 [security-boundary] ONLY WITH B: the limit can be walked around, and its hand-over is unclear** (security, ux, wording, architect)
    - Problem: `update` allows Edit details until Finished and `dispatcherId` may be empty, so Taylor can change or empty the dispatcher and then approve. History names only the field. `waitingCount` counts loads Taylor can't approve. "You approve it after delivery" and "Next, you check and approve the amounts" would be untrue. The page's and the API's words differ.
    - Fix: write under B now, so the choice is a fair one: they can't change or empty their own team's dispatcher; no dispatcher also needs someone else; a wrong dispatcher typed at the start still gets past it. Leave those loads out of their number, show "Needs someone else to approve" in the list, use one sentence in both places and list the replaced words. Delete all of it if A is chosen. CONFIRMED

11. **S102-D-11 [missing-state] The Recovery manager filter may not exist** (ux, wording, architect) — Accounts screen; user-management.tsx:61–64
    - Problem: the filter offers only roles some account holds and matches `user.role`.
    - Scenario: the only recovery manager is a team lead with the tick, so the option isn't there.
    - Fix: the sheet says the option shows when anyone has the role or the tick, and finds both. CONFIRMED

**LATER**
- S102-D-12 [missing-state] After a 403 the page doesn't change by itself: the dialog offers Reload only for a 409. Have the sheet say "after a reload", or add one. B's refusal should be a 409, which offers Reload. (accessibility) CONFIRMED
- S102-D-13 [missing-state] The Off line doesn't say how many open recoveries they run, or that someone must take over. (wording, ux) CONFIRMED
- S102-D-14 [deploy-overlap] Add: if the previous release is put back, the GM or an administrator runs recoveries and the ticks stay. Use "until /api/health answers with the new commit and the older API has stopped". (database) CONFIRMED
- S102-D-15 [demo-gap] The demo knows people by role alone, so a second Team lead costs more than it reads. Tick one account in Staff accounts, or count the work. (architect) PLAUSIBLE
- S102-D-16 [wording] History: "Can also run load recoveries: turned on / turned off". `REASON_HINT` should say "Dispatch and team leads who don't run recoveries". (wording) CONFIRMED
- S102-D-17 [accessibility] The shared Checkbox reads its whole description as its name; fix once in field.tsx. (accessibility) PLAUSIBLE
- S102-D-18 [scope-value] Ideas: a "My team" filter, and a line on My team when a recovery is New. (ux) PLAUSIBLE

**UNSURE, SETTLED**
- Does saving the tick end sessions? No. Only email, role, linked record, status and password do (`CHANGE_EVENTS`), and the sheet adds nothing. Without two-step, the guard answers 401 on the next request. The yellow alert can stay; the tick's own line explains it (D-8).
- Can Edit details change or empty the dispatcher in Amounts to approve? Yes, both (D-10).
- After a 403? The message shows in the dialog, with no Reload and no refresh (D-12).
- An administrator turning an account back on: keeping the tick is fine, as Also view does.
- A small web copy of the five roles is fine; view-grants.ts already works that way.

**DROPPED**
- wording-3, the part adding the tick to the yellow alert: saving it doesn't end sessions.
- architect-5 as a finding: it is advice on the user's choice, so it is below.
- No other finding was dropped whole; duplicates are merged above.

**JUDGEMENT CALLS FOR THE USER**
1. **A or B.** I recommend A. B needs the extra rules in D-10, can still be got around, and leaves loads waiting with no message. History names who approved.
2. **Health reasons** for a team lead or dispatch manager with the tick, past recoveries included.
3. **The map** loading in these people's browsers.
4. **The tick going off** when they stop leading or leave (recommended), or kept, with IT able to bring it back.
5. **IT, View only and claims** left out, as the sheet already asks.
