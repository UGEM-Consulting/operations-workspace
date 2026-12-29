import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { User } from '../users/user.entity';
import { type Amounts, type ChoiceAbout, COMPANY, FIRST, OWNER, type Who } from './calculation';
import { type DriverRow, first, firstDriver, hadLoad } from './holders';
import { findEstimate, fromOf, lastStretch, namedEstimate, recordMiles, settleMiles, type Split, splitOf } from './estimates';
import type { AmountsDto, BrokerDto } from './load-recovery.dto';
import { addEvent, changeRecovery, type LoadRecoveryRow, type Q, requireLoadRecovery, type Saved } from './store';
import { type Broker, brokerOf, centsOf, changeLoad, CHOSEN, COSTS, type SavedChoice, type SavedCost, savedState, type State, type Worked, workOut } from './worked';

const stored = (who: Who) => [FIRST, COMPANY, OWNER].includes(who) ? [who, null] : ['DRIVER', who];
const NOTHING_ASKED: Broker = { answer: 'NOT_ASKED', askedCents: null, askedAt: null, agreedCents: null, agreedBy: null, answeredAt: null };
/** The usual one for each choice, which isn't kept. What is left of the broker's money and of miles nobody drove has none: it must be answered. */
const USUAL: Partial<Record<ChoiceAbout, Who>> = { EXTRA: FIRST, SAVED: FIRST, EMPTY: FIRST, BROKER: FIRST };
const PAYS: ChoiceAbout[] = ['EXTRA', 'EMPTY'], EACH: ChoiceAbout[] = ['EXTRA', 'SAVED', 'EMPTY'];
const same = (one: Date | null, other: Date | null) => (one?.getTime() ?? null) === (other?.getTime() ?? null);

/**
 * The amounts of a load recovery (section 98, slice 3a): the estimate and the draft, its costs and who pays each, the percent the company
 * keeps, and the broker's added money. Only what was typed is saved; everything worked out comes from calculation.ts, for what is saved
 * and for what someone is typing alike.
 */
@Injectable()
export class LoadRecoveryAmountsService {
 constructor(private readonly db: DataSource) {}

 /** For the page: what was typed, and what comes out of it. */
 async read(id: string) {
  const { recovery, ...state } = await savedState(this.db, id), worked = workOut(recovery, state);
  return { state, worked, money: { costs: state.costs, choices: state.choices, broker: state.broker, ...worked } };
 }

 /** Reads only: Edit amounts as it is typed. */
 async calculate(user: User, id: string, dto: AmountsDto): Promise<Worked & { split: Split | null }> {
  requireLoadRecovery(user);
  const [recovery]: LoadRecoveryRow[] = await this.db.query(`SELECT * FROM load_recoveries WHERE id = $1`, [id]);
  if (!recovery) throw new NotFoundException();
  const { next } = this.typed(recovery, dto, await hadLoad(this.db, id));
  return { ...workOut(recovery, next), split: dto.estimateId && await findEstimate(this.db, user, id, dto.estimateId) ? (await this.estimated(this.db, user, recovery, next, dto.estimateId))?.split ?? null : null };
 }

 async save(user: User, id: string, dto: AmountsDto): Promise<Saved> {
  return changeRecovery(this.db, user, id, dto.version, async (em, recovery) => {
   this.open(recovery);
   const sam = await firstDriver(em, id), rows = await hadLoad(em, id), { next, missing } = this.typed(recovery, dto, rows), miles = next.drivers.reduce((sum, driver) => sum + (driver.miles ?? 0), next.firstMiles ?? 0);
   if (rows.length && (next.priceCents === null || next.wholeMiles === null || next.firstMiles === null)) missing.unshift('Another driver or a carrier has had the load, so the price and miles can’t be empty.');
   if (recovery.status !== 'AMOUNTS' && next.wholeMiles !== null && next.firstMiles !== null && miles >= next.wholeMiles) missing.push('The miles driven must be fewer than the whole trip.');
   const cut = next.costs.filter(cost => cost.kind === 'RATE_CUT').reduce((sum, cost) => sum + cost.amountCents, 0);
   if (next.priceCents !== null && cut > next.priceCents) missing.push('The broker’s rate cut can’t be more than the load’s price.');
   const { amounts } = workOut(recovery, next), choices = this.relevant(next.choices, amounts), names = new Map(rows.map(row => [row.id, first(row.name)]));
   for (const choice of choices) if (choice.who !== FIRST && !choice.reason) missing.push(`Say why ${choice.who === COMPANY ? 'the company' : choice.who === OWNER ? 'the truck owner' : names.get(choice.who)} ${PAYS.includes(choice.about) ? 'pays' : 'gets'} it.`);
   if (missing.length) throw new BadRequestException([...new Set(missing)]);
   const saved: Record<'costs' | 'choices', unknown[]> = { costs: await em.query(COSTS, [id]), choices: await em.query(CHOSEN, [id]) };
   const changes = [await this.savePrice(em, user, recovery, sam, next), await this.saveDrivers(em, user, recovery, rows, next.drivers), await this.saveCosts(em, user, id, saved.costs as SavedCost[], dto, next.costs),
    await this.saveBroker(em, user, recovery, next.broker), await this.saveChoices(em, user, id, saved.choices as SavedChoice[], choices, amounts), await this.saveSources(em, user, recovery, sam, rows, next, dto.estimateId)];
   if (!changes.includes(true)) return false;
  });
 }

