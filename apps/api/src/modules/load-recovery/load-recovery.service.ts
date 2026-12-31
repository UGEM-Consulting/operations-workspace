import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { loadRecoveryNumber } from './number';
import { DataSource } from 'typeorm';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { NotificationsService } from '../updates/notifications.service';
import { LOAD_RECOVERY_READERS, runsLoadRecovery, type User } from '../users/user.entity';
import { firstPayOf, offerOf, priceMilesOf } from './amounts';
import { LoadRecoveryAmountsService } from './amounts.service';
import { CLEARS_SOMEONE_ELSE, LoadRecoveryApprovalsService } from './approvals.service';
import { approvalsOf, clearReasons, clearsSomeoneElse, finished, type Typed } from './approved';
import { LoadRecoveryDriversService } from './drivers.service';
import { routeOf } from './estimates';
import { first, firstDriver, HAD_LOAD, holder, lastStopped, milesBy } from './holders';
import type { ClearNoteDto, LoadRecoveryCheckDto, LoadRecoveryListQuery, LoadRecoveryNoteDto, NewLoadRecoveryDto, NotNeededDto, UpdateLoadRecoveryDto } from './load-recovery.dto';
import { LoadRecoveryReceiptsService } from './receipts.service';
import { addRecovery, checkedDetails, dispatchersSql, FROM, likeOf, MCS, NUMBER_SQL, orderOf, PAGE_SIZE, RECOVERY_FIELDS, sameLoadSql, tabCounts, TAB_SQL } from './rows';
import { LoadRecoveryStopsService } from './stops.service';
import { addEvent, BUSY, costsOpen, freeDrivers, type LoadRecoveryRow, lockRecovery, movedVersion, NAME, oneNameSql, type Q, requireLoadRecovery, same, sameSql } from './store';

const COLUMNS = `r.id, r.number, r.status, r.problem, r."problemReason", r.note, r."stoppedAt", r."exactPlace", r.origin, r."deliversTo", r."loadNumber", r.broker,
 to_char(r."deliveryDue", 'YYYY-MM-DD"T"HH24:MI') AS "deliveryDue", r."claimNumber", r."mcId", m.name AS mc, r."dispatcherId", r."dispatcherRemoved", ${NAME('x')} AS dispatcher,
 r."managerId", ${NAME('u')} AS manager, ${NAME('c')} AS "createdBy", c.role AS "createdByRole", r.version, r."createdAt",
 d.name AS "driverName", d.phone, d."truckNumber", d."truckType", d."trailerNumber", r."priceCents", r."wholeMiles", d.miles AS "milesDriven", d."stoppedAt" AS "firstStoppedAt", d."stopProblem" AS "firstStopProblem", d."stopReason" AS "firstStopReason", r."stoppedDriverId",
 CASE WHEN r.status IN ('FINDING','ON_THE_WAY') OR d."expectedAt" IS NULL THEN d."milesFrom" END AS "milesFrom", (SELECT ${NAME('mu')} FROM users mu WHERE mu.id = d."milesBy") AS "milesBy", d."milesAt",
 to_char(r."deliveredAt", 'YYYY-MM-DD"T"HH24:MI') AS "deliveredAt", coalesce(r."deliveredAt" > r."deliveryDue", false) AS late, g.name AS "givenTo", g.kind AS "givenKind", g."truckNumber" AS "givenTruck",
 (SELECT count(*)::int FROM load_recovery_drivers a WHERE a."recoveryId" = r.id AND a.kind = 'ASKED' AND a."removedAt" IS NULL) AS asked,
 (SELECT count(*)::int FROM load_recovery_approvals p WHERE p."recoveryId" = r.id) AS approvals`;
const DRIVER_FIELDS = { driverName: 'name', phone: 'phone', truckNumber: 'truckNumber', truckType: 'truckType', trailerNumber: 'trailerNumber' } as const;
/** Kinds of event whose typed text can be cleared. */
const CLEARABLE = ['NOTE', 'NOT_NEEDED', 'NOT_DELIVERED', 'DRIVER_DID_NOT_GO', 'PUT_BACK', 'AMOUNTS_CHANGED', 'REOPENED', 'DRIVER_TOLD'];

/**
 * Load recovery (section 98, slice 1a): a load whose driver can't deliver it, who works on it and what happened. Drivers are typed,
 * because Safety hasn't added them. Finding another driver is in drivers.service.ts, the amounts in amounts.service.ts, and reporting and
 * the pages of Dispatch, team leads and Safety in readers.service.ts. Every change locks the recovery, checks the version the page showed and moves it; notes don't move it.
 */
