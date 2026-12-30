import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SAFETY_PEOPLE_SQL } from '../safety/driver-records';
import { type PriceMiles, priceMilesOf } from './amounts';
import type { SafetyCheckDto } from './load-recovery.dto';
import { type LoadRecoveryRow, type Q, same } from './store';

// Who has the load, who had it, and what everyone who takes it is asked (section 98, slices 2a and 2b).

export interface DriverRow { id: string; kind: string; name: string | null; phone: string | null; truckNumber: string | null; truckType: string | null; mcId: string | null; place: string | null; emptyMiles: number | null; emptyRateCents: number | null;
 answer: string | null; wantsCents: number | null; agreedCents: number | null; expectedAt: string | null; miles: number | null; payCents: number | null; keepsPercent: number | null; outcome: string | null; stoppedAt: string | null;
 /** Where their miles come from (slice 5a, estimates.ts), and where their last stretch began, after how many miles of their own. */ milesFrom: 'MAP' | 'HAND' | 'TYPED' | null; milesEstimateId: string | null; emptyEstimateId: string | null; fromPlace: string | null; fromMiles: number | null }
/** A recovery driver or a carrier who still has the load, or had it when it ended. */
export const HAS_LOAD = `kind IN ('RECOVERY','CARRIER') AND outcome IS NULL`;
/** One who had it at all: someone who didn't go never did. */
export const HAD_LOAD = `kind IN ('RECOVERY','CARRIER') AND outcome IS DISTINCT FROM 'DID_NOT_GO'`;
export const first = (name: string | null) => name?.split(' ')[0] ?? 'the driver';
const ROW = `SELECT d.*, to_char(d."expectedAt", 'YYYY-MM-DD"T"HH24:MI') AS "expectedAt" FROM load_recovery_drivers d WHERE d."recoveryId" = $1`;

export async function driverRow(em: Q, id: string, driverId: string, kind: 'ASKED' | 'RECOVERY' | 'CARRIER'): Promise<DriverRow> {
 const [row]: DriverRow[] = await em.query(`${ROW} AND d.id = $2 AND d.kind = $3 AND d."removedAt" IS NULL AND d.outcome IS NULL FOR UPDATE`, [id, driverId, kind]);
 if (!row) throw new NotFoundException();
 return row;
}
/** Every recovery driver and carrier who had the load, in order; whoever has it now, or had it at the end, comes last. */
export async function hadLoad(em: Q, id: string): Promise<DriverRow[]> { return em.query(`${ROW} AND ${HAD_LOAD} ORDER BY d.outcome NULLS LAST, d."freeAt"`, [id]); }
export async function firstDriver(em: Q, id: string): Promise<DriverRow> { return (await em.query(`${ROW} AND d.kind = 'FIRST'`, [id]))[0]; }
/** The recovery driver or carrier with the load; null when the first driver drives on, or nobody has it. */
export async function holder(em: Q, id: string): Promise<DriverRow | null> { return (await em.query(`${ROW} AND ${HAS_LOAD}`, [id]))[0] ?? null; }

/** Whose truck stopped last, and the MC the broker knows the load is with. A carrier's truck and MC aren't ours to know. */
export interface Stopped { id: string; name: string | null; carrier: boolean; truckNumber: string | null; truckType: string | null; mcId: string | null }
export async function lastStopped(em: Q, recovery: Pick<LoadRecoveryRow, 'id' | 'mcId' | 'stoppedDriverId'>): Promise<Stopped> {
 const [row]: DriverRow[] = await em.query(`${ROW} AND ${recovery.stoppedDriverId ? 'd.id = $2' : `d.kind = 'FIRST'`}`, [recovery.id, ...(recovery.stoppedDriverId ? [recovery.stoppedDriverId] : [])]);
 return { id: row.id, name: row.name, carrier: row.kind === 'CARRIER', truckNumber: row.truckNumber, truckType: row.truckType, mcId: row.kind === 'FIRST' ? recovery.mcId : row.mcId };
}

/** The price and miles as saved: the first driver's miles, and those of everyone who stopped after them. */
export async function savedMiles(em: Q, recovery: Pick<LoadRecoveryRow, 'id' | 'priceCents' | 'wholeMiles'>): Promise<PriceMiles | null> {
 const { milesDriven, others } = await milesBy(em, recovery.id);
 return priceMilesOf({ priceCents: recovery.priceCents, wholeMiles: recovery.wholeMiles, milesDriven, others });
}
export async function milesBy(em: Q, id: string): Promise<{ milesDriven: number | null; others: number[] }> {
 const rows: { kind: string; miles: number | null }[] = await em.query(`SELECT kind, miles FROM load_recovery_drivers WHERE "recoveryId" = $1 AND (kind = 'FIRST' OR outcome = 'STOPPED') ORDER BY "freeAt" NULLS FIRST`, [id]);
 return { milesDriven: rows.find(row => row.kind === 'FIRST')?.miles ?? null, others: rows.filter(row => row.kind !== 'FIRST').map(row => row.miles ?? 0) };
}

/** Nobody of ours gets the load, or another truck, without someone in Safety and every tick that applies. The broker is asked when the truck or the MC isn't the last one's. */
export async function checkTicks(em: Q, dto: SafetyCheckDto, driver: Pick<DriverRow, 'name' | 'mcId'>, truckNumber: string | null, stopped: Stopped) {
 const who = first(driver.name), missing: string[] = [];
 // Only Safety's own people: the GM can't answer instead (decision 13).
 if (!dto.safetyUserId || !(await em.query(`SELECT 1 FROM users WHERE id = $1 AND ${SAFETY_PEOPLE_SQL}`, [dto.safetyUserId])).length) missing.push('Choose who in Safety you asked.');
 if (!dto.safetyOk) missing.push(`Ask Safety if ${who} can drive this truck, then tick this.`);
 if (!dto.hoursOk) missing.push(`Ask ${who} about driving hours, then tick this.`);
 if ((stopped.carrier || same(truckNumber) !== same(stopped.truckNumber) || driver.mcId !== stopped.mcId) && !dto.brokerOk) missing.push('Ask the broker, then tick this.');
 if (dto.ownersTruck && !dto.ownerOk) missing.push('Ask the owner, then tick this.');
 if (missing.length) throw new BadRequestException(missing);
}
export const ticksKept = (dto: SafetyCheckDto, truckNumber: string | null) =>
 ({ truckNumber, safetyUserId: dto.safetyUserId, safetyOk: true, hoursOk: true, ...(dto.brokerOk ? { brokerOk: true } : {}), ...(dto.ownersTruck ? { ownerOk: true } : {}) });
