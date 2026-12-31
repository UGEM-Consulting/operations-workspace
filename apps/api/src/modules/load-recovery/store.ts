import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { runsLoadRecovery, type User } from '../users/user.entity';

// What every change of a load recovery shares: who may, the lock with the version the page showed, and the history.
export type Q = Pick<EntityManager, 'query'>;
export type LoadRecoveryStatus = 'NEW' | 'FINDING' | 'ON_THE_WAY' | 'AMOUNTS' | 'FINISHED' | 'NOT_NEEDED';
export interface LoadRecoveryRow { id: string; number: number; status: LoadRecoveryStatus; version: number; managerId: string | null; mcId: string; dispatcherId: string | null; dispatcherRemoved: boolean;
 problem: string; note: string | null; stoppedAt: string; loadNumber: string | null; origin: string | null; deliversTo: string | null; priceCents: number | null; wholeMiles: number | null; /** Who stopped last; empty means the first driver. */ stoppedDriverId: string | null; /** Empty on a load that wasn't delivered. */ deliveredAt: string | null;
 /** What the broker said about more money; empty means not asked. */ brokerAnswer: 'ASKED' | 'AGREED' | 'REFUSED' | null; brokerAskedCents: number | null; brokerAskedAt: Date | null; brokerAgreedCents: number | null; brokerAgreedBy: string | null; brokerAnsweredAt: Date | null }
/** Names, trucks and load numbers are compared as claims' duplicates are: trimmed, single spaces, small letters. */
export const same = (value: string | null | undefined) => value?.trim().replace(/\s+/g, ' ').toLowerCase() || null;
/** The same, in SQL. */
export const sameSql = (column: string) => `regexp_replace(lower(btrim(${column})), '\\s+', ' ', 'g')`;
/** One of two names (as sameSql writes them) is a single word, and the other has it: "sam" and "sam rivera", or "ali" and "ali". */
export const oneNameSql = (one: string, other: string) => `((position(' ' in ${one}) = 0 OR position(' ' in ${other}) = 0) AND string_to_array(${one}, ' ') && string_to_array(${other}, ' '))`;
/** A person's name in SQL, for the alias of users or dispatch_members. */
export const NAME = (alias: string) => `nullif(concat_ws(' ', ${alias}."firstName", ${alias}."lastName"), '')`;

/** Recovery managers (by role or by the tick, section 102), the GM and everyday administrators. The guard lets the emergency administrator read, so this refuses them. */
export function requireLoadRecovery(user: User) {
 if (!runsLoadRecovery(user)) throw new ForbiddenException();
}
export const CHANGED = 'This changed since you opened it. Reload the page and try again.';
/** While its costs, and so their receipts, can change. */
export const costsOpen = (status: LoadRecoveryStatus) => ['FINDING', 'ON_THE_WAY', 'AMOUNTS'].includes(status);
export function requireCostsOpen({ status }: Pick<LoadRecoveryRow, 'status'>, todo = 'To change them') {
 if (!costsOpen(status)) throw new ConflictException(status === 'NEW' ? 'Press Start to work on it first.' : status === 'FINISHED' ? `These amounts were approved. ${todo}, choose Reopen the amounts first.` : 'This load recovery was marked as not needed.');
}
export async function lockRecovery(em: Q, id: string, version?: number): Promise<LoadRecoveryRow> {
 const [row]: LoadRecoveryRow[] = await em.query(`SELECT * FROM load_recoveries WHERE id = $1 FOR UPDATE`, [id]);
 if (!row) throw new NotFoundException();
 if (version !== undefined && row.version !== version) throw new ConflictException(CHANGED);
 return row;
}
export async function movedVersion(em: Q, id: string) {
 const [row] = await updatedRows<{ version: number }>(em, `UPDATE load_recoveries SET version = version + 1, "updatedAt" = now() WHERE id = $1 RETURNING version`, [id]);
 return row.version;
}
/** One change: who may, the lock, the version the page showed, and a new version unless nothing changed. */
export async function changeRecovery(db: DataSource, user: User, id: string, version: number, work: (em: Q, recovery: LoadRecoveryRow) => Promise<false | void>): Promise<Saved> {
 requireLoadRecovery(user);
 return db.transaction(async em => {
  const recovery = await lockRecovery(em, id, version);
  return { id, version: (await work(em, recovery)) === false ? recovery.version : await movedVersion(em, id) };
 });
}
export async function addEvent(q: Q, user: User, id: string, kind: string, body: string | null = null, metadata: Record<string, unknown> = {}, shared = false) {
 await q.query(`INSERT INTO load_recovery_events ("recoveryId", kind, body, metadata, shared, "actorId") VALUES ($1, $2, $3, $4, $5, $6)`, [id, kind, body, metadata, shared, user.id]);
}
/** A driver a recovery keeps busy, for the alias of load_recovery_drivers. A carrier is no driver of ours. */
export const BUSY = (alias: string) => `${alias}.kind <> 'CARRIER' AND ${alias}."busyAt" IS NOT NULL AND ${alias}."freeAt" IS NULL`;
/** Nobody is kept busy by it any more: it was delivered, not delivered or not needed. */
export const freeDrivers = (em: Q, id: string) => em.query(`UPDATE load_recovery_drivers SET "freeAt" = now() WHERE "recoveryId" = $1 AND "busyAt" IS NOT NULL AND "freeAt" IS NULL`, [id]);
/** The version it has now, when nothing was changed. */
export interface Saved { id: string; version: number }
