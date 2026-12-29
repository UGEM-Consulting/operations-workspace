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

### Slice 1b (built Dec 29, 2026)
- **The Telegram group** has the purpose LOAD_RECOVERY and only gets messages: see "Telegram groups" in docs/areas/telegram.md. Its three messages are LR_NEW, LR_DELIVERED and LR_NOT_DELIVERED (LoadRecoveryGroup1794010000000), worded in updates/load-recovery-group.ts from the recovery when they are sent: the number, the city and state, and when it is due. A recovery with no time says "Delivery due: not given."
- **Nothing uses them until slice 4.** `LOAD_RECOVERY_OPEN` (users/user.entity.ts) is the one switch, false: no account gets the role, no link code is made for the group (400), and Admin › Telegram and its API leave the alert out. Slice 4 removes the switch, adds the purpose to the page's list (features/telegram/groups.tsx) and calls `NotificationsService.queueLoadRecovery` in the step that reports, starts or ends a recovery. The Link dialog must say to use a group of its own: one that was on for claims keeps the bot's pinned how-to and old buttons, which nothing answers there.
- **Who gets them:** the group; every active recovery manager while none is linked or the bot was removed (`RECOVERY_ALERT_RECIPIENTS_SQL`). An administrator can choose people or both, as for the other alerts. Never the GM.
- **Still true when sent** (OPEN_SQL in groups.ts, for both outboxes): LR_NEW while the load still needs someone (not once it is delivered, not delivered or Not needed); the other two only while the history's last word on the load is that one, so putting it back stops them.
- **When the group doesn't get one** (the bot removed, the group unlinked or replaced, or five failed tries, also when the API stopped during the fifth), the recovery managers' own are queued in the same step (`queueRecoveryInstead`), once each, and sent at once. They carry the group copy's time, so System health reads them as one alert.
- **Residual risk, slice 4:** it must not reach production in the same deploy as slice 1b: an older API would send the new kinds as blank messages.

### Slice 2a (built Dec 29, 2026)
- **API:** `drivers.service.ts` (price and miles, drivers asked, giving the load, how it ended), `store.ts` (the lock, version and event every change shares) and `amounts.ts` (every amount, in whole cents). Migration LoadRecoveryDrivers1794020000000.
- **Money is typed text** ("$5,000.00", "4.28"), up to $1,000,000, kept in cents; miles are whole, up to 9,999. **Only the API multiplies:** a dialog asks POST `:id/calculate`, which changes nothing, and shows what it answers. A field left out there reads as saved; an empty one counts as empty.
- **Pay by miles** is the price for the miles left, rounded to the cent. Pay for a part of the way is that part of what was agreed.
- **Price and miles** can be changed in FINDING (each may be empty) and ON_THE_WAY (all three are needed), not after. It is the only place the three places change.
- **Drivers asked** are ASKED rows, shown closest first, only in FINDING. Remove keeps the row and its history (`removedAt`). A driver asked needs a phone: they were called.
- **Give the load** turns that ASKED row into the RECOVERY row, so what was typed is kept once. The API refuses it without the price and miles, a named person in Safety who has an active Safety account, and each tick that applies: Safety said yes, enough driving hours, the broker (another truck, or another MC), the truck's owner (when the manager says it is a truck owner's). By driving the stopped truck, the row takes that truck's number. The workspace can't check holds, licenses or hours, and messages nobody.
- **Edit** on the recovery driver changes the phone, truck, pay, time and empty miles; another truck asks Safety and the ticks again.
- **Delivered** needs the receiver's time, not in the future; the driver's miles become the miles left and their pay what was agreed. **Not delivered** needs what happened, and the driver's miles and pay when one has the load. Both free the drivers and go to Amounts to approve, where nothing can be done until slice 3a.
- **History** names a driver by `driverId`, joined when it is read, so a removed name leaves the history too. Why a load wasn't delivered can be cleared like a note.
- **Form values:** docs/load-recovery/form-values.json lists good and bad values for each form; the web's types.test.ts and the API's load-recovery-forms.spec.ts both run it. Add a row with every new field.
- **Not yet:** the second stop, the first driver going on, a carrier and Put back (2b); costs, the estimate and Edit amounts (3a); the group's messages (4); the map (5).
