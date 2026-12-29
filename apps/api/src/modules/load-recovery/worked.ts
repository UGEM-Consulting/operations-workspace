import type { DataSource } from 'typeorm';
import type { User } from '../users/user.entity';
import { emptyPayOf } from './amounts';
import { type Amounts, amountsOf, type AmountsInput, type ChoiceAbout, type Who } from './calculation';
import { type DriverRow, firstDriver, hadLoad } from './holders';
import { changeRecovery, type LoadRecoveryRow, type Q, type Saved } from './store';

// What is saved about a load's amounts, and what comes out of it (section 98, slice 3a).

/** A cost and a choice as they are saved and answered: `who` is FIRST, COMPANY, OWNER or a recovery driver's id. */
export interface SavedCost { id: string; kind: string; name: string | null; amountCents: number; who: Who; reason: string | null }
export interface SavedChoice { about: ChoiceAbout; driverId: string | null; who: Who; reason: string | null }
export interface Broker { answer: 'NOT_ASKED' | 'ASKED' | 'AGREED' | 'REFUSED'; askedCents: number | null; askedAt: Date | null; agreedCents: number | null; agreedBy: string | null; answeredAt: Date | null }
/** `milesOff`: how many miles are missing from the whole trip once the load was delivered; less than zero is too many. Before that, no miles are left (zero or less). */
export interface Worked { amounts: Amounts | null; milesOff: number | null }
export interface State { priceCents: number | null; wholeMiles: number | null; firstMiles: number | null; drivers: DriverRow[]; costs: Omit<SavedCost, 'id'>[]; choices: SavedChoice[]; broker: Broker }

const WHO = `coalesce("whoDriverId"::text, who) AS who`;
export const COSTS = `SELECT id, kind, name, "amountCents", ${WHO}, reason FROM load_recovery_costs WHERE "recoveryId" = $1 AND "removedAt" IS NULL ORDER BY seq`;
export const CHOSEN = `SELECT about, "driverId", ${WHO}, reason FROM load_recovery_choices WHERE "recoveryId" = $1 ORDER BY about, "driverId"`;
export const brokerOf = (row: LoadRecoveryRow): Broker => ({ answer: row.brokerAnswer ?? 'NOT_ASKED', askedCents: row.brokerAskedCents, askedAt: row.brokerAskedAt, agreedCents: row.brokerAgreedCents, agreedBy: row.brokerAgreedBy, answeredAt: row.brokerAnsweredAt });

/** What is saved, where every cost has its row. */
export type SavedState = Omit<State, 'costs'> & { costs: SavedCost[] };
export async function savedState(q: Q, id: string): Promise<SavedState & { recovery: LoadRecoveryRow }> {
 const [recovery]: LoadRecoveryRow[] = await q.query(`SELECT * FROM load_recoveries WHERE id = $1`, [id]), sam = await firstDriver(q, id), drivers = await hadLoad(q, id);
 const costs: SavedCost[] = await q.query(COSTS, [id]), choices: SavedChoice[] = await q.query(CHOSEN, [id]);
 return { recovery, priceCents: recovery.priceCents, wholeMiles: recovery.wholeMiles, firstMiles: sam.miles, drivers, costs, choices, broker: brokerOf(recovery) };
}
/** What comes out of it, for what is saved and what someone is typing alike. */
export function workOut(recovery: Pick<LoadRecoveryRow, 'status' | 'deliveredAt'>, { priceCents, wholeMiles, firstMiles, drivers, costs, choices, broker }: State): Worked {
 const way = recovery.status === 'ON_THE_WAY', finding = recovery.status === 'FINDING', driving = way && drivers.every(driver => driver.outcome);
 if (!priceCents || !wholeMiles || !driving && firstMiles === null || recovery.status === 'NEW' || recovery.status === 'NOT_NEEDED') return { amounts: null, milesOff: null };
 const input: AmountsInput = { priceCents, wholeMiles, firstMiles: driving ? null : firstMiles, costs: costs.map((cost, index) => ({ ...cost, id: ('id' in cost && typeof cost.id === 'string' && cost.id) || String(index) })), choices, brokerCents: broker.answer === 'AGREED' ? broker.agreedCents ?? 0 : 0,
  rest: finding ? 'NOT_YET' : way || recovery.deliveredAt ? 'DRIVEN' : 'NOBODY',
  drivers: drivers.map(row => ({ id: row.id, carrier: row.kind === 'CARRIER', stopped: !!row.outcome, miles: way && !row.outcome ? null : row.miles ?? 0, payCents: row.payCents ?? row.agreedCents ?? 0,
   emptyCents: row.emptyMiles && row.emptyRateCents ? emptyPayOf(row.emptyMiles, row.emptyRateCents) : 0, keepsPercent: row.keepsPercent })) };
 const off = wholeMiles - drivers.reduce((sum, row) => sum + (row.miles ?? 0), firstMiles ?? 0);
 // Until the load has ended, some miles are left for whoever drives them.
 const milesOff = (finding || way ? off <= 0 : recovery.deliveredAt ? off !== 0 : off < 0) ? off : null;
 return { amounts: milesOff === null ? amountsOf(input) : null, milesOff };
}
/** How much a choice is about now. */
export function centsOf(choice: Pick<SavedChoice, 'about' | 'driverId'>, amounts: Amounts): number {
 const one = amounts.people.find(person => person.id === choice.driverId) ?? amounts.carriers.find(carrier => carrier.id === choice.driverId), extra = one?.extraCents ?? 0;
 return { EXTRA: extra, SAVED: -extra, EMPTY: one && 'emptyCents' in one ? one.emptyCents : 0, BROKER: amounts.broker.addedCents, BROKER_LEFT: amounts.broker.leftCents, NOBODY_DROVE: amounts.nobodyDrove?.leftCents ?? 0 }[choice.about];
}
/** After anything that changes the price, the miles or a pay: a choice about nothing goes, so its payer and reason can't come back with another amount. Kept while nothing can be worked out. */
export async function dropIdleChoices(em: Q, id: string) {
 const state = await savedState(em, id), { amounts } = workOut(state.recovery, state);
 if (amounts) for (const { about, driverId } of state.choices.filter(choice => centsOf(choice, amounts) <= 0)) await em.query(`DELETE FROM load_recovery_choices WHERE "recoveryId" = $1 AND about = $2 AND "driverId" IS NOT DISTINCT FROM $3::uuid`, [id, about, driverId]);
}
/** changeRecovery, for a change that can move the amounts. */
export const changeLoad = (db: DataSource, user: User, id: string, version: number, work: (em: Q, recovery: LoadRecoveryRow) => Promise<false | void>): Promise<Saved> =>
 changeRecovery(db, user, id, version, async (em, recovery) => { if ((await work(em, recovery)) === false) return false; await dropIdleChoices(em, id); });
