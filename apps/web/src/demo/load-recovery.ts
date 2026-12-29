// Load recovery answers (section 98 slices 1a to 3b): one recovery in each state, a carrier, a second stop and a first driver driving again, with drivers who are only typed. Every driver, load and
// broker here is made up; phones use 555-01xx.
import type { Approval, Calculation, Estimate, MadeEstimate, Missing, Point, Split, Offer, RecoveryDetail, RecoveryDriver, RecoveryEvent, RecoveryList, RecoveryOptions, RecoveryRow, RecoveryWarnings, Route, Worked } from '@/features/load-recovery/types';
import { BROKERS, CHANGES, COSTS, FIRST_APPROVED, moneyOf, RECEIPTS } from './load-recovery-money.ts';
import { BLUEBIRD, CEDAR, MCS, NORTHWIND, PEOPLE, STAFF, at, day, staffName, uid } from './world.ts';

const RILEY = staffName('recovery'), CASEY = staffName('manager');
const row = (n: number, over: Partial<RecoveryRow> & Pick<RecoveryRow, 'status' | 'driverName' | 'truckNumber' | 'stoppedAt' | 'loadNumber'>, mc = NORTHWIND, dispatcher = PEOPLE[0]): RecoveryRow => ({
  id: uid(40, n), number: n, numberLabel: `LR-${String(n).padStart(4, '0')}`, problem: 'TRUCK', problemReason: null, note: null, exactPlace: null, origin: null, deliversTo: null, broker: null, deliveryDue: null, claimNumber: null,
  mcId: mc.id, mc: mc.name, dispatcherId: dispatcher.id, dispatcherRemoved: false, dispatcher: `${dispatcher.firstName} ${dispatcher.lastName}`, managerId: null, manager: RILEY, createdBy: CASEY, createdByRole: 'DISPATCHER_MANAGER', version: 1, createdAt: at(0, -3),
  phone: null, truckType: 'SEMI', trailerNumber: null, priceCents: null, wholeMiles: null, milesDriven: null, deliveredAt: null, late: false, givenTo: null, givenTruck: null, asked: 0, ...over });
