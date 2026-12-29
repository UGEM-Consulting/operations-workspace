import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SAFETY_PEOPLE_SQL } from '../safety/driver-records';
import type { User } from '../users/user.entity';
import { emptyPayOf, extraOf, offerOf, partOf, type PriceMiles, priceMilesOf } from './amounts';
import type { AskedDriverDto, CalculateDto, ChangeDriverDto, DeliveredDto, GiveLoadDto, NotDeliveredDto, PriceMilesDto, SafetyCheckDto } from './load-recovery.dto';
import { addEvent, freeDrivers, type LoadRecoveryRow, lockRecovery, movedVersion, NAME, type Q, requireLoadRecovery, same, type Saved } from './store';

export interface DriverRow { id: string; kind: string; name: string | null; phone: string | null; truckNumber: string | null; truckType: string | null; mcId: string | null; place: string | null; emptyMiles: number | null; emptyRateCents: number | null;
 answer: string | null; wantsCents: number | null; agreedCents: number | null; expectedAt: string | null; miles: number | null }
const DRIVER = `d.id, d.kind, d.name, d.phone, d."truckNumber", d."truckType", d."mcId", m.name AS mc, d.place, d."emptyMiles", d."emptyRateCents", d.answer, d."wantsCents", d."agreedCents",
 to_char(d."expectedAt", 'YYYY-MM-DD"T"HH24:MI') AS "expectedAt", d.miles, d."payCents", ${NAME('s')} AS safety, ${NAME('b')} AS "safetyAskedBy"`;
const FROM = `load_recovery_drivers d LEFT JOIN mcs m ON m.id = d."mcId" LEFT JOIN users s ON s.id = d."safetyUserId" LEFT JOIN users b ON b.id = d."safetyAskedBy"`;
const FINDING_ONLY = 'Drivers are asked only while this load recovery is in Finding a driver.';
const first = (name: string | null) => name?.split(' ')[0] ?? 'the driver';

/**
 * Finding another driver (section 98, slice 2a): the price and miles, who was asked, who gets the load, and how it ended. The one who
 * gets it is the same row as when they were asked, so their details are typed and kept once. The workspace can't see holds, licenses
 * or hours for a typed driver: the control is a named person in Safety and the ticks, kept in the history.
 */
@Injectable()
export class LoadRecoveryDriversService {
 constructor(private readonly db: DataSource) {}

 /** For the page: the drivers asked, closest first, and the one who has or had the load. */
 async read(id: string) {
  const [asked, given] = await Promise.all([this.db.query(`SELECT ${DRIVER} FROM ${FROM} WHERE d."recoveryId" = $1 AND d.kind = 'ASKED' AND d."removedAt" IS NULL ORDER BY d."emptyMiles" NULLS LAST, d."createdAt"`, [id]),
   this.db.query(`SELECT ${DRIVER} FROM ${FROM} WHERE d."recoveryId" = $1 AND d.kind = 'RECOVERY' ORDER BY d."busyAt" DESC LIMIT 1`, [id])]) as [DriverRow[], DriverRow[]];
  return { asked, given: given[0] ?? null };
 }

 /** Reads only: what the dialogs show while someone types. Every amount shown anywhere comes from here. */
 async calculate(user: User, id: string, dto: CalculateDto) {
  requireLoadRecovery(user);
  const [saved] = await this.db.query(`SELECT r."priceCents", r."wholeMiles", d.miles AS "milesDriven" FROM load_recoveries r LEFT JOIN load_recovery_drivers d ON d."recoveryId" = r.id AND d.kind = 'FIRST' WHERE r.id = $1`, [id]);
  if (!saved) throw new NotFoundException();
  const typed = (key: 'price' | 'wholeMiles' | 'milesDriven', was: number | null) => dto[key] === undefined ? was : dto[key];
  const miles = priceMilesOf({ priceCents: typed('price', saved.priceCents), wholeMiles: typed('wholeMiles', saved.wholeMiles), milesDriven: typed('milesDriven', saved.milesDriven) }), offer = miles && offerOf(miles);
  return { offer, extraCents: offer && dto.pay != null ? extraOf(offer, dto.pay) : null, emptyCents: dto.emptyMiles != null && dto.emptyRate != null ? emptyPayOf(dto.emptyMiles, dto.emptyRate) : null,
   partCents: offer && dto.pay != null && dto.miles != null && dto.miles <= offer.milesLeft ? partOf(offer, dto.pay, dto.miles) : null };
 }

