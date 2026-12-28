# Load recovery

Read this file before working in this area, and record changes to this area here. AGENTS.md keeps the rules that apply everywhere.

## Load recovery
Section 98, approved by the user on Dec 28, 2026, and built in slices. The rules sheet is docs/workflow/sheets/section-98-load-recovery.md; the screens' source is docs/load-recovery/pages109.cjs. **It is the exception to "no finance until that department exists":** the workspace works out who pays for what on a load another driver finishes, and moves no money.

**Who:** `LOAD_RECOVERY_ROLES` (users/user.entity.ts): Recovery manager (RECOVERY_MANAGER), the GM and everyday administrators. `requireLoadRecovery` refuses the emergency administrator, who is let in to read elsewhere. Two-step verification is required for the role. **Staff see nothing until slice 4:** creating or changing an account to the role is refused in users.service.ts, only the role itself has the menu item, and the GM and administrators open /load-recovery by its address (`requirePage`'s exception in auth/policy.ts). Slice 4 takes both out, offers the role in Staff accounts and gives Dispatch, team leads and Safety their own reading.

### Slice 1a (built Dec 28, 2026)
- **API:** modules/load-recovery, routes under `load-recoveries`. Raw SQL on `load_recoveries`, `load_recovery_drivers` and `load_recovery_events` (LoadRecovery1794000000000), no entities.
- **Every change** locks the recovery, checks the version the page showed and moves it. Notes don't check or move it, so a note never stops someone else's change.
- **States:** NEW, FINDING, ON_THE_WAY, AMOUNTS, FINISHED, NOT_NEEDED. New load recovery starts in FINDING with whoever pressed it as its recovery manager. Nothing makes a NEW one yet (slice 4's report does); Start on it already works. Not needed is final, only from NEW or FINDING and only while nobody else has had the load.
- **Drivers are typed** on `load_recovery_drivers` (kind FIRST, RECOVERY, CARRIER or ASKED; one FIRST for each recovery). `busyAt` with no `freeAt` is a busy driver.
- **Warnings, never refusals** (`matches`): the same load number and MC on an open recovery, and a busy driver with the same name, phone or truck. Asked while the form is typed (POST load-recoveries/check) and again each time the page is read.
- **Places** are a city and state or a ZIP (`isPlace`), because later slices send them to Telegram and openrouteservice. Exact place never leaves the workspace. The three places are typed once; Price and miles (slice 2a) changes them.
- **Delivery due** is a timestamp without time zone: the receiver's time as typed. Read it with to_char and show it with `dueWords`, never LocalTime. A day without a time reads as empty, so the form asks the browser (`validity.badInput`).
- **History** names the fields that changed, never a value. The only typed text there is `body` (a note, or why it wasn't needed), which Clear note removes for good.
- **Personal details:** typed drivers' names (never a carrier's) are in `knownNames` a word at a time (a period ends a word), so Claude never reads them. Nothing here is sent to Claude. Keeping records empties `dispatcherId` and sets `dispatcherRemoved` ("A former dispatcher").
- **Web:** features/load-recovery. `formProblems` only saves a trip: the API checks everything again, with the same patterns and words (change both). Edit details sends the version it opened with, buttons wait for the refresh, and a 409 offers Reload (`isStale`). After an action the focus goes to the page's title and a toast says what happened.
- **Live demo:** demo/load-recovery.ts, one recovery in each state, and Recovery manager in the role switcher.
