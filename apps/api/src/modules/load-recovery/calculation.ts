import { share } from './amounts';

// The one calculation of a load recovery's amounts (section 98, slice 3a; "The amounts" in the rules sheet), in whole cents. It reads
// nothing and knows no names: the service gives it what is saved or typed, and the pages only show what it answers.

/** The first driver, the company, the truck's owner, or the id of a recovery driver. */
export type Who = string;
export const FIRST = 'FIRST', COMPANY = 'COMPANY', OWNER = 'OWNER';
export const COST_KINDS = ['TOW', 'PARKING', 'TICKET', 'HOTEL', 'REPAIR', 'RATE_CUT', 'OTHER'] as const;
/** The worked-out amounts someone chooses a payer or a receiver for. EXTRA, SAVED and EMPTY are about one recovery driver. */
export const CHOICES = ['EXTRA', 'SAVED', 'EMPTY', 'BROKER', 'BROKER_LEFT', 'NOBODY_DROVE'] as const;
export type ChoiceAbout = (typeof CHOICES)[number];
export interface Choice { about: ChoiceAbout; driverId: string | null; who: Who }
/** A recovery driver or a carrier who had the load, in order; whoever has it now, or had it at the end, comes last. */
export interface Terms { id: string; carrier: boolean; stopped: boolean; /** Null while they drive: all the miles left. */ miles: number | null; /** Agreed, or their part of it once they stopped. */ payCents: number; emptyCents: number; keepsPercent: number | null }
export interface CostLine { id: string; kind: string; amountCents: number; who: Who }
export interface AmountsInput {
 priceCents: number; wholeMiles: number; /** Null while the first driver drives on: all the miles left. */ firstMiles: number | null; drivers: Terms[]; costs: CostLine[]; choices: Choice[]; /** Only what the broker agreed to. */ brokerCents: number;
 /** Who the miles nobody drove so far belong to: someone drives them all, nobody has the load yet, or nobody will. */ rest: 'DRIVEN' | 'NOT_YET' | 'NOBODY';
}
export interface Person {
 id: Who; miles: number; byMilesCents: number; /** By miles for the first driver, agreed for the others. */ payCents: number; /** The percent the company keeps. */ keptCents: number; emptyCents: number;
 /** Above their pay by miles; less than zero is a saving. */ extraCents: number; /** What they pay of every cost. */ costsCents: number; /** Savings on other drivers' pay given to them. */ savedCents: number; brokerCents: number; nobodyDroveCents: number; /** Less than zero: they owe it. */ getsCents: number;
}
export interface Amounts {
 people: Person[]; carriers: { id: string; miles: number; byMilesCents: number; priceCents: number; extraCents: number }[];
 /** Costs without the broker's rate cut. */ billsCents: number; cutCents: number; carriersCents: number; /** What each rate cut took from whoever pays it: less than its amount once miles nobody drove took a part. */ cuts: { id: string; paidCents: number }[];
 companyPaysCents: number; companyGetsCents: number; /** The percent, part of what it gets. */ companyKeepsCents: number; ownerPaysCents: number;
 broker: { addedCents: number; coversCents: number; leftCents: number };
 /** Miles nobody drove, on a load that wasn't delivered: how much of the rate cut they take off, and what the broker still pays for them. */ nobodyDrove: { miles: number; payCents: number; offCents: number; leftCents: number } | null;
 /** The miles left while a driver is being found. */ notYet: { miles: number; payCents: number } | null;
 /** Money nobody was chosen for yet. */ undecidedCents: number; /** What drivers get in all, and what those below zero owe. */ driversGetCents: number; driversOweCents: number; outCents: number; inCents: number;
}