export const ROWS: RecoveryRow[] = [
  row(20, { status: 'AMOUNTS', driverName: 'Gus Hollow', phone: '(202) 555-0143', truckNumber: '172', trailerNumber: 'T-40', stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL', loadNumber: '552101', broker: 'Harbor Brokerage', deliveryDue: `${day(-1)}T15:00`, note: 'Reefer failed.', createdAt: at(-3), priceCents: 500_000, wholeMiles: 1000, milesDriven: 500, givenTo: 'Ines Vale', givenTruck: '95' }),
  row(19, { status: 'FINDING', driverName: 'Cal Rhodes', phone: '(202) 555-0186', truckNumber: '164', trailerNumber: 'T-26', stoppedAt: 'Des Moines, IA', exactPlace: 'Truck stop, I-80 exit 401', firstStopProblem: 'DRIVER', firstStopReason: 'HOURS', origin: 'Denver, CO', deliversTo: 'Chicago, IL', loadNumber: '552004', broker: 'Harbor Brokerage', deliveryDue: `${day(1)}T18:00`, note: 'Trailer axle failed, repaired at the truck stop.', createdAt: at(-1), priceCents: 500_000, wholeMiles: 1000, milesDriven: 700 }),
  row(18, { status: 'ON_THE_WAY', driverName: 'Pia Stroud', phone: '(202) 555-0172', truckNumber: '140', trailerNumber: 'T-31', stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL', loadNumber: '551990', broker: 'Harbor Brokerage', deliveryDue: `${day(1)}T10:00`, note: 'Engine failed.', createdAt: at(-1), priceCents: 500_000, wholeMiles: 1000, milesDriven: 500, givenTo: 'Granite Haul', givenKind: 'CARRIER' }),
  row(17, { status: 'ON_THE_WAY', problem: 'DRIVER', problemReason: 'HOURS', driverName: 'Theo Marsh', phone: '(202) 555-0181', truckNumber: '318', trailerNumber: 'T-7', stoppedAt: 'Salina, KS', origin: 'Denver, CO', deliversTo: 'Kansas City, MO', loadNumber: '551985', broker: 'Pinewood Logistics', deliveryDue: `${day(1)}T12:00`, createdAt: at(-1), priceCents: 180_000, wholeMiles: 600, milesDriven: 430 }, BLUEBIRD, PEOPLE[1]),
  row(16, { status: 'FINDING', driverName: 'Uma Finch', phone: '(202) 555-0190', truckNumber: '52', trailerNumber: 'T-18', firstStoppedAt: 'Lincoln, NE', stoppedAt: 'Des Moines, IA', origin: 'Denver, CO', deliversTo: 'Chicago, IL', loadNumber: '551960', broker: 'Fictional Brokerage', deliveryDue: `${day(1)}T14:00`, note: 'Transmission failed.', createdAt: at(-2), priceCents: 500_000, wholeMiles: 1000, milesDriven: 500, asked: 1 }),
  row(15, { status: 'NEW', driverName: 'Kai Lund', phone: '(202) 555-0148', truckNumber: '61', trailerNumber: 'T-22', stoppedAt: 'Amarillo, TX', exactPlace: 'Truck stop, I-40 exit 70', origin: 'Phoenix, AZ', deliversTo: 'Memphis, TN', loadNumber: '551907',
    broker: 'Harbor Brokerage', deliveryDue: `${day(1)}T16:00`, note: 'Lost air pressure. Parked at the truck stop, load is fine.', manager: null, createdAt: at(0, -0.2) }),
  row(14, { status: 'FINDING', driverName: 'Ona Reyes', phone: '(202) 555-0119', truckNumber: '112', trailerNumber: 'T-14', stoppedAt: 'Lincoln, NE', exactPlace: 'Truck stop, I-80 exit 401', origin: 'Denver, CO', deliversTo: 'Chicago, IL', loadNumber: '448812',
    broker: 'Fictional Brokerage', deliveryDue: `${day(1)}T08:00`, note: 'Trailer axle failed. The load is fine.', priceCents: 500_000, wholeMiles: 1000, milesDriven: 500, asked: 3 }),
  row(13, { status: 'ON_THE_WAY', problem: 'DRIVER', problemReason: 'HOURS', driverName: 'Ali Moss', truckNumber: '88', truckType: 'PICKUP', stoppedAt: 'Tulsa, OK', deliversTo: 'St. Louis, MO', loadNumber: '77310', broker: 'Harbor Brokerage', deliveryDue: `${day(0)}T21:00`, createdAt: at(-1), origin: 'Amarillo, TX', priceCents: 240_000, wholeMiles: 760, milesDriven: 365, givenTo: 'Drew Patel', givenTruck: '233' }, BLUEBIRD, PEOPLE[1]),
  row(12, { status: 'AMOUNTS', problem: 'ACCIDENT', claimNumber: 'C-0002', driverName: 'Lee Marsh', phone: '(202) 555-0166', truckNumber: '415', trailerNumber: 'T-9', stoppedAt: 'Joliet, IL', deliversTo: 'Detroit, MI', loadNumber: '90455', broker: 'Pinewood Logistics', deliveryDue: `${day(-2)}T14:00`, createdAt: at(-4), priceCents: 180_000, wholeMiles: 600, milesDriven: 300, deliveredAt: `${day(-1)}T09:20`, late: true, givenTo: 'Robin Cole', givenTruck: '77' }, CEDAR, PEOPLE[3]),
  row(11, { status: 'FINISHED', driverName: 'Noor Vance', truckNumber: '207', stoppedAt: 'Omaha, NE', deliversTo: 'Dallas, TX', loadNumber: '88120', broker: 'Pinewood Logistics', deliveryDue: `${day(-12)}T10:00`, note: 'Radiator leak.', createdAt: at(-14), deliveredAt: `${day(-12)}T08:40`, givenTo: 'Drew Patel', givenTruck: '233', priceCents: 160_000, wholeMiles: 640, milesDriven: 320, approvals: 1 }),
  row(9, { status: 'FINISHED', driverName: 'Ivo Lark', phone: '(202) 555-0114', truckNumber: '118', trailerNumber: 'T-16', stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL', loadNumber: '79940', broker: 'Fictional Brokerage', deliveryDue: `${day(-6)}T08:00`, note: 'Trailer axle failed. The load is fine.', createdAt: at(-8), priceCents: 500_000, wholeMiles: 1000, milesDriven: 500, deliveredAt: `${day(-6)}T07:20`, givenTo: 'Nell Byrd', givenTruck: '209', approvals: 2 }),
  row(8, { status: 'AMOUNTS', driverName: 'Otis Crane', phone: '(202) 555-0116', truckNumber: '149', trailerNumber: 'T-5', stoppedAt: 'Joliet, IL', origin: 'Peoria, IL', deliversTo: 'Detroit, MI', loadNumber: '79912', broker: 'Pinewood Logistics', deliveryDue: `${day(-8)}T12:00`, note: 'Alternator failed.', createdAt: at(-10), priceCents: 180_000, wholeMiles: 600, milesDriven: 300, deliveredAt: `${day(-8)}T11:30`, givenTo: 'Dina Frost', givenTruck: '61', approvals: 1 }, CEDAR, PEOPLE[3]),
  row(10, { status: 'NOT_NEEDED', problem: 'POLICE', driverName: 'Remy Holt', truckNumber: '33', stoppedAt: 'Boise, ID', loadNumber: '80031', createdAt: at(-20) }),
];
// Miles from the map (slice 5a), fixed too: nothing is asked. LR-0014's come from it, LR-0016's second stop was changed by hand, and Drew's empty miles are the map's.
const FOUND: Record<string, string> = { 'Denver, CO': 'Denver, Colorado', 'Lincoln, NE': 'Lincoln, Nebraska', 'Chicago, IL': 'Chicago, Illinois', 'Des Moines, IA': 'Des Moines, Iowa', 'Omaha, NE': 'Omaha, Nebraska', 'Tulsa, OK': 'Tulsa, Oklahoma', 'Joplin, MO': 'Joplin, Missouri', 'St. Louis, MO': 'Saint Louis, Missouri', 'Salina, KS': 'Salina, Kansas', 'Kansas City, MO': 'Kansas City, Missouri' };
/** Another stop on a load that is on the way: the map's miles, their split of the miles that load has left, and that part of the pay agreed. */
const STOPS: Record<number, { map: [number, number]; split: Split; partCents: number | null }> = {
  18: { map: [195, 310], split: { miles: 193, driven: 193, left: 307, wholeMiles: 1000, total: 500, mapMiles: 505, whole: 1005, far: false }, partCents: 61_760 },
  // The first driver, whose miles are in all: 430 from before.
  17: { map: [80, 95], split: { miles: 508, driven: 78, left: 92, wholeMiles: 600, total: 170, mapMiles: 175, whole: 605, far: false }, partCents: null },
  13: { map: [115, 285], split: { miles: 114, driven: 114, left: 281, wholeMiles: 760, total: 395, mapMiles: 400, whole: 765, far: false }, partCents: 40_405 } };
const mapped = (n: number, from: string, stop: string | null, to: string, drivenMiles: number, leftMiles = 0): Estimate => ({ id: uid(45, n), from, stop, to, found: [from, ...(stop ? [stop] : []), to].map(place => FOUND[place] ?? place), drivenMiles, leftMiles });
const MAPPED: Record<number, Estimate> = { 14: mapped(1, 'Denver, CO', 'Lincoln, NE', 'Chicago, IL', 505, 505), 16: mapped(2, 'Lincoln, NE', 'Des Moines, IA', 'Chicago, IL', 195, 310), 18: mapped(7, 'Denver, CO', 'Lincoln, NE', 'Chicago, IL', 505, 505) };
/** Roughly the roads between them, for the demo's still drawing. */
const ROADS: Record<string, Point[]> = {
  'Denver, CO|Lincoln, NE': [[-104.99, 39.74], [-104, 40.2], [-102.9, 40.8], [-101.7, 41.1], [-100.4, 41.1], [-99.1, 40.7], [-98, 40.8], [-96.7, 40.81]],
  'Lincoln, NE|Chicago, IL': [[-96.7, 40.81], [-96, 41.2], [-95, 41.45], [-93.6, 41.6], [-92, 41.7], [-90.5, 41.55], [-89, 41.75], [-87.65, 41.88]],
  'Lincoln, NE|Des Moines, IA': [[-96.7, 40.81], [-96, 41.2], [-95, 41.45], [-93.6, 41.6]], 'Des Moines, IA|Chicago, IL': [[-93.6, 41.6], [-92, 41.7], [-90.5, 41.55], [-89, 41.75], [-87.65, 41.88]] };
/** Other places are drawn as that same trip: the demo looks nothing up. */
const road = (from: string, to: string, or: string) => ROADS[`${from}|${to}`] ?? ROADS[or];
const lineOf = (one: Estimate) => ({ driven: road(one.from, one.stop!, 'Denver, CO|Lincoln, NE'), left: road(one.stop!, one.to, 'Lincoln, NE|Chicago, IL') });
/** The first driver's stretch on every load the map measured, and Milo's after it on LR-0016. */
const routeFor = (recovery: RecoveryRow): Route | null => {
  if (!MAPPED[recovery.number]) return null;
  const first = lineOf(MAPPED[14]), leg = { driverId: uid(42, 40 + recovery.number), kind: 'FIRST', inAll: false, name: recovery.driverName, from: 'Denver, CO', stop: 'Lincoln, NE', miles: 500, milesFrom: recovery.milesFrom ?? null, line: first.driven }, [milo] = EARLIER[recovery.number] ?? [];
  if (!milo) return { legs: [leg], left: { to: 'Chicago, IL', miles: 500, line: first.left } };
  const next = lineOf(MAPPED[16]);
  return { legs: [leg, { driverId: milo.id, kind: milo.kind, inAll: false, name: milo.name, from: 'Lincoln, NE', stop: 'Des Moines, IA', miles: milo.miles, milesFrom: milo.milesFrom ?? null, line: next.driven }], left: { to: 'Chicago, IL', miles: 300, line: next.left } };
};
const byMap = (item: RecoveryRow, milesFrom: string) => ({ milesFrom, milesBy: RILEY, milesAt: new Date(new Date(item.createdAt).getTime() + 2.1 * 3_600_000).toISOString() });
const LR14 = ROWS.find(item => item.number === 14)!, LR16 = ROWS.find(item => item.number === 16)!, LR18 = ROWS.find(item => item.number === 18)!;
Object.assign(LR14, byMap(LR14, 'MAP')); Object.assign(LR16, byMap(LR16, 'HAND')); Object.assign(LR18, byMap(LR18, 'MAP'));
const SAFETY = staffName('safetyManager');
const driver = (n: number, over: Partial<RecoveryDriver> & Pick<RecoveryDriver, 'name' | 'phone' | 'truckNumber'>, mc = NORTHWIND): RecoveryDriver => ({ id: uid(42, n), kind: 'ASKED', truckType: 'SEMI', mcId: mc.id, mc: mc.name, place: null, emptyMiles: null, emptyRateCents: null, answer: 'WAITING', wantsCents: null,
  agreedCents: null, expectedAt: null, miles: null, payCents: null, safety: null, safetyAskedBy: null, ...over });
// The amounts are fixed, as the API would answer them: the demo works nothing out.
const OFFERS: Record<number, Offer> = { 20: { milesLeft: 500, payCents: 250_000, perMileCents: 500 }, 19: { milesLeft: 300, payCents: 150_000, perMileCents: 500 }, 18: { milesLeft: 500, payCents: 250_000, perMileCents: 500 }, 17: { milesLeft: 170, payCents: 51_000, perMileCents: 300 }, 16: { milesLeft: 300, payCents: 150_000, perMileCents: 500 }, 14: { milesLeft: 500, payCents: 250_000, perMileCents: 500 }, 13: { milesLeft: 395, payCents: 124_737, perMileCents: 316 }, 12: { milesLeft: 300, payCents: 90_000, perMileCents: 300 }, 11: { milesLeft: 320, payCents: 80_000, perMileCents: 250 } };
const ASKED: Record<number, RecoveryDriver[]> = { 14: [
  driver(1, { name: 'Jo Kim', phone: '(202) 555-0127', truckNumber: '207', place: 'Omaha, NE', emptyMiles: 80, answer: 'YES', wantsCents: 300_000 }, CEDAR),
  driver(2, { name: 'Drew Patel', phone: '(202) 555-0133', truckNumber: '233', place: 'Des Moines, IA', emptyMiles: 190, emptyEstimate: mapped(3, 'Des Moines, IA', null, 'Lincoln, NE', 190) }),
  driver(3, { name: 'Robin Cole', phone: '(202) 555-0151', truckNumber: '77', place: 'Kansas City, MO', emptyMiles: 340, answer: 'NO' })], 16: [driver(11, { name: 'Ezra Pike', phone: '(202) 555-0195', truckNumber: '91', place: 'Omaha, NE' })] };
const has = (n: number, over: Parameters<typeof driver>[1], mc = NORTHWIND) => driver(n, { kind: 'RECOVERY', answer: 'YES', safety: SAFETY, safetyAskedBy: RILEY, ...over }, mc);
export const GIVEN: Record<number, RecoveryDriver> = {
  18: { ...driver(12, { kind: 'CARRIER', name: 'Granite Haul', phone: '(202) 555-0166', truckNumber: null, truckType: null, answer: null, agreedCents: 160_000, expectedAt: `${day(1)}T09:00` }), mcId: null, mc: null },
  20: has(16, { name: 'Ines Vale', phone: '(202) 555-0159', truckNumber: '95', wantsCents: 300_000, agreedCents: 300_000, expectedAt: `${day(-1)}T14:00`, miles: 200, payCents: 120_000 }),
  13: has(4, { keepsPercent: 35, name: 'Drew Patel', phone: '(202) 555-0133', truckNumber: '233', wantsCents: 140_000, agreedCents: 140_000, emptyMiles: 60, emptyRateCents: 316, expectedAt: `${day(0)}T20:30` }),
  12: has(5, { name: 'Robin Cole', phone: '(202) 555-0151', truckNumber: '77', wantsCents: 110_000, agreedCents: 110_000, expectedAt: `${day(-1)}T08:00`, miles: 300, payCents: 110_000 }),
  9: has(17, { name: 'Nell Byrd', phone: '(202) 555-0127', truckNumber: '209', wantsCents: 300_000, agreedCents: 300_000, emptyMiles: 80, emptyRateCents: 500, expectedAt: `${day(-6)}T07:00`, miles: 500, payCents: 300_000 }, CEDAR),
  8: has(18, { name: 'Dina Frost', phone: '(202) 555-0128', truckNumber: '61', wantsCents: 100_000, agreedCents: 100_000, expectedAt: `${day(-8)}T11:00`, miles: 300, payCents: 100_000 }),
  11: has(6, { name: 'Drew Patel', phone: '(202) 555-0133', truckNumber: '233', wantsCents: 95_000, agreedCents: 95_000, expectedAt: `${day(-12)}T09:00`, miles: 320, payCents: 95_000 }) };
// Who stopped after the first driver, and a first driver who drives again.
const EARLIER: Record<number, RecoveryDriver[]> = { 16: [has(13, { name: 'Milo Grant', phone: '(202) 555-0197', truckNumber: '226', wantsCents: 300_000, agreedCents: 300_000, expectedAt: `${day(1)}T11:00`, outcome: 'STOPPED', stoppedAt: 'Des Moines, IA', stopProblem: 'TRUCK', miles: 200, payCents: 120_000, ...byMap(LR16, 'HAND') }, CEDAR)] };
export const DRIVING: Record<number, RecoveryDriver> = { 17: { ...has(14, { kind: 'FIRST', name: 'Theo Marsh', phone: '(202) 555-0181', truckNumber: '318', answer: null, expectedAt: `${day(1)}T11:30`, miles: 430 }), mcId: null, mc: null } };
// Approvals (slice 3b): LR-0011 approved once and told; LR-0009 approved again, not told yet; LR-0008 reopened. Hours are from when it was reported.
const later = (item: RecoveryRow, hours: number) => new Date(new Date(item.createdAt).getTime() + hours * 3_600_000).toISOString();
const APPROVED_AT = [50, 98.3], TOLD_AT = 51, REOPENED_AT = 98;
const receiptsOf = (item: RecoveryRow) => RECEIPTS[item.number] ?? [];
function approvalsOf(item: RecoveryRow): Approval[] {
  const { amounts, costs, choices, broker } = moneyOf(item.number), given = GIVEN[item.number], count = item.approvals ?? 0;
  if (!amounts || !given) return [];
  return Array.from({ length: count }, (_, index) => { const old = item.number in FIRST_APPROVED && index === 0, told = index === 0; return { choices, broker, id: uid(44, item.number * 10 + index), number: index + 1, by: RILEY, approvedAt: later(item, APPROVED_AT[index]), priceCents: item.priceCents!, wholeMiles: item.wholeMiles!, milesDriven: item.milesDriven!,
    amounts: old ? FIRST_APPROVED[item.number] : amounts, costs: (old ? costs.filter(cost => cost.kind !== 'HOTEL') : costs).map(cost => ({ ...cost, receipts: receiptsOf(item).filter(one => one.costId === cost.id && !one.clearedAt).map(one => one.id) })), drivers: [given],
    tell: [{ id: 'FIRST', driverId: uid(42, 40 + item.number), told: told ? { toldAt: later(item, TOLD_AT), how: 'PHONE', disputed: item.number === 9, said: item.number === 9 ? 'Says the parking was not theirs.' : null, version: 1, by: RILEY } : null }] }; });
}
/** What stops approving: only LR-0020, where nobody was chosen for the money the broker still pays. */
const MISSING: Record<number, Missing[]> = { 20: [{ what: 'NOBODY_CHOSEN', about: 'NOBODY_DROVE', driverId: null }] };
const event = (n: number, kind: string, by: string, when: string, over: Partial<RecoveryEvent> = {}): RecoveryEvent => ({ id: uid(41, n), kind, by, createdAt: when, body: null, shared: false, metadata: {}, clearedAt: null, clearedBy: null, clearReason: null, clearable: !!over.body && !over.clearedAt, ...over });
export function history(item: RecoveryRow): RecoveryEvent[] {
  const n = item.number * 10, hours = (h: number) => new Date(new Date(item.createdAt).getTime() + h * 3_600_000).toISOString(), reported = event(n, 'REPORTED', CASEY, item.createdAt);
  if (item.status === 'NEW') return [reported];
  const said = BROKERS[item.number], broker = said ? [...(said.answeredAt ? [event(300 + n, 'BROKER_ANSWERED', RILEY, said.answeredAt, { metadata: { answer: said.answer, ...(said.agreedCents ? { agreedCents: said.agreedCents } : {}) } })] : []), event(301 + n, 'BROKER_ASKED', RILEY, said.askedAt!, { metadata: { askedCents: said.askedCents } })] : [];
  if (item.status === 'NOT_NEEDED') return [event(n + 1, 'NOT_NEEDED', RILEY, hours(1), { body: 'Inspection passed. Remy is driving again.' }), ...broker, reported];
  const early = EARLIER[item.number]?.[0], drives = DRIVING[item.number], carrier = GIVEN[item.number]?.kind === 'CARRIER';
  const costs = (COSTS[item.number] ?? []).map((cost, index) => event(400 + n + index, 'AMOUNTS_CHANGED', RILEY, hours(item.number in FIRST_APPROVED && cost.kind === 'HOTEL' ? REOPENED_AT + 0.1 : 21 + index), { body: cost.reason, payer: EARLIER[item.number]?.find(one => one.id === cost.who)?.name ?? null, metadata: { what: 'COST', change: 'ADDED', costId: cost.id, cost: cost.kind, amountCents: cost.amountCents, who: ['FIRST', 'COMPANY', 'OWNER'].includes(cost.who) ? cost.who : 'DRIVER' } })).reverse();
  costs.unshift(...receiptsOf(item).flatMap((one, index) => { const metadata = { receiptId: one.id, costId: one.costId, cost: one.cost, number: one.number }, added = event(600 + n + index, 'RECEIPT_ADDED', RILEY, one.createdAt, { metadata }); return one.clearedAt ? [event(700 + n + index, 'RECEIPT_CLEARED', RILEY, one.clearedAt, { body: 'Shows a card number', metadata, clearable: false }), added] : [added]; }));
  if (early) return [...costs, ...broker, event(n + 8, 'DRIVER_STOPPED', RILEY, hours(20), { driver: early.name, metadata: { problem: 'TRUCK', miles: early.miles, payCents: early.payCents } }), event(n + 7, 'LOAD_GIVEN', RILEY, hours(2), { driver: early.name, safety: SAFETY, metadata: { agreedCents: early.agreedCents, truckNumber: early.truckNumber, safetyOk: true, hoursOk: true, brokerOk: true } }), event(n + 1, 'STARTED', RILEY, hours(0.2)), reported];
  if (drives) return [event(n + 7, 'FIRST_CONTINUES', RILEY, hours(11), { driver: drives.name, safety: SAFETY, metadata: { truckNumber: drives.truckNumber, safetyOk: true, hoursOk: true } }), event(n + 1, 'STARTED', RILEY, hours(0.2)), reported];
  if (item.firstStopProblem) return [event(n + 8, 'FIRST_STOPPED_AGAIN', RILEY, hours(20), { driver: item.driverName, metadata: { problem: item.firstStopProblem, miles: item.milesDriven } }), event(n + 7, 'FIRST_CONTINUES', RILEY, hours(11), { driver: item.driverName, safety: SAFETY, metadata: { truckNumber: item.truckNumber, safetyOk: true, hoursOk: true } }), event(n + 1, 'STARTED', RILEY, hours(0.2)), reported];
  if (carrier) return [event(n + 7, 'CARRIER_GIVEN', RILEY, hours(2), { driver: item.givenTo, metadata: { agreedCents: 160_000, notOurs: true } }), event(n + 1, 'STARTED', RILEY, hours(0.2)), reported];
  const approved = approvalsOf(item), approving = [...approved.flatMap(({ number, approvedAt, amounts, tell: [{ driverId, told }] }) => [event(n + 1 + number * 2, 'APPROVED', RILEY, approvedAt, { metadata: { approval: number } }),
    ...(told ? [event(n + 2 + number * 2, 'DRIVER_TOLD', RILEY, told.toldAt, { driver: item.driverName, body: told.said, metadata: { approval: number, driverId, getsCents: amounts.people[0].getsCents, how: told.how, toldAt: told.toldAt, disputed: told.disputed } })] : [])]),
    ...(item.number in FIRST_APPROVED ? [event(n + 2, 'REOPENED', RILEY, hours(REOPENED_AT), { body: 'Hotel bill came late' })] : [])];
  const mine = GIVEN[item.number], steps = [...approving, ...(item.status === 'AMOUNTS' && !item.deliveredAt ? [event(n + 8, 'NOT_DELIVERED', RILEY, hours(30), { body: 'The broker cancelled the load.' })] : []), ...costs, ...broker, ...(item.deliveredAt ? [event(n + 8, 'DELIVERED', RILEY, hours(item.number === 12 ? 72 : 48), { metadata: { from: 'ON_THE_WAY' } })] : []),
    ...(mine ? [event(n + 7, 'LOAD_GIVEN', RILEY, hours(2), { driver: mine.name, safety: SAFETY, metadata: { agreedCents: mine.agreedCents, truckNumber: mine.truckNumber, safetyOk: true, hoursOk: true, brokerOk: true } })] : []),
    ...(item.status === 'FINDING' ? [event(n + 6, 'DRIVER_ASKED', RILEY, hours(2.4), { driver: 'Jo Kim', metadata: { answer: 'YES', wantsCents: 300_000, emptyMiles: 80 } }), event(n + 5, 'PRICE_MILES_CHANGED', RILEY, hours(2.1), { metadata: { fields: ['priceCents', 'wholeMiles', 'milesDriven'] } })] : [])];
  return [...steps, ...(item.status === 'FINDING' ? [event(n + 4, 'NOTE', RILEY, hours(1.5), { clearedAt: hours(2), clearedBy: RILEY, clearReason: 'Medical details' }),
    event(n + 3, 'NOTE', RILEY, hours(1), { body: 'Receiver opens at 6 AM.', shared: true }), event(n + 2, 'DETAILS_CHANGED', RILEY, hours(0.5), { metadata: { fields: ['broker', 'phone'] } })] : []),
  event(n + 1, 'STARTED', RILEY, hours(0.2)), reported];
}
const OPEN = ['NEW', 'FINDING', 'ON_THE_WAY', 'AMOUNTS'];
const inTab = (item: RecoveryRow, tab: string) => tab === 'ALL' || (tab === 'OPEN' ? OPEN.includes(item.status) : item.status === tab);
// As the API orders Open: new ones, then by when they are due, then amounts to approve.
const place = (item: RecoveryRow) => `${item.status === 'NEW' ? 0 : item.status === 'AMOUNTS' ? 2 : 1}${item.status === 'AMOUNTS' ? '' : item.deliveryDue ?? 'z'}`;

/** GET load-recoveries */
export function loadRecoveries(query: URLSearchParams, sees: (item: RecoveryRow) => boolean = () => true): RecoveryList {
  const tab = query.get('status') ?? 'OPEN', wanted = (query.get('search') ?? '').trim().toLowerCase();
  const found = ROWS.filter(item => sees(item) && [`${item.numberLabel} ${item.loadNumber ?? ''} ${item.broker ?? ''}`, `${item.driverName} ${item.truckNumber}`].some(text => text.toLowerCase().includes(wanted)));
  const items = found.filter(item => inTab(item, tab));
  if (tab === 'OPEN') items.sort((a, b) => place(a).localeCompare(place(b)));
  return { items, counts: Object.fromEntries(['OPEN', 'FINISHED', 'NOT_NEEDED', 'ALL'].map(key => [key, found.filter(item => inTab(item, key)).length])), page: 1, pageCount: 1, pageSize: 25, total: items.length };
}
export const loadRecoveryOptions = (): RecoveryOptions => ({ mcs: MCS.map(({ id, name }) => ({ id, name })),
  dispatchers: PEOPLE.filter(person => person.position === 'DISPATCHER' && person.status === 'ACTIVE').map(person => ({ id: person.id, name: `${person.firstName} ${person.lastName}` })),
  safety: (['safetyDirector', 'safetyManager'] as const).map(key => ({ id: STAFF[key].id, name: staffName(key), role: STAFF[key].role })) });
/** GET load-recoveries/:id */
export function loadRecovery(id: string, role: string): RecoveryDetail | null {
  const recovery = ROWS.find(item => item.id === id), earlier = EARLIER[recovery?.number ?? 0] ?? [], last = earlier.at(-1);
  const held = recovery ? approvalsOf(recovery).flatMap(one => one.costs.flatMap(cost => cost.receipts ?? [])) : [];
  return recovery ? { receipts: { most: 5, storage: true, takes: ['FINDING', 'ON_THE_WAY', 'AMOUNTS'].includes(recovery.status), items: receiptsOf(recovery).map(one => ({ ...one, someoneElse: role === 'RECOVERY_MANAGER' && held.includes(one.id) })) }, route: routeFor(recovery), stretch: !['FINDING', 'ON_THE_WAY', 'AMOUNTS'].includes(recovery.status) ? null : { driverId: last?.id ?? uid(42, 40 + recovery.number), from: recovery.firstStoppedAt ?? recovery.origin, stop: recovery.stoppedAt, to: recovery.deliversTo, startMiles: 0, beforeMiles: last ? 500 : 0, estimate: MAPPED[recovery.number] ?? null }, driving: DRIVING[recovery.number] ?? null, earlier, firstPayCents: earlier.length ? 250_000 : null,
    stopped: last ? { id: last.id, name: last.name, carrier: false, truckNumber: last.truckNumber, truckType: last.truckType, mcId: last.mcId, mc: last.mc } : { id: uid(42, 40 + recovery.number), name: recovery.driverName, carrier: false, truckNumber: recovery.truckNumber, truckType: recovery.truckType, mcId: recovery.mcId, mc: recovery.mc }, recovery, money: moneyOf(recovery.number), events: history(recovery).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), warnings: { reported: [], busy: [] }, mine: role === 'RECOVERY_MANAGER' && !!recovery.manager,
    asked: ASKED[recovery.number] ?? [], given: GIVEN[recovery.number] ?? null, offer: OFFERS[recovery.number] ?? null, can: { notNeeded: ['NEW', 'FINDING'].includes(recovery.status) && !earlier.length && !COSTS[recovery.number]?.length, putBack: recovery.status === 'AMOUNTS' && !recovery.approvals ? { to: 'ON_THE_WAY', blockedBy: null } : null, editAmounts: ['FINDING', 'ON_THE_WAY', 'AMOUNTS'].includes(recovery.status), approve: recovery.status === 'AMOUNTS', reopen: recovery.status === 'FINISHED' },
    approvals: approvalsOf(recovery), changes: CHANGES[recovery.number] ?? null, missing: MISSING[recovery.number] ?? [], clearNames: [], clearAgreedBy: approvalsOf(recovery).some(one => one.broker.agreedBy) ? role !== 'RECOVERY_MANAGER' : !!moneyOf(recovery.number).broker.agreedBy } : null;
}
/** POST load-recoveries/:id/calculate: the amounts of LR-0014's own example, and nothing for other numbers. */
/** POST load-recoveries/:id/estimates: the same miles whatever is typed, and never a call to the map. */
export function loadRecoveryEstimate(id: string, body: Record<string, unknown>): MadeEstimate | null {
  const recovery = ROWS.find(item => item.id === id), typed = (key: string, saved: string | null) => typeof body[key] === 'string' ? body[key] : saved ?? 'Denver, CO';
  if (!recovery) return null;
  if (body.about === 'EMPTY') return { ...mapped(4, typed('place', null), null, recovery.stoppedAt, 80), line: null };
  const made = estimateOf(recovery, body, typed);
  return { ...made, line: lineOf(made) };
}
function estimateOf(recovery: RecoveryRow, body: Record<string, unknown>, typed: (key: string, saved: string | null) => string): Estimate {
  if (body.about === 'STOP') return mapped(5, recovery.stoppedAt, typed('stoppedAt', null), recovery.deliversTo ?? 'Chicago, IL', ...(STOPS[recovery.number]?.map ?? [195, 310]));
  return body.about === 'AMOUNTS' && MAPPED[recovery.number] ? MAPPED[recovery.number] : mapped(6, typed('origin', recovery.origin), typed('stoppedAt', recovery.stoppedAt), typed('deliversTo', recovery.deliversTo), 505, 505);
}
/** The split of those miles: half of the trip, another stop, or the second stop of LR-0016. */
function splitFor(recovery: RecoveryRow, body: Record<string, unknown>): Split | null {
  if (!body.estimateId) return null;
  if (body.about === 'STOP') return STOPS[recovery.number]?.split ?? null;
  const whole = typeof body.wholeMiles === 'string' ? Number(body.wholeMiles.replace(/,/g, '')) || null : body.wholeMiles === null ? null : recovery.wholeMiles, later = recovery.number === 16;
  return later ? { miles: 193, driven: 193, left: 307, wholeMiles: whole, total: 500, mapMiles: 505, whole: 1005, far: false } : { miles: whole === null ? 505 : 500, driven: whole === null ? 505 : 500, left: whole === null ? 505 : 500, wholeMiles: whole, total: whole === null ? null : 1000, mapMiles: 1010, whole: 1010, far: false };
}
export function loadRecoveryCalculation(id: string, body: Record<string, unknown>): Calculation | null {
  const recovery = ROWS.find(item => item.id === id), is = (key: string, value: number) => typeof body[key] === 'string' && Number(body[key].replace(/[$,]/g, '')) === value;
  if (!recovery) return null;
  const example = recovery.number === 14, stop = STOPS[recovery.number], given = GIVEN[recovery.number];
  const offer = body.wholeMiles === null ? null : OFFERS[recovery.number] ?? null;
  return { split: splitFor(recovery, body), offer, milesLeft: offer?.milesLeft ?? null, extraCents: example && is('pay', 3000) ? 50_000 : (example || recovery.number === 18) && is('pay', 1600) ? -90_000 : null, emptyCents: example && is('emptyMiles', 80) && is('emptyRate', 5) ? 40_000 : null, partCents: recovery.number === 13 && is('pay', 1400) && is('miles', 200) ? 70_886 : stop?.partCents && is('miles', stop.split.miles) && is('pay', (given?.agreedCents ?? 0) / 100) ? stop.partCents : null,
    keepsCents: example && is('pay', 3000) && is('keeps', 35) ? 105_000 : recovery.number === 13 && is('pay', 1400) && is('keeps', 35) ? 49_000 : null, driverCents: example && is('pay', 3000) && is('keeps', 35) ? 195_000 : recovery.number === 13 && is('pay', 1400) && is('keeps', 35) ? 91_000 : null };
}
/** POST load-recoveries/:id/amounts/calculate: the amounts as they are saved, whatever is typed. */
export function loadRecoveryAmounts(id: string, body: Record<string, unknown> = {}): Worked | null {
  const recovery = ROWS.find(item => item.id === id);
  if (!recovery) return null;
  const { amounts, milesOff } = moneyOf(recovery.number);
  return { amounts, milesOff, split: splitFor(recovery, body) };
}
/** POST load-recoveries/check: the API's warnings, for the made-up loads, drivers and trucks above. */
export function loadRecoveryCheck(body: Record<string, unknown>): RecoveryWarnings {
  const same = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '', digits = (value: unknown) => same(value).replace(/\D/g, '');
  const others = ROWS.filter(item => OPEN.includes(item.status) && item.id !== body.excludeId), name = same(body.driverName), truck = same(body.truckNumber).replace(/^(truck\b)?\s*#?\s*/, ''), phone = digits(body.phone);
  return { reported: others.filter(item => same(body.loadNumber) && item.mcId === body.mcId && same(item.loadNumber) === same(body.loadNumber)).map(({ id, numberLabel }) => ({ id, numberLabel })),
    busy: others.filter(item => item.status !== 'AMOUNTS').flatMap(item => [{ item, name: item.driverName, phone: item.phone, truckNumber: item.truckNumber }, ...(GIVEN[item.number]?.kind === 'RECOVERY' ? [{ item, ...GIVEN[item.number] }] : [])]).map(({ item, ...one }) => ({ id: item.id, numberLabel: item.numberLabel,
      name: one.name ?? '', truckNumber: one.truckNumber, sameName: !!name && same(one.name) === name, samePhone: phone.length >= 7 && digits(one.phone) === phone, sameTruck: !!truck && same(one.truckNumber) === truck })).filter(item => item.sameName || item.samePhone || item.sameTruck) };
}
/** POST load-recoveries: nothing is kept, so it opens the one already being worked on. */
export const startedLoadRecovery = () => { const { id, numberLabel } = ROWS.find(item => item.number === 14)!; return { id, numberLabel }; };