 /** What the broker was asked, or answered, from its own dialogs. */
 async broker(user: User, id: string, dto: BrokerDto): Promise<Saved> {
  return changeLoad(this.db, user, id, dto.version, async (em, recovery) => {
   this.open(recovery);
   const missing: string[] = [], next = this.brokerTyped(recovery, dto, missing);
   if (missing.length) throw new BadRequestException(missing);
   if (!(await this.saveBroker(em, user, recovery, next))) return false;
  });
 }

 private open(recovery: LoadRecoveryRow) {
  if (!['FINDING', 'ON_THE_WAY', 'AMOUNTS'].includes(recovery.status)) throw new ConflictException(recovery.status === 'NEW' ? 'Press Start to work on it first.' : recovery.status === 'FINISHED' ? 'These amounts were approved. To change them, choose Reopen the amounts first.' : 'This load recovery was marked as not needed.');
 }

 /** The form over what is saved: what it would be, and what is missing before it can be saved. */
 private typed(recovery: LoadRecoveryRow, dto: AmountsDto, rows: DriverRow[]): { next: State; missing: string[] } {
  const missing: string[] = [], reload = () => new ConflictException('The drivers of this load changed. Reload the page and try again.');
  if (dto.drivers.length !== rows.length || new Set(dto.drivers.map(driver => driver.id)).size !== rows.length) throw reload();
  const drivers = rows.map((row): DriverRow => {
   const typed = dto.drivers.find(driver => driver.id === row.id), carrier = row.kind === 'CARRIER', driving = recovery.status === 'ON_THE_WAY' && !row.outcome, who = carrier ? row.name ?? 'the carrier' : first(row.name);
   if (!typed) throw reload();
   if (carrier && (typed.emptyMiles || typed.keeps)) throw new BadRequestException('The broker pays the carrier, so it has no empty miles and no percent.');
   if (typed.pay == null || typed.pay === 0 && !row.outcome && row.payCents === null) missing.push(`Type ${who}’s ${carrier ? 'price' : 'pay'}.`);
   if (!driving && typed.miles == null) missing.push(`Type the miles ${who} drove.`);
   if (typed.emptyMiles && typed.emptyRate == null) missing.push(`Type what an empty mile pays ${who}.`);
   // A part of the way is paid on its own; until then, and once the load is delivered, the pay is what was agreed.
   const part = !!row.outcome || recovery.status === 'AMOUNTS' && !recovery.deliveredAt, pay = typed.pay ?? null;
   return { ...row, miles: driving ? null : typed.miles ?? null, ...(part ? { payCents: pay } : { agreedCents: pay, payCents: row.payCents === null ? null : pay }), emptyMiles: typed.emptyMiles || null, emptyRateCents: typed.emptyMiles ? typed.emptyRate ?? null : null, keepsPercent: typed.keeps ?? null };
  });
  const ours = rows.filter(row => row.kind === 'RECOVERY'), pays = (who: Who) => [FIRST, COMPANY, OWNER].includes(who) || ours.some(row => row.id === who && row.outcome === 'STOPPED'), gets = (who: Who) => [FIRST, COMPANY].includes(who) || ours.some(row => row.id === who);
  const costs = dto.costs.map(cost => {
   if (!pays(cost.who)) throw new BadRequestException('Only the first driver, the company, the truck owner or a recovery driver who stopped can pay a cost.');
   if (cost.amount == null) missing.push('Type the amount of every cost.');
   if (cost.kind === 'OTHER' && !cost.name) missing.push('Name the other cost.');
   if (cost.who !== FIRST && !cost.reason) missing.push('Say why the first driver doesn’t pay every cost moved to someone else.');
   return { kind: cost.kind, name: cost.kind === 'OTHER' ? cost.name || null : null, amountCents: cost.amount ?? 0, who: cost.who, reason: cost.who === FIRST ? null : cost.reason || null };
  });
  const choices = dto.choices.map((choice): SavedChoice => {
   const each = EACH.includes(choice.about), driverId = choice.driverId ?? null;
   if (each !== !!driverId || driverId && !rows.some(row => row.id === driverId)) throw reload();
   if (choice.who === driverId || !(PAYS.includes(choice.about) ? pays : gets)(choice.who)) throw new BadRequestException(PAYS.includes(choice.about) ? 'Only the first driver, the company, the truck owner or another recovery driver who stopped can pay it.' : 'Only the first driver, the company or another recovery driver can get it.');
   return { about: choice.about, driverId, who: choice.who, reason: choice.who === FIRST ? null : choice.reason || null };
  });
  if (new Set(choices.map(choice => `${choice.about} ${choice.driverId}`)).size !== choices.length) throw reload();
  return { next: { priceCents: dto.price ?? null, wholeMiles: dto.wholeMiles ?? null, firstMiles: dto.milesDriven ?? null, drivers, costs, choices, broker: this.brokerTyped(recovery, dto.broker, missing) }, missing };
 }

