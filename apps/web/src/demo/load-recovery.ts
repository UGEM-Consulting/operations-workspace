// Load recovery answers (section 98 slice 1a): one recovery in each state, with drivers who are only typed. Every driver, load and
// broker here is made up; phones use 555-01xx.
import type { RecoveryDetail, RecoveryEvent, RecoveryList, RecoveryOptions, RecoveryRow, RecoveryWarnings } from '@/features/load-recovery/types';
import { BLUEBIRD, CEDAR, MCS, NORTHWIND, PEOPLE, at, day, staffName, uid } from './world.ts';

const RILEY = staffName('recovery'), CASEY = staffName('manager');
const row = (n: number, over: Partial<RecoveryRow> & Pick<RecoveryRow, 'status' | 'driverName' | 'truckNumber' | 'stoppedAt' | 'loadNumber'>, mc = NORTHWIND, dispatcher = PEOPLE[0]): RecoveryRow => ({
  id: uid(40, n), number: n, numberLabel: `LR-${String(n).padStart(4, '0')}`, problem: 'TRUCK', problemReason: null, note: null, exactPlace: null, origin: null, deliversTo: null, broker: null, deliveryDue: null, claimNumber: null,
  mcId: mc.id, mc: mc.name, dispatcherId: dispatcher.id, dispatcherRemoved: false, dispatcher: `${dispatcher.firstName} ${dispatcher.lastName}`, managerId: null, manager: RILEY, createdBy: CASEY, version: 1, createdAt: at(0, -3),
  phone: null, truckType: 'SEMI', trailerNumber: null, ...over });
const ROWS: RecoveryRow[] = [
  row(15, { status: 'NEW', driverName: 'Kai Lund', phone: '(202) 555-0148', truckNumber: '61', trailerNumber: 'T-22', stoppedAt: 'Amarillo, TX', exactPlace: 'Truck stop, I-40 exit 70', origin: 'Phoenix, AZ', deliversTo: 'Memphis, TN', loadNumber: '551907',
    broker: 'Harbor Brokerage', deliveryDue: `${day(1)}T16:00`, note: 'Lost air pressure. Parked at the truck stop, load is fine.', manager: null, createdAt: at(0, -0.2) }),
  row(14, { status: 'FINDING', driverName: 'Ona Reyes', phone: '(202) 555-0119', truckNumber: '112', trailerNumber: 'T-14', stoppedAt: 'Lincoln, NE', exactPlace: 'Truck stop, I-80 exit 401', origin: 'Denver, CO', deliversTo: 'Chicago, IL', loadNumber: '448812',
    broker: 'Fictional Brokerage', deliveryDue: `${day(1)}T08:00`, note: 'Trailer axle failed. The load is fine.' }),
  row(13, { status: 'ON_THE_WAY', problem: 'DRIVER', problemReason: 'HOURS', driverName: 'Ali Moss', truckNumber: '88', truckType: 'PICKUP', stoppedAt: 'Tulsa, OK', deliversTo: 'St. Louis, MO', loadNumber: '77310', broker: 'Harbor Brokerage', deliveryDue: `${day(0)}T21:00`, createdAt: at(-1) }, BLUEBIRD, PEOPLE[1]),
  row(12, { status: 'AMOUNTS', problem: 'ACCIDENT', claimNumber: 'C-0002', driverName: 'Lee Marsh', phone: '(202) 555-0166', truckNumber: '415', trailerNumber: 'T-9', stoppedAt: 'Joliet, IL', deliversTo: 'Detroit, MI', loadNumber: '90455', broker: 'Pinewood Logistics', deliveryDue: `${day(-2)}T14:00`, createdAt: at(-4) }, CEDAR, PEOPLE[2]),
  row(11, { status: 'FINISHED', driverName: 'Noor Vance', truckNumber: '207', stoppedAt: 'Omaha, NE', deliversTo: 'Dallas, TX', loadNumber: '88120', broker: 'Pinewood Logistics', deliveryDue: `${day(-12)}T10:00`, note: 'Radiator leak.', createdAt: at(-14) }),
  row(10, { status: 'NOT_NEEDED', problem: 'POLICE', driverName: 'Remy Holt', truckNumber: '33', stoppedAt: 'Boise, ID', loadNumber: '80031', createdAt: at(-20) }),
];
const event = (n: number, kind: string, by: string, when: string, over: Partial<RecoveryEvent> = {}): RecoveryEvent => ({ id: uid(41, n), kind, by, createdAt: when, body: null, shared: false, metadata: {}, clearedAt: null, clearedBy: null, clearReason: null, ...over });
function history(item: RecoveryRow): RecoveryEvent[] {
  const n = item.number * 10, hours = (h: number) => new Date(new Date(item.createdAt).getTime() + h * 3_600_000).toISOString(), reported = event(n, 'REPORTED', CASEY, item.createdAt);
  if (item.status === 'NEW') return [reported];
  if (item.status === 'NOT_NEEDED') return [event(n + 1, 'NOT_NEEDED', RILEY, hours(1), { body: 'Inspection passed. Remy is driving again.' }), reported];
  return [...(item.status === 'FINDING' ? [event(n + 4, 'NOTE', RILEY, hours(1.5), { clearedAt: hours(2), clearedBy: RILEY, clearReason: 'Medical details' }),
    event(n + 3, 'NOTE', RILEY, hours(1), { body: 'Receiver opens at 6 AM.', shared: true }), event(n + 2, 'DETAILS_CHANGED', RILEY, hours(0.5), { metadata: { fields: ['broker', 'phone'] } })] : []),
  event(n + 1, 'STARTED', RILEY, hours(0.2)), reported];
}
const OPEN = ['NEW', 'FINDING', 'ON_THE_WAY', 'AMOUNTS'];
const inTab = (item: RecoveryRow, tab: string) => tab === 'ALL' || (tab === 'OPEN' ? OPEN.includes(item.status) : item.status === tab);
// As the API orders Open: new ones, then by when they are due, then amounts to approve.
const place = (item: RecoveryRow) => `${item.status === 'NEW' ? 0 : item.status === 'AMOUNTS' ? 2 : 1}${item.status === 'AMOUNTS' ? '' : item.deliveryDue ?? 'z'}`;