const sum = (cents: number[]) => cents.reduce((total, one) => total + one, 0);
/** Null when the miles don't add up: more than the whole trip, or fewer though someone drove it all. */
export function amountsOf({ priceCents, wholeMiles, firstMiles, drivers, costs, choices, brokerCents, rest }: AmountsInput): Amounts | null {
 const typed = [firstMiles, ...drivers.map(driver => driver.miles)], driving = typed.filter(miles => miles === null).length, left = wholeMiles - sum(typed.map(miles => miles ?? 0));
 if (left < 0 || driving > 1 || (rest === 'DRIVEN' ? left > 0 !== driving > 0 : driving > 0)) return null;
 // Each part is rounded on its own; the last driver, or the miles without one, takes what is left.
 const last = left > 0 && !driving ? null : drivers.find(driver => !driver.stopped)?.id ?? FIRST;
 const parts = [{ id: FIRST, miles: firstMiles ?? left }, ...drivers.map(driver => ({ id: driver.id, miles: driver.miles ?? left }))].map(one => ({ ...one, cents: one.id === last ? 0 : share(priceCents, one.miles, wholeMiles) }));
 const remaining = priceCents - sum(parts.map(one => one.cents));
 for (const one of parts) if (one.id === last) one.cents = remaining;
 const restCents = last === null ? remaining : 0;

 const pays = new Map<Who, number>(), add = (who: Who, cents: number) => pays.set(who, (pays.get(who) ?? 0) + cents), paidBy = (who: Who) => pays.get(who) ?? 0;
 const ours = drivers.filter(driver => !driver.carrier), known = (who: Who | undefined) => !!who && (who === FIRST || who === COMPANY || ours.some(driver => driver.id === who));
 /** Who was chosen; someone who can't be, any more, counts as nobody chosen. */
 const chosen = (about: ChoiceAbout, driverId: string | null = null, owner = false) => { const who = choices.find(one => one.about === about && one.driverId === driverId)?.who; return known(who) || owner && who === OWNER ? who! : null; };
 const gets = { saved: new Map<Who, number>(), broker: new Map<Who, number>(), nobodyDrove: new Map<Who, number>() };
 let undecidedCents = 0;
 const give = (to: Map<Who, number>, who: Who | null, cents: number) => { if (who === null) undecidedCents += cents; else to.set(who, (to.get(who) ?? 0) + cents); };

 const by = new Map(parts.map(one => [one.id, one])), extra = new Map(drivers.map(driver => [driver.id, driver.payCents - by.get(driver.id)!.cents]));
 for (const driver of drivers) {
  const cents = extra.get(driver.id)!;
  if (cents > 0) add(chosen('EXTRA', driver.id, true) ?? FIRST, cents);
  if (cents < 0) give(gets.saved, chosen('SAVED', driver.id) ?? FIRST, -cents);
  if (driver.emptyCents) add(chosen('EMPTY', driver.id, true) ?? FIRST, driver.emptyCents);
 }
 // Nobody was going to be paid for the miles nobody drove, so they come off the rate cut first: off the first driver's part, then the others in order.
 const nobody = rest === 'NOBODY', cuts = costs.filter(cost => cost.kind === 'RATE_CUT'), bills = costs.filter(cost => cost.kind !== 'RATE_CUT'), cutCents = sum(cuts.map(cost => cost.amountCents)), offCents = nobody ? Math.min(cutCents, restCents) : 0;
 let off = offCents;
 const paid = new Map<string, number>();
 for (const cost of [...cuts.filter(cut => cut.who === FIRST), ...cuts.filter(cut => cut.who !== FIRST)]) { const taken = Math.min(off, cost.amountCents); off -= taken; add(cost.who, cost.amountCents - taken); paid.set(cost.id, cost.amountCents - taken); }
 for (const cost of bills) add(cost.who, cost.amountCents);
 const nobodyLeft = nobody ? restCents - offCents : 0;
 if (nobodyLeft) give(gets.nobodyDrove, chosen('NOBODY_DROVE'), nobodyLeft);
 // The broker's added money covers the costs the first driver pays, and only those, unless someone else was chosen for all of it.
 const all = chosen('BROKER'), coversCents = all === null || all === FIRST ? Math.min(brokerCents, paidBy(FIRST)) : 0, leftCents = all === null || all === FIRST ? brokerCents - coversCents : 0;
 if (all !== null && all !== FIRST) give(gets.broker, all, brokerCents); else { give(gets.broker, FIRST, coversCents); if (leftCents) give(gets.broker, chosen('BROKER_LEFT'), leftCents); }

 const got = (who: Who) => ({ savedCents: gets.saved.get(who) ?? 0, brokerCents: gets.broker.get(who) ?? 0, nobodyDroveCents: gets.nobodyDrove.get(who) ?? 0 });
 const people = [{ id: FIRST, payCents: by.get(FIRST)!.cents, emptyCents: 0, keepsPercent: null as number | null }, ...ours].map((one): Person => {
  const { miles, cents } = by.get(one.id)!, keptCents = one.keepsPercent ? share(one.payCents, one.keepsPercent, 100) : 0, more = got(one.id), costsCents = paidBy(one.id);
  return { id: one.id, miles, byMilesCents: cents, payCents: one.payCents, keptCents, emptyCents: one.emptyCents, extraCents: extra.get(one.id) ?? 0, costsCents, ...more,
   getsCents: one.payCents - keptCents + one.emptyCents - costsCents + more.savedCents + more.brokerCents + more.nobodyDroveCents };
 });
 const carriers = drivers.filter(driver => driver.carrier).map(driver => ({ id: driver.id, miles: by.get(driver.id)!.miles, byMilesCents: by.get(driver.id)!.cents, priceCents: driver.payCents, extraCents: extra.get(driver.id)! }));
 const company = got(COMPANY), companyKeepsCents = sum(people.map(one => one.keptCents)), companyGetsCents = companyKeepsCents + company.savedCents + company.brokerCents + company.nobodyDroveCents, companyPaysCents = paidBy(COMPANY), ownerPaysCents = paidBy(OWNER);
 const billsCents = sum(bills.map(cost => cost.amountCents)), carriersCents = sum(carriers.map(one => one.priceCents)), notYet = rest === 'NOT_YET' ? restCents : 0;
 const driversGetCents = sum(people.map(one => Math.max(0, one.getsCents))), driversOweCents = sum(people.map(one => Math.max(0, -one.getsCents)));
 return { people, carriers, billsCents, cutCents, carriersCents, cuts: cuts.map(cost => ({ id: cost.id, paidCents: paid.get(cost.id)! })), companyPaysCents, companyGetsCents, companyKeepsCents, ownerPaysCents, broker: { addedCents: brokerCents, coversCents, leftCents },
  nobodyDrove: nobody && left > 0 ? { miles: left, payCents: restCents, offCents, leftCents: nobodyLeft } : null, notYet: rest === 'NOT_YET' ? { miles: left, payCents: notYet } : null, undecidedCents, driversGetCents, driversOweCents,
  outCents: driversGetCents + billsCents + cutCents + carriersCents + companyGetsCents + notYet + undecidedCents,
  inCents: priceCents + brokerCents + companyPaysCents + ownerPaysCents + driversOweCents };
}