 /** Only what the answer has; when they were asked stays known once they answer. */
 private brokerTyped(recovery: LoadRecoveryRow, dto: Omit<BrokerDto, 'version'>, missing: string[]): Broker {
  if (dto.answer === 'NOT_ASKED') return NOTHING_ASKED;
  const at = (typed: string | null | undefined) => typed ? new Date(typed) : null, askedAt = at(dto.askedAt) ?? (dto.answer === 'ASKED' ? null : recovery.brokerAskedAt), answered = dto.answer !== 'ASKED', answeredAt = answered ? at(dto.answeredAt) : null;
  if (!answered && dto.asked == null) missing.push('Type what you asked the broker for.');
  if (!answered && !askedAt) missing.push('Type when you asked the broker.');
  if (dto.answer === 'AGREED' && dto.agreed == null) missing.push('Type what the broker agreed to.');
  if (dto.answer === 'AGREED' && !dto.agreedBy) missing.push('Type who agreed.');
  if (answered && !answeredAt) missing.push('Type when the broker answered.');
  // A minute's grace: the person's clock isn't the server's.
  if ([askedAt, answeredAt].some(time => time && time.getTime() > Date.now() + 60_000)) missing.push('That time hasn’t come yet. Type when it happened.');
  return { answer: dto.answer, askedCents: dto.asked ?? null, askedAt, agreedCents: dto.answer === 'AGREED' ? dto.agreed ?? null : null, agreedBy: dto.answer === 'AGREED' ? dto.agreedBy || null : null, answeredAt };
 }

