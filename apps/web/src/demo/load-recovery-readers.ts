// Load recovery as Dispatch, a team lead and Safety read it (section 98 slice 4): the API's own short list of fields and steps, from the same fictional recoveries.
import type { ReaderDetail, ReaderEvent, ReaderList, ReaderRow, RecoveryOptions, RecoveryRow, RecoveryWarnings } from '@/features/load-recovery/types';
import { DRIVING, GIVEN, history, loadRecoveries, loadRecoveryCheck, loadRecoveryOptions, ROWS } from './load-recovery.ts';
import { FALCON, PEOPLE, staffName } from './world.ts';

export const LOAD_RECOVERY_READERS = ['DISPATCHER_MANAGER', 'TEAM_LEAD', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'];
const isSafety = (role: string) => role.startsWith('SAFETY_'), isLead = (role: string) => role === 'TEAM_LEAD';
/** The demo's team lead leads Falcon. */
const THEIRS = new Set(PEOPLE.filter(person => person.position === 'DISPATCHER' && person.status === 'ACTIVE' && person.team?.id === FALCON.id).map(person => person.id));
const sees = (item: RecoveryRow, role: string) => !isLead(role) || THEIRS.has(item.dispatcherId ?? '');
const KINDS = ['REPORTED', 'STARTED', 'STARTED_DIRECT', 'MANAGER_CHANGED', 'DETAILS_CHANGED', 'LOAD_GIVEN', 'DRIVER_CHANGED', 'DRIVER_STOPPED', 'DRIVER_DID_NOT_GO', 'FIRST_CONTINUES', 'FIRST_STOPPED_AGAIN', 'CARRIER_GIVEN', 'CARRIER_CHANGED', 'DELIVERED', 'NOT_DELIVERED', 'PUT_BACK', 'NOT_NEEDED', 'NOTE'];

function rowFor(item: RecoveryRow, role: string): ReaderRow {
  const { id, number, numberLabel, status, problem, note, stoppedAt, origin, deliversTo, loadNumber, broker, deliveryDue, mc, dispatcher, dispatcherRemoved, manager, createdBy, createdAt, driverName, truckNumber, truckType, trailerNumber, deliveredAt, late, givenTo, givenTruck, asked, firstStoppedAt, firstStopProblem } = item;
  const given = GIVEN[number], drives = DRIVING[number];
  return { id, number, numberLabel, status, problem, note, stoppedAt, origin, deliversTo, loadNumber, broker, deliveryDue, mc, dispatcher, dispatcherRemoved, manager, createdBy, createdAt, driverName, truckNumber, truckType, trailerNumber, deliveredAt, late, givenTo: givenTo ?? given?.name ?? null, givenKind: given?.kind ?? null, givenTruck, asked,
    firstStoppedAt: firstStoppedAt ?? null, firstStopProblem: firstStopProblem ?? null, expectedAt: given?.expectedAt ?? drives?.expectedAt ?? null, firstDrives: !!drives, ...(isSafety(role) ? { problemReason: item.problemReason, firstStopReason: item.firstStopReason ?? null } : {}) };
}
function eventsFor(item: RecoveryRow, role: string): ReaderEvent[] {
  const again = history(item).find(event => event.kind === 'FIRST_STOPPED_AGAIN')?.id;
  return history(item).filter(event => KINDS.includes(event.kind) && (event.kind !== 'NOTE' || event.shared)).map(event => {
    const { problem, to } = event.metadata;
    return { id: event.id, kind: event.kind, by: event.by, own: role === 'DISPATCHER_MANAGER' && event.by === staffName('manager'), createdAt: event.createdAt, body: event.kind === 'NOTE' ? event.body : null, shared: event.shared, driver: event.driver ?? null, clearedAt: event.clearedAt, clearedBy: event.clearedBy,
      metadata: { ...(problem === undefined ? {} : { problem }), ...(to === undefined ? {} : { to }), ...(isSafety(role) && event.id === again && item.firstStopReason ? { reason: item.firstStopReason } : {}) } };
  });
}
/** GET load-recoveries, for those who only read it */
export function readerLoadRecoveries(query: URLSearchParams, role: string): ReaderList {
  const list = loadRecoveries(query, item => sees(item, role));
  return { ...list, reader: true, items: list.items.map(item => rowFor(item, role)) };
}
/** GET load-recoveries/:id */
export function readerLoadRecovery(id: string, role: string): ReaderDetail | null {
  const item = ROWS.find(row => row.id === id);
  return item && sees(item, role) ? { reader: true, recovery: rowFor(item, role), events: eventsFor(item, role) } : null;
}
/** GET view/load-recoveries (section 102 slice 2): what a reader gets, without the note, the reasons, the count of drivers asked or any note in the history. */
const viewed = (row: ReaderRow): ReaderRow => { const kept = { ...row }; delete kept.note; delete kept.asked; return kept; };
export function viewLoadRecoveries(query: URLSearchParams): ReaderList { const list = readerLoadRecoveries(query, 'VIEWER'); return { ...list, items: list.items.map(viewed) }; }
export function viewLoadRecovery(id: string): ReaderDetail | null {
  const page = readerLoadRecovery(id, 'VIEWER');
  return page && { ...page, recovery: viewed(page.recovery), events: page.events.filter(event => event.kind !== 'NOTE') };
}
export function readerLoadRecoveryOptions(role: string): RecoveryOptions {
  const { mcs, dispatchers } = loadRecoveryOptions();
  return { reader: true, needsDispatcher: isLead(role), mcs, dispatchers: isLead(role) ? dispatchers.filter(person => THEIRS.has(person.id)) : dispatchers };
}
/** POST load-recoveries/check: only the same load, and never who is busy. */
export function readerLoadRecoveryCheck(body: Record<string, unknown>, role: string): RecoveryWarnings {
  const found = isLead(role) && !body.dispatcherId ? [] : loadRecoveryCheck(body).reported, seen = found.filter(one => sees(ROWS.find(row => row.id === one.id)!, role));
  return { reported: seen, busy: [], elsewhere: found.length > seen.length };
}
/** POST load-recoveries/report: nothing is kept, so it opens the report that is there. */
export const reportedLoad = () => { const { id, numberLabel } = ROWS.find(item => item.status === 'NEW')!; return { id, numberLabel }; };