/** GET load-recoveries */
export function loadRecoveries(query: URLSearchParams): RecoveryList {
  const tab = query.get('status') ?? 'OPEN', wanted = (query.get('search') ?? '').trim().toLowerCase();
  const found = ROWS.filter(item => [`${item.numberLabel} ${item.loadNumber ?? ''} ${item.broker ?? ''}`, `${item.driverName} ${item.truckNumber}`].some(text => text.toLowerCase().includes(wanted)));
  const items = found.filter(item => inTab(item, tab));
  if (tab === 'OPEN') items.sort((a, b) => place(a).localeCompare(place(b)));
  return { items, counts: Object.fromEntries(['OPEN', 'FINISHED', 'NOT_NEEDED', 'ALL'].map(key => [key, found.filter(item => inTab(item, key)).length])), page: 1, pageCount: 1, pageSize: 25, total: items.length };
}
export const loadRecoveryOptions = (): RecoveryOptions => ({ mcs: MCS.map(({ id, name }) => ({ id, name })),
  dispatchers: PEOPLE.filter(person => person.position === 'DISPATCHER' && person.status === 'ACTIVE').map(person => ({ id: person.id, name: `${person.firstName} ${person.lastName}` })) });
/** GET load-recoveries/:id */
export function loadRecovery(id: string, role: string): RecoveryDetail | null {
  const recovery = ROWS.find(item => item.id === id);
  return recovery ? { recovery, events: history(recovery), warnings: { reported: [], busy: [] }, mine: role === 'RECOVERY_MANAGER' && !!recovery.manager } : null;
}
/** POST load-recoveries/check: the API's warnings, for the made-up loads, drivers and trucks above. */
export function loadRecoveryCheck(body: Record<string, unknown>): RecoveryWarnings {
  const same = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '', digits = (value: unknown) => same(value).replace(/\D/g, '');
  const others = ROWS.filter(item => OPEN.includes(item.status) && item.id !== body.excludeId), name = same(body.driverName), truck = same(body.truckNumber).replace(/^(truck\b)?\s*#?\s*/, ''), phone = digits(body.phone);
  return { reported: others.filter(item => same(body.loadNumber) && item.mcId === body.mcId && same(item.loadNumber) === same(body.loadNumber)).map(({ id, numberLabel }) => ({ id, numberLabel })),
    busy: others.filter(item => item.status !== 'AMOUNTS').map(item => ({ id: item.id, numberLabel: item.numberLabel, name: item.driverName ?? '', truckNumber: item.truckNumber, sameName: !!name && same(item.driverName) === name, samePhone: phone.length >= 7 && digits(item.phone) === phone,
      sameTruck: !!truck && same(item.truckNumber) === truck })).filter(item => item.sameName || item.samePhone || item.sameTruck) };
}
/** POST load-recoveries: nothing is kept, so it opens the one already being worked on. */
export const startedLoadRecovery = () => ({ id: ROWS[1].id, numberLabel: ROWS[1].numberLabel });