 /** The three places, the price and the miles from the rate confirmation. The history names the fields, never their values. */
 async priceMiles(user: User, id: string, dto: PriceMilesDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (!['FINDING', 'ON_THE_WAY'].includes(recovery.status)) throw new ConflictException(recovery.status === 'NEW' ? 'Press Start to work on it first.' : 'The price and miles can’t be changed here any more.');
   const [{ miles: driven }]: { miles: number | null }[] = await em.query(`SELECT miles FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id]);
   const next = { priceCents: dto.price ?? null, wholeMiles: dto.wholeMiles ?? null, origin: dto.origin || null, deliversTo: dto.deliversTo || null, stoppedAt: dto.stoppedAt }, milesDriven = dto.milesDriven ?? null;
   if (next.wholeMiles !== null && milesDriven !== null && milesDriven >= next.wholeMiles) throw new BadRequestException('The miles driven must be fewer than the whole trip.');
   if (recovery.status === 'ON_THE_WAY' && !priceMilesOf({ ...next, milesDriven })) throw new BadRequestException('A driver has the load, so the price and miles can’t be empty.');
   const changed = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== recovery[field]);
   if (!changed.length && driven === milesDriven) return { id, version: recovery.version };
   await em.query(`UPDATE load_recoveries SET "priceCents" = $2, "wholeMiles" = $3, origin = $4, "deliversTo" = $5, "stoppedAt" = $6 WHERE id = $1`, [id, next.priceCents, next.wholeMiles, next.origin, next.deliversTo, next.stoppedAt]);
   if (driven !== milesDriven) await em.query(`UPDATE load_recovery_drivers SET miles = $2 WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id, milesDriven]);
   await addEvent(em, user, id, 'PRICE_MILES_CHANGED', null, { fields: [...changed, ...(driven === milesDriven ? [] : ['milesDriven'])] });
   return { id, version: await movedVersion(em, id) };
  });
 }

 async ask(user: User, id: string, dto: AskedDriverDto): Promise<Saved & { driverId: string }> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   await this.finding(em, id, dto.version); await this.checkMc(em, dto.mcId);
   const [row]: { id: string }[] = await em.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, phone, "truckNumber", "truckType", "mcId", place, "emptyMiles", answer, "wantsCents", "createdBy")
    VALUES ($1, 'ASKED', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`, [id, ...this.askedValues(dto), user.id]);
   await addEvent(em, user, id, 'DRIVER_ASKED', null, this.askedFacts(row.id, dto));
   return { id, driverId: row.id, version: await movedVersion(em, id) };
  });
 }
 async changeAsked(user: User, id: string, driverId: string, dto: AskedDriverDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   await this.finding(em, id, dto.version);
   const row = await this.driver(em, id, driverId, 'ASKED');
   const next = { driverName: dto.driverName, phone: dto.phone, truckNumber: dto.truckNumber, truckType: dto.truckType, mcId: dto.mcId, place: dto.place || null, emptyMiles: dto.emptyMiles ?? null, answer: dto.answer, wantsCents: dto.pay ?? null };
   const was = { ...row, driverName: row.name }, fields = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== was[field]);
   if (!fields.length) return { id, version: dto.version };
   if (fields.includes('mcId')) await this.checkMc(em, dto.mcId);
   await em.query(`UPDATE load_recovery_drivers SET name = $2, phone = $3, "truckNumber" = $4, "truckType" = $5, "mcId" = $6, place = $7, "emptyMiles" = $8, answer = $9, "wantsCents" = $10 WHERE id = $1`, [driverId, ...this.askedValues(dto)]);
   await addEvent(em, user, id, 'ANSWER_CHANGED', null, { ...this.askedFacts(driverId, dto), fields });
   return { id, version: await movedVersion(em, id) };
  });
 }
 /** Hides the driver; who, when and what they wanted stay. */
 async removeAsked(user: User, id: string, driverId: string, version: number): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   await this.finding(em, id, version); await this.driver(em, id, driverId, 'ASKED');
   await em.query(`UPDATE load_recovery_drivers SET "removedAt" = now(), "removedBy" = $2 WHERE id = $1`, [driverId, user.id]);
   await addEvent(em, user, id, 'ASKED_REMOVED', null, { driverId });
   return { id, version: await movedVersion(em, id) };
  });
 }

 async give(user: User, id: string, driverId: string, dto: GiveLoadDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.finding(em, id, dto.version, 'Someone already has this load, or it is over.'), row = await this.driver(em, id, driverId, 'ASKED');
   if (row.answer !== 'YES') throw new ConflictException(`Record that ${first(row.name)} wants to go first.`);
   if (!(await this.savedMiles(em, recovery))) throw new ConflictException('Add the price and miles first.');
   const stopped = await this.stoppedTruck(em, id), truck = dto.take === 'STOPPED' ? stopped : { truckNumber: row.truckNumber, truckType: row.truckType };
   await this.checkTicks(em, dto, row, recovery, same(truck.truckNumber) !== same(stopped.truckNumber));
   await em.query(`UPDATE load_recovery_drivers SET kind = 'RECOVERY', "truckNumber" = $2, "truckType" = $3, "agreedCents" = $4, "expectedAt" = $5, "emptyMiles" = $6, "emptyRateCents" = $7, "safetyUserId" = $8, "safetyAskedBy" = $9, "busyAt" = now() WHERE id = $1`,
    [driverId, truck.truckNumber, truck.truckType, dto.pay, dto.expectedAt, dto.emptyMiles ?? null, dto.emptyMiles ? dto.emptyRate : null, dto.safetyUserId, user.id]);
   await em.query(`UPDATE load_recoveries SET status = 'ON_THE_WAY' WHERE id = $1`, [id]);
   await addEvent(em, user, id, 'LOAD_GIVEN', null, { driverId, agreedCents: dto.pay, ...this.ticksKept(dto, truck.truckNumber) });
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** Edit on the recovery driver: the time, the pay, the phone and the truck. Another truck asks Safety and the rest again. */
 async change(user: User, id: string, driverId: string, dto: ChangeDriverDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (recovery.status !== 'ON_THE_WAY') throw new ConflictException('The recovery driver can be changed only while the load is on the way.');
   const row = await this.driver(em, id, driverId, 'RECOVERY'), stopped = await this.stoppedTruck(em, id);
   const next = { phone: dto.phone, truckNumber: dto.truckNumber, truckType: dto.truckType, agreedCents: dto.pay, expectedAt: dto.expectedAt, emptyMiles: dto.emptyMiles ?? null, emptyRateCents: dto.emptyMiles ? dto.emptyRate! : null };
   const fields = (Object.keys(next) as (keyof typeof next)[]).filter(field => next[field] !== row[field]), newTruck = same(next.truckNumber) !== same(row.truckNumber) || fields.includes('truckType');
   if (!fields.length) return { id, version: recovery.version };
   if (newTruck) { await this.checkTicks(em, dto, row, recovery, same(dto.truckNumber) !== same(stopped.truckNumber)); await em.query(`UPDATE load_recovery_drivers SET "safetyUserId" = $2, "safetyAskedBy" = $3 WHERE id = $1`, [driverId, dto.safetyUserId, user.id]); }
   await em.query(`UPDATE load_recovery_drivers SET ${fields.map((field, index) => `"${field}" = $${index + 2}`).join(', ')} WHERE id = $1`, [driverId, ...fields.map(field => next[field])]);
   await addEvent(em, user, id, 'DRIVER_CHANGED', null, { driverId, fields, ...(fields.includes('agreedCents') ? { agreedCents: dto.pay } : {}), ...(newTruck ? this.ticksKept(dto, dto.truckNumber) : {}) });
   return { id, version: await movedVersion(em, id) };
  });
 }

 /** The last driver drove all the miles that were left, for the whole pay agreed. */
 async delivered(user: User, id: string, dto: DeliveredDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (recovery.status !== 'ON_THE_WAY') throw new ConflictException('Only a load on the way can be marked as delivered.');
   // The receiver's own time, in the US: never later than the same clock time in UTC.
   if (dto.deliveredAt > new Date().toISOString().slice(0, 16)) throw new BadRequestException('That time hasn’t come yet. Type when it was delivered.');
   const miles = await this.savedMiles(em, recovery);
   await em.query(`UPDATE load_recovery_drivers SET miles = $2, "payCents" = "agreedCents" WHERE "recoveryId" = $1 AND kind = 'RECOVERY' AND "freeAt" IS NULL`, [id, miles && offerOf(miles).milesLeft]);
   return this.ended(em, user, recovery, 'DELIVERED', null, dto.deliveredAt);
  });
 }
 /** The load is lost, or nobody can take it. While a driver has it, their miles with the load and their pay for them are asked. */
 async notDelivered(user: User, id: string, dto: NotDeliveredDto): Promise<Saved> {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await lockRecovery(em, id, dto.version);
   if (!['FINDING', 'ON_THE_WAY'].includes(recovery.status)) throw new ConflictException('Only a load that isn’t delivered yet can be marked as not delivered.');
   if (recovery.status === 'ON_THE_WAY') {
    const miles = await this.savedMiles(em, recovery), left = miles ? offerOf(miles).milesLeft : 0;
    if (dto.miles == null || dto.miles > left) throw new BadRequestException(`Type the miles the driver drove with the load, up to ${left.toLocaleString('en-US')}.`);
    if (dto.pay == null) throw new BadRequestException('Type the driver’s pay for those miles.');
    await em.query(`UPDATE load_recovery_drivers SET miles = $2, "payCents" = $3 WHERE "recoveryId" = $1 AND kind = 'RECOVERY' AND "freeAt" IS NULL`, [id, dto.miles, dto.pay]);
   } else if (dto.miles != null || dto.pay != null) throw new BadRequestException('Miles and pay are asked only when a driver has the load.');
   return this.ended(em, user, recovery, 'NOT_DELIVERED', dto.reason, null);
  });
 }
 private async ended(em: Q, user: User, recovery: LoadRecoveryRow, kind: 'DELIVERED' | 'NOT_DELIVERED', reason: string | null, at: string | null): Promise<Saved> {
  await em.query(`UPDATE load_recoveries SET status = 'AMOUNTS', "deliveredAt" = $2 WHERE id = $1`, [recovery.id, at]);
  await freeDrivers(em, recovery.id);
  // From where it ended, so a mistake can be put back there (slice 2b).
  await addEvent(em, user, recovery.id, kind, reason, { from: recovery.status });
  return { id: recovery.id, version: await movedVersion(em, recovery.id) };
 }

 private async finding(em: Q, id: string, version: number, words = FINDING_ONLY) {
  const recovery = await lockRecovery(em, id, version);
  if (recovery.status !== 'FINDING') throw new ConflictException(words);
  return recovery;
 }
 private async driver(em: Q, id: string, driverId: string, kind: 'ASKED' | 'RECOVERY'): Promise<DriverRow> {
  const [row]: DriverRow[] = await em.query(`SELECT d.*, to_char(d."expectedAt", 'YYYY-MM-DD"T"HH24:MI') AS "expectedAt" FROM load_recovery_drivers d WHERE d.id = $1 AND d."recoveryId" = $2 AND d.kind = $3 AND d."removedAt" IS NULL FOR UPDATE`, [driverId, id, kind]);
  if (!row) throw new NotFoundException();
  return row;
 }
 private async stoppedTruck(em: Q, id: string): Promise<{ truckNumber: string | null; truckType: string | null }> {
  return (await em.query(`SELECT "truckNumber", "truckType" FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id]))[0];
 }
 private async savedMiles(em: Q, recovery: LoadRecoveryRow): Promise<PriceMiles | null> {
  const [{ miles }]: { miles: number | null }[] = await em.query(`SELECT miles FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [recovery.id]);
  return priceMilesOf({ priceCents: recovery.priceCents, wholeMiles: recovery.wholeMiles, milesDriven: miles });
 }
 private async checkMc(em: Q, mcId: string) {
  if (!(await em.query(`SELECT 1 FROM mcs WHERE id = $1 AND "archivedAt" IS NULL AND NOT "accountsOnly"`, [mcId])).length) throw new BadRequestException('Choose an MC from the list.');
 }
 /** Nobody gets the load, or another truck, without someone in Safety and every tick that applies. */
 private async checkTicks(em: Q, dto: SafetyCheckDto, driver: DriverRow, recovery: LoadRecoveryRow, anotherTruck: boolean) {
  const who = first(driver.name), missing: string[] = [];
  // Only Safety's own people: the GM can't answer instead (decision 13).
  if (!dto.safetyUserId || !(await em.query(`SELECT 1 FROM users WHERE id = $1 AND ${SAFETY_PEOPLE_SQL}`, [dto.safetyUserId])).length) missing.push('Choose who in Safety you asked.');
  if (!dto.safetyOk) missing.push(`Ask Safety if ${who} can drive this truck, then tick this.`);
  if (!dto.hoursOk) missing.push(`Ask ${who} about driving hours, then tick this.`);
  if ((anotherTruck || driver.mcId !== recovery.mcId) && !dto.brokerOk) missing.push('Ask the broker, then tick this.');
  if (dto.ownersTruck && !dto.ownerOk) missing.push('Ask the owner, then tick this.');
  if (missing.length) throw new BadRequestException(missing);
 }
 private ticksKept(dto: SafetyCheckDto, truckNumber: string | null) {
  return { truckNumber, safetyUserId: dto.safetyUserId, safetyOk: true, hoursOk: true, ...(dto.brokerOk ? { brokerOk: true } : {}), ...(dto.ownersTruck ? { ownerOk: true } : {}) };
 }
 private askedValues(dto: AskedDriverDto) { return [dto.driverName, dto.phone, dto.truckNumber, dto.truckType, dto.mcId, dto.place || null, dto.emptyMiles ?? null, dto.answer, dto.pay ?? null]; }
 /** What the history keeps of an answer: numbers and the driver's row, never a name or a place. */
 private askedFacts(driverId: string, dto: AskedDriverDto) { return { driverId, answer: dto.answer, ...(dto.pay != null ? { wantsCents: dto.pay } : {}), ...(dto.emptyMiles != null ? { emptyMiles: dto.emptyMiles } : {}) }; }
}
