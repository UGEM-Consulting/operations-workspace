import { BadRequestException } from '@nestjs/common';
import { updatedRows } from '../../common/changed-rows';
import type { User } from '../users/user.entity';
import { leftOf, share } from './amounts';
import { type DriverRow, firstDriver, holder, milesBy } from './holders';
import type { RouteLine } from './route-line';
import type { LoadRecoveryRow, Q } from './store';

// Miles from the map (section 98, slice 5a). The rate confirmation's miles stay the whole trip; the map only splits a stretch of it: from where the last driver
// began, through where they stopped, to the delivery. Earlier drivers' miles never change.

export interface EstimateRow { id: string; fromPlace: string; /** None for empty miles. */ stopPlace: string | null; toPlace: string; found: string[]; drivenMiles: number; leftMiles: number }
export const ESTIMATE = `id, "fromPlace", "stopPlace", "toPlace", found, "drivenMiles", "leftMiles"`;
/** What the pages get of one. */
export const estimateView = ({ id, fromPlace, stopPlace, toPlace, found, drivenMiles, leftMiles }: EstimateRow) => ({ id, from: fromPlace, stop: stopPlace, to: toPlace, found, drivenMiles, leftMiles });
export interface Places { from: string | null; stop: string | null; to: string | null }
export const PLACES_CHANGED = 'The places changed. Estimate again, or type the miles.';
export const matches = (row: Pick<EstimateRow, 'fromPlace' | 'stopPlace' | 'toPlace'>, places: Places) => row.fromPlace === places.from && row.stopPlace === places.stop && row.toPlace === places.to;

/** The part of the trip the last driver's miles end: `startMiles` are their own from before it, `beforeMiles` everyone's. Whoever drove on after it isn't counted.
 *  None once the first driver drove the rest themselves: their miles aren't a stretch any more. */
export interface Stretch extends Places { driverId: string; startMiles: number; beforeMiles: number }
export async function lastStretch(q: Q, recovery: Pick<LoadRecoveryRow, 'id' | 'origin' | 'status' | 'stoppedAt' | 'deliversTo' | 'stoppedDriverId'>): Promise<Stretch & { row: DriverRow } | null> {
 const first = await firstDriver(q, recovery.id);
 if (first.expectedAt && !['FINDING', 'ON_THE_WAY'].includes(recovery.status)) return null;
 const stopped: DriverRow[] = await q.query(`SELECT * FROM load_recovery_drivers WHERE "recoveryId" = $1 AND outcome = 'STOPPED'`, [recovery.id]), row = stopped.find(one => one.id === recovery.stoppedDriverId) ?? first;
 const startMiles = row.fromMiles ?? 0, all = stopped.reduce((sum, one) => sum + (one.miles ?? 0), first.miles ?? 0);
 return { row, driverId: row.id, from: row.fromPlace ?? recovery.origin, stop: recovery.stoppedAt, to: recovery.deliversTo, startMiles, beforeMiles: all - (row.miles ?? 0) + startMiles };
}

/** The same for a stop that isn't saved yet: it begins where the load is now. When nobody typed how far the first driver came before that, theirs is measured from the origin. */
export async function nextStretch(q: Q, recovery: Pick<LoadRecoveryRow, 'id' | 'origin' | 'stoppedAt' | 'deliversTo'>): Promise<Omit<Stretch, 'driverId'>> {
 const { milesDriven, others } = await milesBy(q, recovery.id), first = !(await holder(q, recovery.id)), known = !first || milesDriven !== null;
 return { from: known ? recovery.stoppedAt : recovery.origin, stop: null, to: recovery.deliversTo, startMiles: first ? milesDriven ?? 0 : 0, beforeMiles: others.reduce((sum, miles) => sum + miles, milesDriven ?? 0) };
}