@Injectable()
export class LoadRecoveryService {
 constructor(private readonly db: DataSource, private readonly drivers: LoadRecoveryDriversService, private readonly stops: LoadRecoveryStopsService, private readonly amounts: LoadRecoveryAmountsService, private readonly approvals: LoadRecoveryApprovalsService, private readonly receipts: LoadRecoveryReceiptsService, private readonly notifications: NotificationsService) {}

 async list(user: User, query: LoadRecoveryListQuery) {
  requireLoadRecovery(user);
  const tab = query.status ?? 'OPEN', search = query.search?.trim();
  const params: unknown[] = search ? [likeOf(search)] : [];
  const found = search ? `(concat_ws(' ', ${NUMBER_SQL}, r."loadNumber", r.broker) ILIKE $1
   OR EXISTS(SELECT 1 FROM load_recovery_drivers s WHERE s."recoveryId" = r.id AND s."removedAt" IS NULL AND concat_ws(' ', s.name, s."truckNumber") ILIKE $1))` : 'true';
  const [counts]: Record<keyof typeof TAB_SQL, number>[] = await this.db.query(`SELECT ${tabCounts}
   FROM load_recoveries r WHERE ${found}`, params);
  const total = counts[tab], pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE)), page = Math.min(query.page ?? 1, pageCount);
  const rows: LoadRecoveryRow[] = await this.db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE ${TAB_SQL[tab]} AND ${found}
   ORDER BY ${orderOf(tab)} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params);
  return { items: rows.map(row => ({ ...row, numberLabel: loadRecoveryNumber(row.number) })), counts, page, pageCount, pageSize: PAGE_SIZE, total };
 }

 /** The MCs and dispatchers the forms offer. A recovery whose own was archived or has left keeps it (the page adds it). */
 async options(user: User) {
  requireLoadRecovery(user);
  const [mcs, dispatchers] = await Promise.all([this.db.query(MCS), this.db.query(dispatchersSql())]);
  return { mcs, dispatchers };
 }

 /** The number beside the menu item: reports nobody works on yet, and amounts to approve. */
 async waitingCount(user: User): Promise<number | null> {
  if (!runsLoadRecovery(user)) return null;
  return (await this.db.query(`SELECT count(*)::int AS waiting FROM load_recoveries WHERE status IN ('NEW','AMOUNTS')`))[0].waiting;
 }

 async check(user: User, dto: LoadRecoveryCheckDto) {
  requireLoadRecovery(user);
  return this.matches(dto, dto.excludeId ?? null);
 }

 /**
  * Warnings, never refusals: the same load number and MC on an open recovery (two brokers can use one number), and a driver, phone or
  * truck a recovery still keeps busy (two people can share a name). Read each time, so two started in the same second both show it.
  * A driver can have one name (S98-N-2): "Sam" is also found as "Sam Rivera", and either way `maybeSame` says it is only a guess, unless the phone or truck agrees.
  */
 private async matches(typed: { [K in 'driverName' | 'phone' | 'truckNumber' | 'loadNumber' | 'mcId']?: string | null }, excludeId: string | null) {
  const load = same(typed.loadNumber), name = same(typed.driverName), truck = same(typed.truckNumber), digits = phoneKey(typed.phone), phone = digits && digits.length >= 7 ? digits : null;
  const [reported, busy]: [{ id: string; number: number }[], { id: string; number: number; name: string; truckNumber: string | null; sameName: boolean; maybeSame: boolean; samePhone: boolean; sameTruck: boolean }[]] = await Promise.all([
   load && typed.mcId ? this.db.query(`SELECT r.id, r.number FROM load_recoveries r WHERE ${sameLoadSql('$1', '$2')} AND r.id IS DISTINCT FROM $3::uuid ORDER BY r.number LIMIT 5`,
    [typed.mcId, load, excludeId]) : [],
   name || truck || phone ? // One line for each recovery: its first driver and its recovery driver can both be busy on one truck.
    this.db.query(`SELECT * FROM (SELECT DISTINCT ON (id) id, number, name, "truckNumber", "sameName" OR "oneName" AS "sameName", "oneName" AND NOT "samePhone" AND NOT "sameTruck" AS "maybeSame", "samePhone", "sameTruck"
     FROM (SELECT r.id, r.number, d.name, d."truckNumber", coalesce(${sameSql('d.name')} = $1::text, false) AS "sameName", coalesce(${oneNameSql(sameSql('d.name'), '$1::text')}, false) AS "oneName", coalesce(${phoneSqlOf('d.phone')} = $2::text, false) AS "samePhone",
     coalesce(${sameSql('d."truckNumber"')} = $3::text, false) AS "sameTruck" FROM load_recovery_drivers d JOIN load_recoveries r ON r.id = d."recoveryId"
     WHERE ${BUSY('d')} AND r.id IS DISTINCT FROM $4::uuid) b WHERE "sameName" OR "oneName" OR "samePhone" OR "sameTruck"
     ORDER BY id, ("oneName" AND NOT "samePhone" AND NOT "sameTruck"), ("sameName" OR "oneName") DESC, "samePhone" DESC) one ORDER BY "maybeSame", number LIMIT 5`, [name, phone, truck, excludeId]) : []]);
  return { reported: reported.map(row => ({ id: row.id, numberLabel: loadRecoveryNumber(row.number) })), busy: busy.map(({ number, ...row }) => ({ ...row, numberLabel: loadRecoveryNumber(number) })) };
 }

 async detail(user: User, id: string) {
  requireLoadRecovery(user);
  const [row]: (LoadRecoveryRow & { driverName: string; phone: string | null; truckNumber: string; loadNumber: string | null; mc: string; milesDriven: number | null })[] = await this.db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE r.id = $1`, [id]);
  if (!row) throw new NotFoundException();
  const over = ['FINISHED', 'NOT_NEEDED'].includes(row.status), [{ asked, given, earlier, driving }, stretch, had, stopped, putBack, { state, worked, money: live }, route] = await Promise.all([this.drivers.read(id), this.drivers.lastStretch(row), milesBy(this.db, id), lastStopped(this.db, row), this.stops.putBackTo(row), this.amounts.read(id), routeOf(this.db, row)]), miles = priceMilesOf({ ...row, others: had.others });
  const { money: approved, someoneElse, someoneElseReceipt, ...approving } = await this.approvals.read(user, row, state, worked), receipts = await this.receipts.read(row, someoneElseReceipt), money = approved ?? live, settling = row.status === 'AMOUNTS';
  // The history keeps a driver's row, never their name, so a name that is emptied goes from it too.
  const [events, own, theirs] = await Promise.all([this.db.query(`SELECT e.id, e.kind, e.body, e.shared, e.metadata, dr.name AS driver, pd.name AS payer, ${NAME('a')} AS "by", e."createdAt", e."clearedAt", ${NAME('b')} AS "clearedBy", e."clearReason", (e.body IS NOT NULL AND e.kind = ANY($2)) AS clearable
    FROM load_recovery_events e LEFT JOIN users a ON a.id = e."actorId" LEFT JOIN users b ON b.id = e."clearedBy"
     LEFT JOIN load_recovery_drivers dr ON dr.id = (e.metadata->>'driverId')::uuid LEFT JOIN load_recovery_drivers pd ON pd.id = (e.metadata->>'payerId')::uuid WHERE e."recoveryId" = $1 ORDER BY e.seq DESC`, [id, CLEARABLE]),
   // Once it is finished or not needed, neither warning asks anything of anyone.
   // Waiting for its amounts keeps nobody busy, so only the same load is still worth saying.
   over ? { reported: [], busy: [] } : this.matches(row.status === 'AMOUNTS' ? { loadNumber: row.loadNumber, mcId: row.mcId } : row, id),
   row.status === 'ON_THE_WAY' && given?.kind === 'RECOVERY' ? this.matches({ driverName: given.name, phone: given.phone, truckNumber: given.truckNumber }, id) : { busy: [] }]);
  // The same driver on the same recovery is said once, and a sure match before a guess.
  const busy = [...own.busy, ...theirs.busy], warnings = { reported: own.reported, busy: busy.filter((item, at) => !busy.some((other, i) => i !== at && other.id === item.id && other.name === item.name
   && (other.maybeSame === item.maybeSame ? i < at : item.maybeSame))) };
  return { recovery: { ...row, numberLabel: loadRecoveryNumber(row.number) }, ...approving, events: (events as (Typed & { clearable: boolean })[]).map(event => event.clearable && someoneElse(event) ? { ...event, clearable: false, someoneElse: true } : event), warnings, mine: row.managerId === user.id, receipts, asked: row.status === 'FINDING' ? asked : [], given, driving, earlier, stretch, route, offer: miles && offerOf(miles), firstPayCents: (row.deliveredAt && money.amounts?.people[0].byMilesCents) || firstPayOf(row), money,
   // Whose truck stopped last: another driver can take the load by driving it, and the broker is asked about any other truck or MC.
   stopped: { ...stopped, mc: stopped.mcId === row.mcId ? row.mc : earlier.find(one => one.id === stopped.id)?.mc ?? null },
   can: { notNeeded: ['NEW', 'FINDING'].includes(row.status) && !earlier.length && !money.costs.length, putBack, editAmounts: costsOpen(row.status), approve: settling, reopen: finished(row) } };
 }

 /** New load recovery: whoever starts it is its recovery manager, and it begins in Finding a driver. */
 async start(user: User, dto: NewLoadRecoveryDto) {
  requireLoadRecovery(user);
  const { ids, ...made } = await this.db.transaction(async em => {
   const row = await addRecovery(em, user, await checkedDetails(em, dto), dto, true);
   return { id: row.id, numberLabel: loadRecoveryNumber(row.number), ids: await this.notifications.queueLoadRecovery(em, row, 'LR_NEW') };
  });
  this.notifications.dispatch(ids);
  return made;
 }

 /** Edit details: everything but the three places, which Price and miles changes. The history names the fields, never their values. */
 async update(user: User, id: string, dto: UpdateLoadRecoveryDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (['FINISHED', 'NOT_NEEDED'].includes(recovery.status)) throw new ConflictException('Its details can’t be changed any more. Add a note instead.');
   const typed = await checkedDetails(em, dto, recovery), changed: string[] = [];
   const [before]: Record<string, unknown>[] = await em.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE r.id = $1`, [id]);
   const save = async (table: string, where: string, columns: [string, unknown, unknown][]) => {
    const fields = columns.filter(([, value, was]) => value !== was);
    if (fields.length) await em.query(`UPDATE ${table} SET ${fields.map(([column], index) => `"${column}" = $${index + 2}`).join(', ')} WHERE ${where}`, [id, ...fields.map(([, value]) => value)]);
   };
   for (const field of [...RECOVERY_FIELDS, ...Object.keys(DRIVER_FIELDS) as (keyof typeof DRIVER_FIELDS)[]]) if (typed[field] !== before[field]) changed.push(field);
   if (!changed.length) return { id, version: recovery.version };
   if (changed.includes('truckNumber') || changed.includes('truckType')) await this.truckNotAsked(em, recovery, before.truckNumber as string | null, typed);
   await save('load_recoveries', 'id = $1', RECOVERY_FIELDS.map(field => [field, typed[field], before[field]]));
   await save('load_recovery_drivers', `"recoveryId" = $1 AND kind = 'FIRST'`, (Object.entries(DRIVER_FIELDS) as [keyof typeof DRIVER_FIELDS, string][]).map(([field, column]) => [column, typed[field], before[field]]));
   if (changed.includes('dispatcherId')) await em.query(`UPDATE load_recoveries SET "dispatcherRemoved" = false WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'DETAILS_CHANGED', null, { fields: changed });
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** The broker may have agreed to the truck someone drives the load in, so Edit details can't change that one. A 400: nothing is stale, and the rest can still be saved. */
 private async truckNotAsked(em: Q, recovery: LoadRecoveryRow, was: string | null, typed: { truckNumber: string | null; truckType: string | null }) {
  if (!['ON_THE_WAY', 'AMOUNTS'].includes(recovery.status)) return;
  const sam = await firstDriver(em, recovery.id), way = recovery.status === 'ON_THE_WAY';
  const approved = !way && !!(await em.query(`SELECT 1 FROM load_recovery_approvals WHERE "recoveryId" = $1 LIMIT 1`, [recovery.id])).length;
  if (sam.expectedAt) throw new BadRequestException(approved ? `${first(sam.name)} drove this truck with the load and the amounts were approved once, so it can’t be changed any more. Add a note instead.` : way ? `${first(sam.name)} is driving again. Change the truck with Edit under First driver is driving again.`
   : `${first(sam.name)} drove this truck with the load. To correct it, put the load back to On the way and use Edit under First driver is driving again.`);
  const jo = way && !recovery.stoppedDriverId ? await holder(em, recovery.id) : null;
  // Once theirs says what is typed here, it was corrected there first.
  if (!jo || same(jo.truckNumber) !== same(was) || same(jo.truckNumber) === same(typed.truckNumber) && jo.truckType === typed.truckType) return;
  const [took]: unknown[] = await em.query(`SELECT 1 FROM load_recovery_events WHERE "recoveryId" = $1 AND kind = 'LOAD_GIVEN' AND metadata->>'driverId' = $2 AND metadata->>'take' = 'STOPPED'`, [recovery.id, jo.id]);
  if (took) throw new BadRequestException(`${first(jo.name)} took the load in this truck. Correct it with Edit under Recovery driver first.`);
 }

 /** Start on a report: whoever presses it is its recovery manager. */
 async begin(user: User, id: string, version: number) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, version);
   if (recovery.status !== 'NEW') throw new ConflictException('This load recovery was already started.');
   await em.query(`UPDATE load_recoveries SET status = 'FINDING', "managerId" = $2 WHERE id = $1`, [id, user.id]);
   await addEvent(em, user, id, 'STARTED');
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** Its recovery manager is who to ask, not a lock: anyone who can act may take it over, once it is started and unless it isn't needed. */
 async become(user: User, id: string, version: number) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, version);
   if (recovery.status === 'NEW') throw new ConflictException('Press Start to work on it. You become its recovery manager.');
   if (recovery.status === 'NOT_NEEDED') throw new ConflictException('This load recovery was marked as not needed.');
   if (recovery.managerId === user.id) throw new ConflictException('You are already its recovery manager.');
   await em.query(`UPDATE load_recoveries SET "managerId" = $2 WHERE id = $1`, [id, user.id]);
   await addEvent(em, user, id, 'MANAGER_CHANGED');
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** Final. Only before anyone else had the load; it keeps no driver busy any more. */
 async notNeeded(user: User, id: string, dto: NotNeededDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   const [{ given }]: { given: boolean }[] = await em.query(`SELECT EXISTS(SELECT 1 FROM load_recovery_drivers WHERE "recoveryId" = $1 AND ${HAD_LOAD}) AS given`, [id]);
   if (!['NEW', 'FINDING'].includes(recovery.status) || given) throw new ConflictException('Only a load nobody else has had can be marked as not needed.');
   if ((await em.query(`SELECT 1 FROM load_recovery_costs WHERE "recoveryId" = $1 AND "removedAt" IS NULL LIMIT 1`, [id])).length) throw new ConflictException('This load has costs. Remove them with Edit amounts first, or choose First driver can continue.');
   await em.query(`UPDATE load_recoveries SET status = 'NOT_NEEDED' WHERE id = $1`, [id]);
   await freeDrivers(em, id);
   await addEvent(em, user, id, 'NOT_NEEDED', dto.reason);
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** A note, in every state. It doesn't move the version, so writing one never stops someone else's change. */
 async note(user: User, id: string, dto: LoadRecoveryNoteDto) {
  requireLoadRecovery(user);
  if (!(await this.db.query(`SELECT 1 FROM load_recoveries WHERE id = $1`, [id])).length) throw new NotFoundException();
  await addEvent(this.db, user, id, 'NOTE', dto.note, {},
   // Someone given the tick with the readers' page still open (section 102): its note is always shared, and that page doesn't say so.
   dto.shared ?? LOAD_RECOVERY_READERS.includes(user.role));
  return { id };
 }

 /** Removes a note or a typed reason for good; the history keeps that it was there, who cleared it and why. */
 async clearNote(user: User, id: string, dto: ClearNoteDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id);
   if (!dto.eventId) {
    if (!recovery.note) throw new ConflictException('This note was already cleared.');
    await em.query(`UPDATE load_recoveries SET note = NULL WHERE id = $1`, [id]);
    await addEvent(em, user, id, 'NOTE_CLEARED', dto.reason);
    return { id, version: await movedVersion(em, id) };
   }
   const [event]: Typed[] = await em.query(`SELECT kind, body, metadata FROM load_recovery_events WHERE id = $1 AND "recoveryId" = $2`, [dto.eventId, id]);
   if (!event || !CLEARABLE.includes(event.kind)) throw new NotFoundException();
   if (event.body === null) throw new ConflictException('This note was already cleared.');
   const approvals = await approvalsOf(em, id);
   if (clearsSomeoneElse(user, approvals, event)) throw new ConflictException(CLEARS_SOMEONE_ELSE);
   await clearReasons(em, user, approvals, event, dto.reason);
   await em.query(`UPDATE load_recovery_events SET body = NULL, "clearedAt" = now(), "clearedBy" = $2, "clearReason" = $3 WHERE id = $1`, [dto.eventId, user.id, dto.reason]);
   // Why a cost was moved stands on the cost as well: it goes from there too, and an Edit amounts opened before can't save it again.
   const [, onCost] = await em.query(`UPDATE load_recovery_costs SET reason = NULL WHERE id = $1 AND reason = $2`, [event.metadata.costId ?? null, event.body]);
   const [, onChoice] = await em.query(`UPDATE load_recovery_choices SET reason = NULL WHERE "recoveryId" = $1 AND about = $2 AND "driverId" IS NOT DISTINCT FROM $3::uuid AND reason = $4`, [id, event.metadata.about ?? null, event.metadata.driverId ?? null, event.body]);
   return { id, version: onCost || onChoice ? await movedVersion(em, id) : recovery.version };
  });
 }
}
