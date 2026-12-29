import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { phoneSqlOf } from '../onboarding/already-here';
import type { User } from '../users/user.entity';
import { offerOf } from './amounts';
import { checkTicks, type DriverRow, driverRow, first, firstDriver, holder, lastStopped, milesBy, savedMiles, ticksKept } from './holders';
import { fromOf, namedEstimate, nextStretch, recordMiles, settleMiles, splitOf } from './estimates';
import type { CarrierDto, ContinueDto, DidNotGoDto, PutBackDto, StoppedAgainDto, StoppedDto, StopDto } from './load-recovery.dto';
import { loadRecoveryNumber } from './number';
import { addEvent, BUSY, type LoadRecoveryRow, type Q, same, sameSql, type Saved } from './store';
import { changeLoad } from './worked';

const words = (miles: number) => miles.toLocaleString('en-US');
/** "Lakeside Carriers, LLC" and "LAKESIDE CARRIERS" are one company. */
const company = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/( (llc|l l c|inc|incorporated|corp|corporation|co|company|ltd))+$/, '').replace(/ /g, '');
export interface PutBack { to: 'ON_THE_WAY' | 'FINDING'; /** Who is on another recovery by now, so it can't go back. */ blockedBy: { id: string; numberLabel: string; name: string } | null }

/**
 * When the first plan doesn't hold (section 98, slice 2b): whoever has the load stops too or didn't go, the first driver drives on, the
 * broker found a carrier, or the load was marked as delivered or not delivered by mistake.
 */
@Injectable()
export class LoadRecoveryStopsService {
 constructor(private readonly db: DataSource) {}