/** `miles` go in the driver's field, their own from before the stretch counted. With no whole trip yet, the map's own total is offered as `whole`. */
export interface Split { miles: number; driven: number; left: number; /** The whole trip it was worked out for; null when none is typed. */ wholeMiles: number | null; /** The miles that were split; null with no whole trip. */ total: number | null; mapMiles: number; whole: number; /** The map's route and the miles typed are more than 10% apart: a place or a number is probably wrong. */ far: boolean }
export function splitOf(estimate: Pick<EstimateRow, 'drivenMiles' | 'leftMiles'>, wholeMiles: number | null, { startMiles, beforeMiles }: Pick<Stretch, 'startMiles' | 'beforeMiles'>): Split {
 const mapMiles = estimate.drivenMiles + estimate.leftMiles, total = wholeMiles === null ? null : Math.max(0, wholeMiles - beforeMiles), sum = total ?? mapMiles, driven = share(sum, estimate.drivenMiles, mapMiles);
 return { miles: startMiles + driven, driven, left: sum - driven, wholeMiles, total, mapMiles, whole: beforeMiles + mapMiles, far: total !== null && Math.abs(mapMiles - total) * 10 > total };
}

/** The route to draw (slice 5b), from Finding a driver to On the way: everyone's stretch who stopped, whoever stopped last at the end, and what is left. Miles are those saved. */
export interface Route { legs: { driverId: string; /** A carrier keeps its whole name on the map. */ kind: string; name: string | null; from: string; stop: string; miles: number | null; milesFrom: MilesFrom | null; /** The miles have some from before this stretch in them: a first driver who drove on and stopped again. */ inAll: boolean; line: RouteLine['driven'] }[]; left: { to: string; /** Null until the whole trip and everyone's miles are known. */ miles: number | null; line: RouteLine['left'] } }
/** Null without an estimate of where the load stopped last: an older line would end somewhere else. An earlier stretch nobody estimated is left out. */
export async function routeOf(q: Q, recovery: LoadRecoveryRow): Promise<Route | null> {
 const last = ['FINDING', 'ON_THE_WAY'].includes(recovery.status) ? await lastStretch(q, recovery) : null;
 if (!last) return null;
 const rows: (Pick<EstimateRow, 'fromPlace' | 'stopPlace' | 'toPlace'> & { line: RouteLine | null; driverId: string; kind: string; name: string | null; miles: number | null; milesFrom: MilesFrom | null; fromMiles: number | null; began: string | null; stoppedAt: string | null })[] = await q.query(`SELECT e."fromPlace", e."stopPlace", e."toPlace", e.line,
   d.id AS "driverId", d.kind, d.name, d.miles, d."milesFrom", d."fromMiles", d."fromPlace" AS began, d."stoppedAt" FROM load_recovery_drivers d LEFT JOIN load_recovery_estimates e ON e.id = d."milesEstimateId"
  WHERE d."recoveryId" = $1 AND (d.kind = 'FIRST' OR d.outcome = 'STOPPED') ORDER BY d.id = $2, d."freeAt" NULLS FIRST`, [recovery.id, last.driverId]);
 const drawn = rows.filter(row => row.line && matches(row, row.driverId === last.driverId ? last : { from: row.began ?? recovery.origin, stop: row.stoppedAt, to: recovery.deliversTo })), end = drawn.at(-1);
 if (end?.driverId !== last.driverId) return null;
 return { legs: drawn.map(({ driverId, kind, name, fromPlace, stopPlace, miles, milesFrom, fromMiles, line }) => ({ driverId, kind, name, from: fromPlace, stop: stopPlace!, miles, milesFrom, inAll: !!fromMiles, line: line!.driven })),
  left: { to: end.toPlace, miles: leftOf(recovery.wholeMiles, rows.map(row => row.miles)), line: end.line!.left } };
}

