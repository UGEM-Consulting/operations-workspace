import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { NotificationsService } from '../updates/notifications.service';
import type { User } from '../users/user.entity';
import { emptyPayOf, extraOf, leftOf, offerOf, partOf, priceMilesOf, share } from './amounts';
import { checkTicks, type DriverRow, driverRow, first, firstDriver, HAS_LOAD, holder, lastStopped, milesBy, savedMiles, ticksKept } from './holders';
import { ESTIMATE, estimateView, type EstimateRow, findEstimate, fromOf, lastStretch, matches, namedEstimate, nextStretch, recordMiles, settleMiles, splitOf } from './estimates';
import type { AskedDriverDto, CalculateDto, ChangeDriverDto, DeliveredDto, GiveLoadDto, NotDeliveredDto, PriceMilesDto } from './load-recovery.dto';
import { addEvent, freeDrivers, type LoadRecoveryRow, lockRecovery, movedVersion, NAME, type Q, requireLoadRecovery, same, type Saved } from './store';
import { dropIdleChoices } from './worked';

const DRIVER = `d.id, d.kind, d.name, d.phone, d."truckNumber", d."truckType", d."mcId", m.name AS mc, d.place, d."emptyMiles", d."emptyRateCents", d.answer, d.outcome, d."wantsCents", d."agreedCents",
 to_char(d."expectedAt", 'YYYY-MM-DD"T"HH24:MI') AS "expectedAt", d.miles, d."payCents", d."keepsPercent", d."stoppedAt", d."stopProblem", d."stopReason", ${NAME('s')} AS safety, ${NAME('b')} AS "safetyAskedBy",
 d."milesFrom", ${NAME('mb')} AS "milesBy", d."milesAt", d."milesEstimateId",
 CASE WHEN e."drivenMiles" = d."emptyMiles" AND e."fromPlace" = d.place AND (d.kind <> 'ASKED' OR e."toPlace" = r."stoppedAt") THEN jsonb_build_object('id', e.id, 'from', e."fromPlace", 'stop', NULL, 'to', e."toPlace", 'found', e.found, 'drivenMiles', e."drivenMiles", 'leftMiles', 0) END AS "emptyEstimate"`;
const FROM = `load_recovery_drivers d LEFT JOIN mcs m ON m.id = d."mcId" LEFT JOIN users s ON s.id = d."safetyUserId" LEFT JOIN users b ON b.id = d."safetyAskedBy" LEFT JOIN users mb ON mb.id = d."milesBy" LEFT JOIN load_recovery_estimates e ON e.id = d."emptyEstimateId" JOIN load_recoveries r ON r.id = d."recoveryId"`;
const FINDING_ONLY = 'Drivers are asked only while this load recovery is in Finding a driver.';

/**
 * Finding another driver (section 98, slice 2a): the price and miles, who was asked, who gets the load, and how it ended. The one who
 * gets it is the same row as when they were asked, so their details are typed and kept once. The workspace can't see holds, licenses
 * or hours for a typed driver: the control is a named person in Safety and the ticks, kept in the history.
 */
@Injectable()
export class LoadRecoveryDriversService {
 constructor(private readonly db: DataSource, private readonly notifications: NotificationsService) {}

 /** For the page: the drivers asked, closest first; who has the load, or had it at the end; those who stopped before, and the first driver while they drive on. */
 async read(id: string) {
  const [asked, held] = await Promise.all([this.db.query(`SELECT ${DRIVER} FROM ${FROM} WHERE d."recoveryId" = $1 AND d.kind = 'ASKED' AND d."removedAt" IS NULL ORDER BY d."emptyMiles" NULLS LAST, d."createdAt"`, [id]),
   this.db.query(`SELECT ${DRIVER} FROM ${FROM} WHERE d."recoveryId" = $1 AND (d.${HAS_LOAD} OR d.outcome = 'STOPPED' OR (d.kind = 'FIRST' AND d."expectedAt" IS NOT NULL)) ORDER BY d."freeAt" NULLS LAST`, [id])]) as [DriverRow[], (DriverRow & { mc: string | null; outcome: string | null })[]];
  return { asked, given: held.find(row => row.kind !== 'FIRST' && !row.outcome) ?? null, earlier: held.filter(row => row.outcome), driving: held.find(row => row.kind === 'FIRST') ?? null };
 }