 /** A recovery driver or carrier stops too: their miles and the part of their pay for them, and the load needs someone again. */
 async stopped(user: User, id: string, driverId: string, dto: StoppedDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   const row = await this.has(em, recovery, driverId), miles = await savedMiles(em, recovery), left = miles ? offerOf(miles).milesLeft : 0;
   if (dto.miles >= left) throw new BadRequestException(`Type the miles ${this.who(row)} drove with the load: fewer than ${words(left)}, or mark the load as delivered.`);
   const { from, estimateId } = await this.source(em, user, recovery, dto);
   await em.query(`UPDATE load_recovery_drivers SET outcome = 'STOPPED', "fromPlace" = $7, "stoppedAt" = $2, "stopProblem" = $3, "stopReason" = $4, miles = $5, "payCents" = $6, "freeAt" = now() WHERE id = $1`, [row.id, dto.stoppedAt, ...this.problem(dto), dto.miles, dto.pay, recovery.stoppedAt]);
   await recordMiles(em, user, row.id, from, estimateId);
   // The first driver's own stop is kept with them: from now on the recovery's place is this one.
   await em.query(`UPDATE load_recovery_drivers SET "stoppedAt" = coalesce("stoppedAt", $2) WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id, recovery.stoppedAt]);
   await em.query(`UPDATE load_recoveries SET status = 'FINDING', "stoppedAt" = $2, "stoppedDriverId" = $3 WHERE id = $1`, [id, dto.stoppedAt, row.id]);
   await this.askAgain(em, id);
   await addEvent(em, user, id, 'DRIVER_STOPPED', null, { driverId: row.id, problem: dto.problem, miles: dto.miles, payCents: dto.pay });
  });
 }

 /** They never drove with the load: no miles, no pay, and what the others answered still holds. */
 async didNotGo(user: User, id: string, driverId: string, dto: DidNotGoDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   const row = await this.has(em, recovery, driverId);
   await em.query(`UPDATE load_recovery_drivers SET outcome = 'DID_NOT_GO', miles = 0, "payCents" = 0, "freeAt" = now() WHERE id = $1`, [row.id]);
   await em.query(`UPDATE load_recoveries SET status = 'FINDING' WHERE id = $1`, [id]);
   // Nothing is theirs to pay or get any more: what was chosen for them goes back to the usual.
   await em.query(`DELETE FROM load_recovery_choices WHERE "recoveryId" = $1 AND ($2 IN ("driverId", "whoDriverId"))`, [id, row.id]);
   await addEvent(em, user, id, 'DRIVER_DID_NOT_GO', dto.reason, { driverId: row.id });
  });
 }

 /** The first driver, repaired or rested, drives on. Asked like anyone who takes the load. */
 async firstContinues(user: User, id: string, dto: ContinueDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   if (recovery.status !== 'FINDING') throw new ConflictException(recovery.status === 'NEW' ? 'Press Start to work on it first.' : 'Someone already has this load, or it is over.');
   const row = await firstDriver(em, id);
   await checkTicks(em, dto, { name: row.name, mcId: recovery.mcId }, dto.truckNumber, await lastStopped(em, recovery));
   await this.saveFirst(em, user, row.id, dto, true);
   await em.query(`UPDATE load_recoveries SET status = 'ON_THE_WAY' WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'FIRST_CONTINUES', null, { driverId: row.id, ...ticksKept(dto, dto.truckNumber) });
  });
 }
 /** Edit while the first driver drives: the time, or another truck, which asks Safety and the rest again. */
 async changeFirst(user: User, id: string, dto: ContinueDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   const row = await this.firstDriving(em, recovery), next = { expectedAt: dto.expectedAt, truckNumber: dto.truckNumber, truckType: dto.truckType };
   const fields = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== row[field]), newTruck = same(next.truckNumber) !== same(row.truckNumber) || fields.includes('truckType');
   if (!fields.length) return false;
   if (newTruck) await checkTicks(em, dto, { name: row.name, mcId: recovery.mcId }, dto.truckNumber, await lastStopped(em, recovery));
   await this.saveFirst(em, user, row.id, dto, newTruck);
   await addEvent(em, user, id, 'DRIVER_CHANGED', null, { driverId: row.id, first: true, fields, ...(newTruck ? ticksKept(dto, dto.truckNumber) : {}) });
  });
 }
 async firstStoppedAgain(user: User, id: string, dto: StoppedAgainDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   const row = await this.firstDriving(em, recovery), who = first(row.name), { milesDriven, others } = await milesBy(em, id), had = milesDriven ?? 0;
   const most = recovery.wholeMiles === null ? 9999 : recovery.wholeMiles - others.reduce((sum, miles) => sum + miles, 0) - 1;
   if (dto.miles < had || dto.miles > most) throw new BadRequestException(`Type all the miles ${who} drove: from ${words(had)} to ${words(most)}. If ${who} drove the rest of the trip, mark the load as delivered.`);
   const { from, estimateId } = await this.source(em, user, recovery, dto), known = milesDriven !== null;
   // Their last stretch began where the load was, after the miles they had: an estimate splits only what was left there. With no miles typed before, it began at the origin.
   await em.query(`UPDATE load_recovery_drivers SET miles = $2, "expectedAt" = NULL, "stoppedAt" = NULL, "stopProblem" = $3, "stopReason" = $4, "fromPlace" = $5, "fromMiles" = $6 WHERE id = $1`, [row.id, dto.miles, ...this.problem(dto), known ? recovery.stoppedAt : null, known ? had : null]);
   await recordMiles(em, user, row.id, from, estimateId);
   await em.query(`UPDATE load_recoveries SET status = 'FINDING', "stoppedAt" = $2, "stoppedDriverId" = NULL WHERE id = $1`, [id, dto.stoppedAt]);
   await this.askAgain(em, id);
   await addEvent(em, user, id, 'FIRST_STOPPED_AGAIN', null, { driverId: row.id, problem: dto.problem, miles: dto.miles });
  });
 }

 /** The broker gave the load to a carrier of theirs and pays it from the load's price: nothing about it is checked but that it isn't one of ours. */
 async carrier(user: User, id: string, dto: CarrierDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   if (recovery.status !== 'FINDING') throw new ConflictException(recovery.status === 'NEW' ? 'Press Start to work on it first.' : 'Someone already has this load, or it is over.');
   if (!(await savedMiles(em, recovery))) throw new ConflictException('Add the price and miles first.');
   await this.notOurs(em, dto);
   const [row]: { id: string }[] = await em.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, phone, "agreedCents", "expectedAt", "busyAt", "createdBy") VALUES ($1, 'CARRIER', $2, $3, $4, $5, now(), $6) RETURNING id`,
    [id, dto.carrier, dto.phone || null, dto.price, dto.expectedAt, user.id]);
   await em.query(`UPDATE load_recoveries SET status = 'ON_THE_WAY' WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'CARRIER_GIVEN', null, { driverId: row.id, agreedCents: dto.price, notOurs: true });
  });
 }
 async changeCarrier(user: User, id: string, driverId: string, dto: CarrierDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   if (recovery.status !== 'ON_THE_WAY') throw new ConflictException('The carrier can be changed only while the load is on the way.');
   const row = await driverRow(em, id, driverId, 'CARRIER'), next = { name: dto.carrier, phone: dto.phone || null, agreedCents: dto.price, expectedAt: dto.expectedAt };
   const fields = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== row[field]), renamed = fields.includes('name');
   if (!fields.length) return false;
   if (renamed) await this.notOurs(em, dto);
   await em.query(`UPDATE load_recovery_drivers SET ${fields.map((field, index) => `"${field}" = $${index + 2}`).join(', ')} WHERE id = $1`, [row.id, ...fields.map(field => next[field])]);
   await addEvent(em, user, id, 'CARRIER_CHANGED', null, { driverId: row.id, fields: fields.map(field => field === 'name' ? 'carrier' : field), ...(fields.includes('agreedCents') ? { agreedCents: dto.price } : {}), ...(renamed ? { notOurs: true } : {}) });
  });
 }

 /** For the page: where a load marked by mistake goes back to, and who stops that. Null when it can't. */
 async putBackTo(recovery: Pick<LoadRecoveryRow, 'id' | 'status'>): Promise<PutBack | null> {
  const end = recovery.status === 'AMOUNTS' && !(await this.approved(this.db, recovery.id)) ? await this.lastEnd(this.db, recovery.id) : null;
  return end && { to: end.from, blockedBy: await this.elsewhere(this.db, recovery.id, end.id) };
 }
 /** Before the first approval only. Its drivers are busy again in the same step, and the miles and pay its end filled in go. */
 async putBack(user: User, id: string, dto: PutBackDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   if (recovery.status === 'AMOUNTS' && await this.approved(em, id)) throw new ConflictException('These amounts were approved once, so this can’t be put back. Correct them with Edit amounts.');
   const end = recovery.status === 'AMOUNTS' ? await this.lastEnd(em, id) : null;
   if (!end) throw new ConflictException('Only a load marked as delivered or not delivered can be put back, before its amounts are approved.');
   const other = await this.elsewhere(em, id, end.id);
   if (other) throw new ConflictException(`${other.name} is now on ${other.numberLabel}, so this can’t go back to ${end.from === 'FINDING' ? 'Finding a driver' : 'On the way'}. Open ${other.numberLabel} to see who has ${first(other.name)}.`);
   await em.query(`UPDATE load_recovery_drivers SET "freeAt" = NULL, miles = CASE WHEN kind = 'FIRST' THEN miles END, "payCents" = NULL WHERE "recoveryId" = $1 AND "freeAt" = (SELECT "createdAt" FROM load_recovery_events WHERE id = $2)`, [id, end.id]);
   await em.query(`UPDATE load_recovery_drivers SET "milesFrom" = NULL, "milesBy" = NULL, "milesAt" = NULL, "milesEstimateId" = NULL WHERE "recoveryId" = $1 AND miles IS NULL`, [id]);
   if (end.milesBefore !== undefined) await em.query(`UPDATE load_recovery_drivers SET miles = $2 WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id, end.milesBefore]);
   await em.query(`UPDATE load_recoveries SET status = $2, "deliveredAt" = NULL WHERE id = $1`, [id, end.from]);
   // The whole trip may have changed since those miles were the map's.
   await settleMiles(em, user, id, recovery.wholeMiles);
   // Edit amounts can leave no miles for whoever drives on, and the next delivery would be worked out from none.
   const { milesDriven, others } = await milesBy(em, id);
   if (recovery.wholeMiles !== null && others.reduce((sum, miles) => sum + miles, milesDriven ?? 0) >= recovery.wholeMiles) throw new ConflictException(`No miles of the whole trip would be left to drive. Correct the ${end.milesBefore === undefined ? 'miles' : 'whole trip’s miles'} in Edit amounts first.`);
   // Someone drives those miles after all.
   await em.query(`DELETE FROM load_recovery_choices WHERE "recoveryId" = $1 AND about = 'NOBODY_DROVE'`, [id]);
   await addEvent(em, user, id, 'PUT_BACK', dto.reason, { to: end.from });
  });
 }
 /** Its drivers were freed in the step that wrote this event, so both carry the same time. */
 private async approved(q: Q, id: string) { return (await q.query(`SELECT 1 FROM load_recovery_approvals WHERE "recoveryId" = $1 LIMIT 1`, [id])).length > 0; }
 private async lastEnd(q: Q, id: string): Promise<{ id: string; from: PutBack['to']; milesBefore?: number | null } | null> {
  const [event]: { id: string; metadata: { from: PutBack['to']; milesBefore?: number | null } }[] = await q.query(`SELECT id, metadata FROM load_recovery_events WHERE "recoveryId" = $1 AND kind IN ('DELIVERED','NOT_DELIVERED') ORDER BY seq DESC LIMIT 1`, [id]);
  return event ? { id: event.id, ...event.metadata } : null;
 }
 /** A driver it would make busy who is busy on another recovery by now. Drivers are typed, so one is the same person only by name with the phone or the truck too. */
 private async elsewhere(q: Q, id: string, endId: string): Promise<PutBack['blockedBy']> {
  const [row]: { id: string; number: number; name: string }[] = await q.query(`SELECT r.id, r.number, mine.name FROM load_recovery_drivers mine
    JOIN load_recovery_drivers d ON d."recoveryId" <> mine."recoveryId" AND ${BUSY('d')} AND ${sameSql('d.name')} = ${sameSql('mine.name')}
     AND (${phoneSqlOf('d.phone')} = ${phoneSqlOf('mine.phone')} OR ${sameSql('d."truckNumber"')} = ${sameSql('mine."truckNumber"')})
    JOIN load_recoveries r ON r.id = d."recoveryId"
   WHERE mine."recoveryId" = $1 AND mine.kind <> 'CARRIER' AND mine."freeAt" = (SELECT "createdAt" FROM load_recovery_events WHERE id = $2) ORDER BY r.number LIMIT 1`, [id, endId]);
  return row ? { id: row.id, numberLabel: loadRecoveryNumber(row.number), name: row.name } : null;
 }

 /** Where the miles of a stop come from, read before it is saved. */
 private async source(em: Q, user: User, recovery: LoadRecoveryRow, dto: StopDto) {
  const stretch = await nextStretch(em, recovery), estimate = await namedEstimate(em, user, recovery.id, dto.estimateId, { ...stretch, stop: dto.stoppedAt });
  return { from: fromOf(dto.miles, estimate && splitOf(estimate, recovery.wholeMiles, stretch)), estimateId: estimate?.id ?? null };
 }
 private async has(em: Q, recovery: LoadRecoveryRow, driverId: string): Promise<DriverRow> {
  const row = recovery.status === 'ON_THE_WAY' ? await holder(em, recovery.id) : null;
  if (row?.id !== driverId) throw new ConflictException('This is only for whoever has the load now.');
  return row;
 }
 private async firstDriving(em: Q, recovery: LoadRecoveryRow): Promise<DriverRow> {
  const row = await firstDriver(em, recovery.id);
  if (recovery.status !== 'ON_THE_WAY' || !row.expectedAt) throw new ConflictException('This is only while the first driver has the load again.');
  return row;
 }
 private saveFirst(em: Q, user: User, driverId: string, dto: ContinueDto, asked: boolean) {
  return em.query(`UPDATE load_recovery_drivers SET "expectedAt" = $2, "truckNumber" = $3, "truckType" = $4${asked ? ', "safetyUserId" = $5, "safetyAskedBy" = $6' : ''} WHERE id = $1`, [driverId, dto.expectedAt, dto.truckNumber, dto.truckType, ...(asked ? [dto.safetyUserId, user.id] : [])]);
 }
 private who(row: DriverRow) { return row.kind === 'CARRIER' ? row.name ?? 'the carrier' : first(row.name); }
 /** Why a driver couldn't go on can be about their health: it is on their row only, never in the history. */
 private problem(dto: StopDto) { return [dto.problem, dto.problem === 'DRIVER' ? dto.problemReason : null]; }
 /** The load is somewhere else with fewer miles left, so what the drivers asked said about it no longer holds. The history keeps it. */
 private askAgain(em: Q, id: string) { return em.query(`UPDATE load_recovery_drivers SET answer = 'WAITING', "wantsCents" = NULL, "emptyMiles" = NULL, "emptyEstimateId" = NULL WHERE "recoveryId" = $1 AND kind = 'ASKED' AND "removedAt" IS NULL`, [id]); }
 /** The MCs Add a driver you asked offers: an accounts-only MC has no drivers of ours. */
 private async notOurs(em: Q, dto: CarrierDto) {
  const names: { name: string }[] = await em.query(`SELECT name FROM mcs WHERE "archivedAt" IS NULL AND NOT "accountsOnly"`), ours = names.find(mc => company(mc.name) === company(dto.carrier));
  if (ours) throw new BadRequestException(`${ours.name} is one of our MCs. Choose Add a driver you asked, and add its driver.`);
  if (!dto.notOurs) throw new BadRequestException('Check that this isn’t one of our drivers or MCs, then tick this.');
 }
}