 /** A choice about nothing isn't kept, nor is the usual one, so an old reason can't come back with another amount. */
 private relevant(choices: SavedChoice[], amounts: Amounts | null) { return choices.filter(choice => choice.who !== USUAL[choice.about] && (!amounts || centsOf(choice, amounts) > 0)); }
 private async savePrice(em: Q, user: User, recovery: LoadRecoveryRow, sam: DriverRow, next: State) {
  const fields = [...(next.priceCents !== recovery.priceCents ? ['priceCents'] : []), ...(next.wholeMiles !== recovery.wholeMiles ? ['wholeMiles'] : []), ...(next.firstMiles !== sam.miles ? ['milesDriven'] : [])];
  if (!fields.length) return false;
  await em.query(`UPDATE load_recoveries SET "priceCents" = $2, "wholeMiles" = $3 WHERE id = $1`, [recovery.id, next.priceCents, next.wholeMiles]);
  await em.query(`UPDATE load_recovery_drivers SET miles = $2 WHERE id = $1`, [sam.id, next.firstMiles]);
  await addEvent(em, user, recovery.id, 'PRICE_MILES_CHANGED', null, { fields });
  return true;
 }
 /** The estimate this form names, and its split of the last stretch as it is typed. */
 private async estimated(q: Q, user: User, recovery: LoadRecoveryRow, next: State, estimateId?: string | null) {
  if (!estimateId) return null;
  const last = await lastStretch(q, recovery);
  if (!last) return null;
  const { row, ...stretch } = last, estimate = await namedEstimate(q, user, recovery.id, estimateId, stretch);
  if (!estimate) return null;
  // Everyone's miles before the stretch, as typed: whoever drives on after it isn't counted.
  const others = next.drivers.filter(driver => driver.outcome === 'STOPPED' && driver.id !== row.id).reduce((sum, driver) => sum + (driver.miles ?? 0), row.kind === 'FIRST' ? 0 : next.firstMiles ?? 0);
  return { row, estimate, split: splitOf(estimate, next.wholeMiles, { startMiles: stretch.startMiles, beforeMiles: others + stretch.startMiles }) };
 }
 /** Where each driver's miles come from now (slice 5a): the estimate on the last driver's, an estimate changed by hand, or typed. */
 private async saveSources(em: Q, user: User, recovery: LoadRecoveryRow, sam: DriverRow, rows: DriverRow[], next: State, estimateId?: string | null) {
  const made = await this.estimated(em, user, recovery, next, estimateId);
  let changed = false;
  for (const [row, miles] of [[sam, next.firstMiles], ...rows.map((row, index) => [row, next.drivers[index].miles])] as [DriverRow, number | null][]) {
   const own = made?.row.id === row.id ? made : null, from = own ? fromOf(miles, own.split) : fromOf(miles, null) && row.milesEstimateId ? 'HAND' : fromOf(miles, null), estimate = own?.estimate.id ?? row.milesEstimateId;
   if (own ? from === row.milesFrom && estimate === row.milesEstimateId && miles === row.miles : miles === row.miles) continue;
   await recordMiles(em, user, row.id, from, estimate); changed = true;
  }
  await settleMiles(em, user, recovery.id, recovery.wholeMiles);
  return changed;
 }
 private async saveDrivers(em: Q, user: User, recovery: LoadRecoveryRow, rows: DriverRow[], next: DriverRow[]) {
  let changed = false;
  for (const [index, row] of rows.entries()) {
   const now = next[index], fields = (['miles', 'agreedCents', 'payCents', 'emptyMiles', 'emptyRateCents', 'keepsPercent'] as const).filter(field => now[field] !== row[field]);
   if (!fields.length) continue;
   await em.query(`UPDATE load_recovery_drivers SET miles = $2, "agreedCents" = $3, "payCents" = $4, "emptyMiles" = $5, "emptyRateCents" = $6, "keepsPercent" = $7 WHERE id = $1`, [row.id, now.miles, now.agreedCents, now.payCents, now.emptyMiles, now.emptyRateCents, now.keepsPercent]);
   const paid = fields.includes('agreedCents') || fields.includes('payCents');
   await addEvent(em, user, recovery.id, 'AMOUNTS_CHANGED', null, { what: 'DRIVER', driverId: row.id, ...(row.kind === 'CARRIER' ? { carrier: true } : {}), fields: [...new Set(fields.map(field => field === 'payCents' ? 'agreedCents' : field))], ...(paid ? { payCents: now.payCents ?? now.agreedCents } : {}) });
   changed = true;
  }
  return changed;
 }
 /** Each cost added, changed, moved or removed is its own line in the history, with why it was moved; an Other cost's name is never in it. */
 private async saveCosts(em: Q, user: User, id: string, saved: SavedCost[], dto: AmountsDto, next: Omit<SavedCost, 'id'>[]) {
  const say = (change: string, cost: Omit<SavedCost, 'id'>, costId: string, reason: string | null, wasCents?: number) => addEvent(em, user, id, 'AMOUNTS_CHANGED', reason, { what: 'COST', change, costId, cost: cost.kind, amountCents: cost.amountCents, ...(wasCents === undefined ? {} : { wasCents }), ...this.payer(cost.who) });
  const kept = new Set<string>();
  let changed = false;
  for (const [index, cost] of next.entries()) {
   const costId = dto.costs[index].id, was = costId ? saved.find(one => one.id === costId) : undefined;
   if (costId && (!was || kept.has(costId))) throw new BadRequestException('This cost was already removed. Reload the page and try again.');
   if (!was) {
    const [{ id: added }]: { id: string }[] = await em.query(`INSERT INTO load_recovery_costs ("recoveryId", kind, name, "amountCents", who, "whoDriverId", reason, "createdBy") VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [id, cost.kind, cost.name, cost.amountCents, ...stored(cost.who), cost.reason, user.id]);
    await say('ADDED', cost, added, cost.reason); changed = true; continue;
   }
   kept.add(was.id);
   if ((['kind', 'name', 'amountCents', 'who', 'reason'] as const).every(field => cost[field] === was[field])) continue;
   await em.query(`UPDATE load_recovery_costs SET kind = $2, name = $3, "amountCents" = $4, who = $5, "whoDriverId" = $6, reason = $7 WHERE id = $1`, [was.id, cost.kind, cost.name, cost.amountCents, ...stored(cost.who), cost.reason]);
   await say(cost.who === was.who ? 'CHANGED' : 'MOVED', cost, was.id, cost.reason === was.reason ? null : cost.reason, cost.amountCents === was.amountCents ? undefined : was.amountCents); changed = true;
  }
  for (const gone of saved.filter(cost => !kept.has(cost.id))) {
   await em.query(`UPDATE load_recovery_costs SET "removedAt" = now(), "removedBy" = $2, name = NULL, reason = NULL WHERE id = $1`, [gone.id, user.id]);
   await say('REMOVED', gone, gone.id, null); changed = true;
  }
  return changed;
 }
 private async saveBroker(em: Q, user: User, recovery: LoadRecoveryRow, next: Broker) {
  const was = brokerOf(recovery);
  if (next.answer === was.answer && next.askedCents === was.askedCents && next.agreedCents === was.agreedCents && next.agreedBy === was.agreedBy && same(next.askedAt, was.askedAt) && same(next.answeredAt, was.answeredAt)) return false;
  await em.query(`UPDATE load_recoveries SET "brokerAnswer" = $2, "brokerAskedCents" = $3, "brokerAskedAt" = $4, "brokerAgreedCents" = $5, "brokerAgreedBy" = $6, "brokerAnsweredAt" = $7 WHERE id = $1`,
   [recovery.id, next.answer === 'NOT_ASKED' ? null : next.answer, next.askedCents, next.askedAt, next.agreedCents, next.agreedBy, next.answeredAt]);
  if (next.answer !== 'AGREED') await em.query(`DELETE FROM load_recovery_choices WHERE "recoveryId" = $1 AND about IN ('BROKER','BROKER_LEFT')`, [recovery.id]);
  const corrected = next.answer === was.answer ? { corrected: true } : {};
  if (next.answer === 'NOT_ASKED') await addEvent(em, user, recovery.id, 'AMOUNTS_CHANGED', null, { what: 'BROKER_NOT_ASKED' });
  else if (next.answer === 'ASKED') await addEvent(em, user, recovery.id, 'BROKER_ASKED', null, { askedCents: next.askedCents, ...corrected });
  else await addEvent(em, user, recovery.id, 'BROKER_ANSWERED', null, { answer: next.answer, ...(next.agreedCents === null ? {} : { agreedCents: next.agreedCents }), ...corrected });
  return true;
 }
 private async saveChoices(em: Q, user: User, id: string, saved: SavedChoice[], next: SavedChoice[], amounts: Amounts | null) {
  const like = (one: SavedChoice) => (other: SavedChoice) => one.about === other.about && one.driverId === other.driverId;
  let changed = false;
  for (const choice of next) {
   const was = saved.find(like(choice));
   if (was && was.who === choice.who && was.reason === choice.reason) continue;
   await em.query(`DELETE FROM load_recovery_choices WHERE "recoveryId" = $1 AND about = $2 AND "driverId" IS NOT DISTINCT FROM $3::uuid`, [id, choice.about, choice.driverId]);
   await em.query(`INSERT INTO load_recovery_choices ("recoveryId", about, "driverId", who, "whoDriverId", reason, "createdBy") VALUES ($1, $2, $3, $4, $5, $6, $7)`, [id, choice.about, choice.driverId, ...stored(choice.who), choice.reason, user.id]);
   await this.sayChoice(em, user, id, choice, choice.reason === was?.reason ? null : choice.reason, amounts); changed = true;
  }
  for (const gone of saved.filter(choice => !next.some(like(choice)))) {
   await em.query(`DELETE FROM load_recovery_choices WHERE "recoveryId" = $1 AND about = $2 AND "driverId" IS NOT DISTINCT FROM $3::uuid`, [id, gone.about, gone.driverId]);
   // Worth a line only while there is still an amount for someone to have.
   if (USUAL[gone.about] && amounts && centsOf(gone, amounts) > 0) await this.sayChoice(em, user, id, { ...gone, who: USUAL[gone.about]! }, null, amounts);
   changed = true;
  }
  return changed;
 }
 private sayChoice(em: Q, user: User, id: string, choice: SavedChoice, reason: string | null, amounts: Amounts | null) {
  return addEvent(em, user, id, 'AMOUNTS_CHANGED', reason, { what: 'CHOICE', about: choice.about, ...(choice.driverId ? { driverId: choice.driverId } : {}), ...(amounts?.carriers.some(carrier => carrier.id === choice.driverId) ? { carrier: true } : {}), ...(amounts ? { amountCents: centsOf(choice, amounts) } : {}), ...this.payer(choice.who) });
 }
 /** The history keeps a driver's row, never their name. */
 private payer(who: Who) { const [kind, payerId] = stored(who); return { who: kind, ...(payerId ? { payerId } : {}) }; }
}