 /** Reads only: what the dialogs show while someone types. Every amount shown anywhere comes from here. */
 async calculate(user: User, id: string, dto: CalculateDto) {
  requireLoadRecovery(user);
  const [saved]: LoadRecoveryRow[] = await this.db.query(`SELECT * FROM load_recoveries WHERE id = $1`, [id]);
  if (!saved) throw new NotFoundException();
  const had = await milesBy(this.db, id);
  const typed = (key: 'price' | 'wholeMiles' | 'milesDriven', was: number | null) => dto[key] === undefined ? was : dto[key];
  // The map's split of what is typed (slice 5a): another stop, which the dialog says it is about, splits the miles left; Price and miles the last stretch, whose miles follow it unless some are typed.
  const estimate = dto.estimateId ? await findEstimate(this.db, user, id, dto.estimateId) : null, stop = dto.about === 'STOP';
  const stretch = estimate && estimate.stopPlace !== null ? await (stop ? nextStretch : lastStretch)(this.db, saved) : null, split = estimate && stretch && splitOf(estimate, typed('wholeMiles', saved.wholeMiles) ?? null, stretch);
  const driven = split && !stop && !saved.stoppedDriverId && dto.milesDriven === undefined ? split.miles : typed('milesDriven', had.milesDriven);
  const miles = priceMilesOf({ priceCents: typed('price', saved.priceCents), wholeMiles: typed('wholeMiles', saved.wholeMiles), milesDriven: driven, others: had.others }), offer = miles && offerOf(miles);
  // Without a price there is no offer, but the map's list still says what is left.
  return { split, milesLeft: leftOf(typed('wholeMiles', saved.wholeMiles) ?? null, [driven ?? null, ...had.others]), offer, extraCents: offer && dto.pay != null ? extraOf(offer, dto.pay) : null, emptyCents: dto.emptyMiles != null && dto.emptyRate != null ? emptyPayOf(dto.emptyMiles, dto.emptyRate) : null,
   partCents: offer && dto.pay != null && dto.miles != null && dto.miles <= offer.milesLeft ? partOf(offer, dto.pay, dto.miles) : null,
   keepsCents: dto.pay != null && dto.keeps ? share(dto.pay, dto.keeps, 100) : null, driverCents: dto.pay != null && dto.keeps ? dto.pay - share(dto.pay, dto.keeps, 100) : null };
 }

 /** For the page: the last stretch and the estimate behind it, which Price and miles and Edit amounts can make again: only while it is of these places, as the page names it when it saves. Null once the first driver drove the rest. */
 async lastStretch(recovery: LoadRecoveryRow) {
  if (!['FINDING', 'ON_THE_WAY', 'AMOUNTS'].includes(recovery.status)) return null;
  const last = await lastStretch(this.db, recovery);
  if (!last) return null;
  const { row, ...stretch } = last;
  const [estimate]: EstimateRow[] = row.milesEstimateId ? await this.db.query(`SELECT ${ESTIMATE} FROM load_recovery_estimates WHERE id = $1`, [row.milesEstimateId]) : [];
  return { ...stretch, estimate: estimate && matches(estimate, stretch) ? estimateView(estimate) : null };
 }