/** Their own from the last 12 hours, or one that is saved on this recovery already. A page only ever names it; its miles are read here. */
export async function findEstimate(q: Q, user: User, recoveryId: string, estimateId: string): Promise<EstimateRow | null> {
 return (await q.query(`SELECT ${ESTIMATE} FROM load_recovery_estimates e WHERE id = $1 AND "recoveryId" = $2 AND ("createdBy" = $3 AND "createdAt" > now() - interval '12 hours'
  OR EXISTS(SELECT 1 FROM load_recovery_drivers d WHERE d."recoveryId" = $2 AND e.id IN (d."milesEstimateId", d."emptyEstimateId")))`, [estimateId, recoveryId, user.id]))[0] ?? null;
}
export async function namedEstimate(q: Q, user: User, recoveryId: string, estimateId: string | null | undefined, places: Places): Promise<EstimateRow | null> {
 if (!estimateId) return null;
 const row = await findEstimate(q, user, recoveryId, estimateId);
 if (!row) throw new BadRequestException('This estimate is too old. Estimate again, or type the miles.');
 if (!matches(row, places)) throw new BadRequestException(PLACES_CHANGED);
 return row;
}

export type MilesFrom = 'MAP' | 'HAND' | 'TYPED';
/** Where a driver's miles come from, who says so and when. */
export const recordMiles = (em: Q, user: User, driverId: string, from: MilesFrom | null, estimateId: string | null) =>
 em.query(`UPDATE load_recovery_drivers SET "milesFrom" = $2, "milesEstimateId" = $3, "milesBy" = $4, "milesAt" = CASE WHEN $4::uuid IS NULL THEN NULL ELSE now() END WHERE id = $1`, [driverId, from, from && estimateId, from && user.id]);
/** Miles just saved: the map's split, an estimate changed by hand, or typed. */
export const fromOf = (miles: number | null, split: Split | null): MilesFrom | null => miles === null ? null : !split ? 'TYPED' : split.miles === miles ? 'MAP' : 'HAND';
/** After a change of the places, the whole trip or someone's miles, and after Put back: the last driver's stay "Estimated by map" only while they are still the map's split.
 *  An earlier driver's can't be split again here, so they stay so only while their own places and the whole trip do (`was`: the whole trip before).
 *  Once the first driver drove the rest there is no last stretch, and no place can change: only the whole trip counts then, for everyone. */
export async function settleMiles(em: Q, user: User, recoveryId: string, was: number | null) {
 const [recovery]: LoadRecoveryRow[] = await em.query(`SELECT * FROM load_recoveries WHERE id = $1`, [recoveryId]), last = await lastStretch(em, recovery);
 for (const one of await em.query(`SELECT * FROM load_recovery_drivers WHERE "recoveryId" = $1 AND id IS DISTINCT FROM $2 AND (kind = 'FIRST' OR outcome = 'STOPPED') AND "milesFrom" = 'MAP'`, [recoveryId, last?.driverId ?? null]) as DriverRow[]) {
  const [estimate]: EstimateRow[] = await em.query(`SELECT ${ESTIMATE} FROM load_recovery_estimates WHERE id = $1`, [one.milesEstimateId]);
  if (was !== recovery.wholeMiles || last && !matches(estimate, { from: one.fromPlace ?? recovery.origin, stop: one.stoppedAt, to: recovery.deliversTo })) await recordMiles(em, user, one.id, 'HAND', estimate.id);
 }
 if (!last || last.row.milesFrom !== 'MAP' || !last.row.milesEstimateId) return;
 const { row, ...stretch } = last;
 const [estimate]: EstimateRow[] = await em.query(`SELECT ${ESTIMATE} FROM load_recovery_estimates WHERE id = $1`, [row.milesEstimateId]);
 if (!matches(estimate, stretch) || splitOf(estimate, recovery.wholeMiles, stretch).miles !== row.miles) await recordMiles(em, user, row.id, 'HAND', estimate.id);
}

/** Run each hour with Keeping records: an estimate nobody saved, or that another replaced, goes after a day. */
export async function removeUnsavedEstimates(q: Q): Promise<number> {
 return (await updatedRows(q, `DELETE FROM load_recovery_estimates e WHERE e."createdAt" < now() - interval '1 day'
  AND NOT EXISTS(SELECT 1 FROM load_recovery_drivers d WHERE d."recoveryId" = e."recoveryId" AND e.id IN (d."milesEstimateId", d."emptyEstimateId")) RETURNING id`, [])).length;
}