 /** The three places, the price and the miles from the rate confirmation. The history names the fields, never their values. */
 async priceMiles(user: User, id: string, dto: PriceMilesDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (!['FINDING', 'ON_THE_WAY'].includes(recovery.status)) throw new ConflictException(recovery.status === 'NEW' ? 'Press Start to work on it first.' : 'The price and miles can’t be changed here any more.');
   const row = await firstDriver(em, id), driven = row.miles, { others } = await milesBy(em, id), later = others.reduce((sum, miles) => sum + miles, 0);
   // Once someone stopped after the first driver, this is still where the first driver stopped: the recovery's own place is the last stop.
   const was = { ...recovery, stoppedAt: row.stoppedAt ?? recovery.stoppedAt }, last = row.stoppedAt && dto.lastStoppedAt || recovery.stoppedAt;
   const next = { priceCents: dto.price ?? null, wholeMiles: dto.wholeMiles ?? null, origin: dto.origin || null, deliversTo: dto.deliversTo || null, stoppedAt: dto.stoppedAt }, milesDriven = dto.milesDriven ?? null;
   if (next.wholeMiles !== null && milesDriven !== null && milesDriven + later >= next.wholeMiles) throw new BadRequestException(`The miles driven must be fewer than the whole trip.${later ? ` Count the ${later.toLocaleString('en-US')} miles driven after ${first(row.name)} too.` : ''}`);
   if ((others.length || await holder(em, id)) && !priceMilesOf({ ...next, milesDriven, others })) throw new BadRequestException('Another driver or a carrier has had the load, so the price and miles can’t be empty.');
   const changed = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== was[field]);
   // An estimate is of the last driver's miles: once someone stopped after the first driver, theirs are estimated on Edit amounts.
   const estimate = recovery.stoppedDriverId || milesDriven === null ? null : await namedEstimate(em, user, id, dto.estimateId, { from: row.fromPlace ?? next.origin, stop: next.stoppedAt, to: next.deliversTo });
   const split = estimate && splitOf(estimate, next.wholeMiles, { startMiles: row.fromMiles ?? 0, beforeMiles: later + (row.fromMiles ?? 0) });
   // Other miles than the map's, with no new estimate, are the old one changed by hand; the same miles are settled below, by what else changed.
   const kept = estimate?.id ?? row.milesEstimateId, from = estimate || !kept || milesDriven === null ? fromOf(milesDriven, split) : 'HAND', moved = driven !== milesDriven || !!estimate && (kept !== row.milesEstimateId || from !== row.milesFrom);
   if (!changed.length && !moved && last === recovery.stoppedAt) return { id, version: recovery.version };
   await em.query(`UPDATE load_recoveries SET "priceCents" = $2, "wholeMiles" = $3, origin = $4, "deliversTo" = $5, "stoppedAt" = $6 WHERE id = $1`, [id, next.priceCents, next.wholeMiles, next.origin, next.deliversTo, row.stoppedAt ? last : next.stoppedAt]);
   if (last !== recovery.stoppedAt) await em.query(`UPDATE load_recovery_drivers SET "stoppedAt" = $2 WHERE id = $1`, [recovery.stoppedDriverId, last]);
   if (row.stoppedAt && changed.includes('stoppedAt')) {
    await em.query(`UPDATE load_recovery_drivers SET "stoppedAt" = $2 WHERE id = $1`, [row.id, next.stoppedAt]);
    // The next driver's stretch began there.
    await em.query(`UPDATE load_recovery_drivers SET "fromPlace" = $2 WHERE "recoveryId" = $1 AND kind <> 'FIRST' AND "fromPlace" = $3`, [id, next.stoppedAt, was.stoppedAt]);
   }
   if (driven !== milesDriven) await em.query(`UPDATE load_recovery_drivers SET miles = $2 WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id, milesDriven]);
   if (moved) await recordMiles(em, user, row.id, from, kept);
   await settleMiles(em, user, id, recovery.wholeMiles);
   await addEvent(em, user, id, 'PRICE_MILES_CHANGED', null, { fields: [...changed, ...(moved ? ['milesDriven'] : []), ...(last === recovery.stoppedAt ? [] : ['lastStoppedAt'])] });
   await dropIdleChoices(em, id);
   return { id, version: await movedVersion(em, id) };
  });
 }

 async ask(user: User, id: string, dto: AskedDriverDto): Promise<Saved & { driverId: string }> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.finding(em, id, dto.version); await this.checkMc(em, dto.mcId);
   const estimate = await this.emptyEstimate(em, user, recovery, dto);
   const [row]: { id: string }[] = await em.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, phone, "truckNumber", "truckType", "mcId", place, "emptyMiles", answer, "wantsCents", "createdBy", "emptyEstimateId")
    VALUES ($1, 'ASKED', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`, [id, ...this.askedValues(dto), user.id, estimate]);
   await addEvent(em, user, id, 'DRIVER_ASKED', null, this.askedFacts(row.id, dto));
   return { id, driverId: row.id, version: await movedVersion(em, id) };
  });
 }
 async changeAsked(user: User, id: string, driverId: string, dto: AskedDriverDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.finding(em, id, dto.version);
   const row = await driverRow(em, id, driverId, 'ASKED'), estimate = await this.emptyEstimate(em, user, recovery, dto);
   const next = { driverName: dto.driverName, phone: dto.phone, truckNumber: dto.truckNumber, truckType: dto.truckType, mcId: dto.mcId, place: dto.place || null, emptyMiles: dto.emptyMiles ?? null, answer: dto.answer, wantsCents: dto.pay ?? null };
   const was = { ...row, driverName: row.name }, fields = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== was[field]);
   if (!fields.length && estimate === row.emptyEstimateId) return { id, version: dto.version };
   if (fields.includes('mcId')) await this.checkMc(em, dto.mcId);
   await em.query(`UPDATE load_recovery_drivers SET name = $2, phone = $3, "truckNumber" = $4, "truckType" = $5, "mcId" = $6, place = $7, "emptyMiles" = $8, answer = $9, "wantsCents" = $10, "emptyEstimateId" = $11 WHERE id = $1`, [driverId, ...this.askedValues(dto), estimate]);
   await addEvent(em, user, id, 'ANSWER_CHANGED', null, { ...this.askedFacts(driverId, dto), fields: fields.length ? fields : ['emptyMiles'] });
   return { id, version: await movedVersion(em, id) };
  });
 }
 /** Hides the driver; who, when and what they wanted stay. */
 async removeAsked(user: User, id: string, driverId: string, version: number): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   await this.finding(em, id, version); await driverRow(em, id, driverId, 'ASKED');
   await em.query(`UPDATE load_recovery_drivers SET "removedAt" = now(), "removedBy" = $2 WHERE id = $1`, [driverId, user.id]);
   await addEvent(em, user, id, 'ASKED_REMOVED', null, { driverId });
   return { id, version: await movedVersion(em, id) };
  });
 }

 async give(user: User, id: string, driverId: string, dto: GiveLoadDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.finding(em, id, dto.version, 'Someone already has this load, or it is over.'), row = await driverRow(em, id, driverId, 'ASKED');
   if (row.answer !== 'YES') throw new ConflictException(`Record that ${first(row.name)} wants to go first.`);
   if (!(await savedMiles(em, recovery))) throw new ConflictException('Add the price and miles first.');
   const stopped = await lastStopped(em, recovery);
   if (dto.take === 'STOPPED' && stopped.carrier) throw new BadRequestException('The load stopped with a carrier, so there is no truck of ours to drive.');
   const truck = dto.take === 'STOPPED' ? stopped : { truckNumber: row.truckNumber, truckType: row.truckType };
   await checkTicks(em, dto, row, truck.truckNumber, stopped);
   await em.query(`UPDATE load_recovery_drivers SET kind = 'RECOVERY', "truckNumber" = $2, "truckType" = $3, "agreedCents" = $4, "expectedAt" = $5, "emptyMiles" = $6, "emptyRateCents" = $7, "safetyUserId" = $8, "safetyAskedBy" = $9, "keepsPercent" = $10, "busyAt" = now() WHERE id = $1`,
    [driverId, truck.truckNumber, truck.truckType, dto.pay, dto.expectedAt, dto.emptyMiles || null, dto.emptyMiles ? dto.emptyRate : null, dto.safetyUserId, user.id, dto.keeps ?? null]);
   await em.query(`UPDATE load_recoveries SET status = 'ON_THE_WAY' WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'LOAD_GIVEN', null, { driverId, agreedCents: dto.pay, take: dto.take, ...ticksKept(dto, truck.truckNumber) });
   await dropIdleChoices(em, id);
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** Edit on the recovery driver: the time, the pay, the phone and the truck. Another truck asks Safety and the rest again. */
 async change(user: User, id: string, driverId: string, dto: ChangeDriverDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (recovery.status !== 'ON_THE_WAY') throw new ConflictException('The recovery driver can be changed only while the load is on the way.');
   const row = await driverRow(em, id, driverId, 'RECOVERY');
   const next = { phone: dto.phone, truckNumber: dto.truckNumber, truckType: dto.truckType, agreedCents: dto.pay, expectedAt: dto.expectedAt, emptyMiles: dto.emptyMiles || null, emptyRateCents: dto.emptyMiles ? dto.emptyRate! : null, keepsPercent: dto.keeps ?? null };
   const fields = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== row[field]), newTruck = same(next.truckNumber) !== same(row.truckNumber) || fields.includes('truckType');
   if (!fields.length) return { id, version: recovery.version };
   if (newTruck) { await checkTicks(em, dto, row, dto.truckNumber, await lastStopped(em, recovery)); await em.query(`UPDATE load_recovery_drivers SET "safetyUserId" = $2, "safetyAskedBy" = $3 WHERE id = $1`, [driverId, dto.safetyUserId, user.id]); }
   await em.query(`UPDATE load_recovery_drivers SET ${fields.map((field, index) => `"${field}" = $${index + 2}`).join(', ')} WHERE id = $1`, [driverId, ...fields.map(field => next[field])]);
   await addEvent(em, user, id, 'DRIVER_CHANGED', null, { driverId, fields, ...(fields.includes('agreedCents') ? { agreedCents: dto.pay } : {}), ...(newTruck ? ticksKept(dto, dto.truckNumber) : {}) });
   await dropIdleChoices(em, id);
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** Whoever has the load drove all the miles that were left: a recovery driver or carrier for the whole pay agreed, the first driver by miles. */
 async delivered(user: User, id: string, dto: DeliveredDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.tell(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (recovery.status !== 'ON_THE_WAY') throw new ConflictException('Only a load on the way can be marked as delivered.');
   // The receiver's own time, in the US: never later than the same clock time in UTC.
   if (dto.deliveredAt > new Date().toISOString().slice(0, 16)) throw new BadRequestException('That time hasn’t come yet. Type when it was delivered.');
   const has = await holder(em, id), miles = await savedMiles(em, recovery), left = miles && offerOf(miles).milesLeft;
   if (has) await em.query(`UPDATE load_recovery_drivers SET miles = $2, "payCents" = "agreedCents" WHERE id = $1`, [has.id, left]);
   const before = has ? undefined : await this.firstDrove(em, id, own => miles ? own! + left! : own);
   return this.ended(em, user, recovery, 'DELIVERED', null, dto.deliveredAt, before);
  });
 }
 /** The load is lost, or nobody can take it. While someone has it, their miles with the load are asked, and their pay for them; the first driver's miles are in all, and paid by miles. */
 async notDelivered(user: User, id: string, dto: NotDeliveredDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.tell(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (!['FINDING', 'ON_THE_WAY'].includes(recovery.status)) throw new ConflictException('Only a load that isn’t delivered yet can be marked as not delivered.');
   const has = recovery.status === 'ON_THE_WAY' ? await holder(em, id) : null;
   if (recovery.status === 'ON_THE_WAY' && !has) {
    const row = await firstDriver(em, id), { others } = await milesBy(em, id), least = row.miles ?? 0, most = recovery.wholeMiles === null ? 9999 : recovery.wholeMiles - others.reduce((sum, miles) => sum + miles, 0);
    if (dto.miles == null || dto.miles < least || dto.miles > most) throw new BadRequestException(`Type the miles ${first(row.name)} drove in all, from ${least.toLocaleString('en-US')} to ${most.toLocaleString('en-US')}.`);
    if (dto.pay != null) throw new BadRequestException('The first driver is paid by miles, so no pay is asked.');
    return this.ended(em, user, recovery, 'NOT_DELIVERED', dto.reason, null, await this.firstDrove(em, id, () => dto.miles!));
   }
   if (has) {
    const miles = await savedMiles(em, recovery), left = miles ? offerOf(miles).milesLeft : 0;
    if (dto.miles == null || dto.miles > left) throw new BadRequestException(`Type the miles the ${has.kind === 'CARRIER' ? 'carrier' : 'driver'} drove with the load, up to ${left.toLocaleString('en-US')}.`);
    if (dto.pay == null) throw new BadRequestException(`Type the ${has.kind === 'CARRIER' ? 'carrier' : 'driver'}’s pay for those miles.`);
    await em.query(`UPDATE load_recovery_drivers SET miles = $2, "payCents" = $3 WHERE id = $1`, [has.id, dto.miles, dto.pay]);
    await recordMiles(em, user, has.id, 'TYPED', null);
   } else if (dto.miles != null || dto.pay != null) throw new BadRequestException('Miles and pay are asked only when a driver has the load.');
   return this.ended(em, user, recovery, 'NOT_DELIVERED', dto.reason, null);
  });
 }
 /** The group is told in the step that ends it, and sent once that is saved. */
 private async tell(work: (em: EntityManager) => Promise<Saved & { ids: string[] }>): Promise<Saved> {
  const { ids, ...saved } = await this.db.transaction(work);
  this.notifications.dispatch(ids);
  return saved;
 }
 private async ended(em: EntityManager, user: User, recovery: LoadRecoveryRow, kind: 'DELIVERED' | 'NOT_DELIVERED', reason: string | null, at: string | null, milesBefore?: number | null): Promise<Saved & { ids: string[] }> {
  await em.query(`UPDATE load_recoveries SET status = 'AMOUNTS', "deliveredAt" = $2 WHERE id = $1`, [recovery.id, at]);
  await freeDrivers(em, recovery.id);
  await dropIdleChoices(em, recovery.id);
  // Where it ended from, and the first driver's miles before, so a mistake can be put back (stops.service.ts).
  await addEvent(em, user, recovery.id, kind, reason, { from: recovery.status, ...(milesBefore === undefined ? {} : { milesBefore }) });
  return { id: recovery.id, version: await movedVersion(em, recovery.id), ids: await this.notifications.queueLoadRecovery(em, recovery, kind === 'DELIVERED' ? 'LR_DELIVERED' : 'LR_NOT_DELIVERED') };
 }

 /** The first driver's miles in all, and what they were before. */
 private async firstDrove(em: Q, id: string, inAll: (own: number | null) => number | null) {
  const row = await firstDriver(em, id);
  await em.query(`UPDATE load_recovery_drivers SET miles = $2 WHERE id = $1`, [row.id, inAll(row.miles)]);
  return row.miles;
 }
 private async finding(em: Q, id: string, version: number, words = FINDING_ONLY) {
  const recovery = await lockRecovery(em, id, version);
  if (recovery.status !== 'FINDING') throw new ConflictException(words);
  return recovery;
 }
 /** Their empty miles are the map's only while they are the ones it gave. */
 private async emptyEstimate(em: Q, user: User, recovery: LoadRecoveryRow, dto: AskedDriverDto) {
  const estimate = await namedEstimate(em, user, recovery.id, dto.estimateId, { from: dto.place || null, stop: null, to: recovery.stoppedAt });
  return estimate && estimate.drivenMiles === dto.emptyMiles ? estimate.id : null;
 }
 private async checkMc(em: Q, mcId: string) {
  if (!(await em.query(`SELECT 1 FROM mcs WHERE id = $1 AND "archivedAt" IS NULL AND NOT "accountsOnly"`, [mcId])).length) throw new BadRequestException('Choose an MC from the list.');
 }
 private askedValues(dto: AskedDriverDto) { return [dto.driverName, dto.phone, dto.truckNumber, dto.truckType, dto.mcId, dto.place || null, dto.emptyMiles ?? null, dto.answer, dto.pay ?? null]; }
 /** What the history keeps of an answer: numbers and the driver's row, never a name or a place. */
 private askedFacts(driverId: string, dto: AskedDriverDto) { return { driverId, answer: dto.answer, ...(dto.pay != null ? { wantsCents: dto.pay } : {}), ...(dto.emptyMiles != null ? { emptyMiles: dto.emptyMiles } : {}) }; }
}
