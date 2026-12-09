import { removalDueDay } from '../it/due';
import type { DataSource } from 'typeorm';
import { buckets, daysFrom, easternDay, easternStart, inRange, median, pair, share, type Range } from './period';

/**
 * Section 62: the IT tab. It measures the process, never a person: no row says who did the work. Days to finish count from
 * when IT could act: a setup from when it was asked (an approval creates it in the same transaction), a leave's suspend
 * checklist from the first day away (leave can be recorded up to 30 days ahead), a load board seat from when it was sent to
 * IT (a team lead's ask waits for a manager first). Removals done by the last day: finished on or before their day (the day a
 * manager asked to remove access now, else the last day). Cancelled checklists are left out.
 */
interface Done { kind: string; asked: Date; completedAt: Date | null; cancelled: boolean }
interface RemovalRow { dueOn: string; removeNowAt: Date | null; completedAt: Date | null; cancelled: boolean }
export interface ItData { checklists: Done[]; removals: RemovalRow[]; blocked: { checklists: number; tasks: number } }

export async function loadIt(db: DataSource): Promise<ItData> {
 const [setups, leave, accounts, seats, removals, [blocked]] = await Promise.all([
  db.query(`SELECT CASE WHEN purpose = 'DISPATCHER' THEN 'DISPATCHER_SETUP' WHEN purpose = 'SUPPORT' THEN 'SUPPORT_SETUP' ELSE 'REHIRE_RESTORE' END AS kind,
    "createdAt" AS asked, "completedAt", ("cancelledAt" IS NOT NULL) AS cancelled FROM it_onboarding_requests`),
  db.query(`SELECT CASE WHEN r.kind = 'SUSPEND' THEN 'LEAVE_SUSPEND' ELSE 'LEAVE_RESTORE' END AS kind,
    CASE WHEN r.kind = 'SUSPEND' THEN GREATEST(r."createdAt", (l."firstDay"::timestamp AT TIME ZONE 'America/New_York')) ELSE r."createdAt" END AS asked,
    r."completedAt", (r."cancelledAt" IS NOT NULL) AS cancelled FROM it_leave_requests r JOIN member_leaves l ON l.id = r."leaveId"`),
  db.query(`SELECT 'ACCOUNT' AS kind, "createdAt" AS asked, "completedAt", ("cancelledAt" IS NOT NULL) AS cancelled FROM it_account_requests`),
  db.query(`SELECT 'SEAT' AS kind, COALESCE("sentAt", "createdAt") AS asked, CASE WHEN status = 'DONE' THEN "doneAt" END AS "completedAt", (status IN ('CANCELLED','DECLINED')) AS cancelled
   FROM load_board_seat_requests WHERE status <> 'ASKED'`),
  // A removal IT finished stays finished when a rehire or Undo leaving later reverses it (reversedAt also sets cancelledAt).
  db.query(`SELECT "dueOn"::text AS "dueOn", "removeNowAt", "completedAt", ("cancelledAt" IS NOT NULL AND NOT ("completedAt" IS NOT NULL AND "reversedAt" IS NOT NULL)) AS cancelled FROM it_removal_requests`),
  // Blocked now: tasks of checklists still open.
  db.query(`SELECT count(DISTINCT x."requestId")::int AS checklists, count(*)::int AS tasks FROM (
    SELECT t."requestId" FROM it_onboarding_tasks t JOIN it_onboarding_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
    UNION ALL SELECT t."requestId" FROM it_removal_tasks t JOIN it_removal_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
    UNION ALL SELECT t."requestId" FROM it_leave_tasks t JOIN it_leave_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
    UNION ALL SELECT t."requestId" FROM it_account_tasks t JOIN it_account_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL) x`),
 ]);
 const removalDone = (removals as RemovalRow[]).map(x => ({ kind: 'REMOVAL', asked: easternStart(x.dueOn), completedAt: x.completedAt, cancelled: x.cancelled }));
 return { checklists: [...setups, ...leave, ...accounts, ...seats, ...removalDone], removals, blocked };
}

export const IT_KINDS = ['DISPATCHER_SETUP', 'SUPPORT_SETUP', 'REHIRE_RESTORE', 'LEAVE_SUSPEND', 'LEAVE_RESTORE', 'ACCOUNT', 'SEAT'];
const SETUPS = ['DISPATCHER_SETUP', 'SUPPORT_SETUP', 'REHIRE_RESTORE'];
/** The day a removal had to be done by: the one rule in it/due.ts, shared with IT tasks and Needs you. */
const dueDay = (x: RemovalRow) => removalDueDay(x, easternDay);

export function itReport(data: ItData, r: Range, compare: Range | null) {
 const now = new Date(), today = easternDay(now);
 const finished = (range: Range) => data.checklists.filter(x => !x.cancelled && inRange(x.completedAt, range));
 const setups = (range: Range) => finished(range).filter(x => SETUPS.includes(x.kind)).length;
 const removals = (range: Range) => finished(range).filter(x => x.kind === 'REMOVAL').length;
 const onTime = (range: Range) => {
  const done = data.removals.filter(x => !x.cancelled && inRange(x.completedAt, range));
  const early = done.filter(x => easternDay(x.completedAt!) <= dueDay(x)).length;
  return { onTime: early, late: done.length - early, total: done.length, share: share(early, done.length) };
 };
 const { unit, list } = buckets(r);
 const weekly = list.map((b, index) => {
  const part: Range = { from: b.from, to: b.to, start: index === 0 ? r.start : list[index - 1].end, end: b.end };
  return { key: b.key, setups: setups(part), removals: removals(part) };
 });
 const days = IT_KINDS.map(kind => {
  const rows = finished(r).filter(x => x.kind === kind);
  return { kind, finished: rows.length, medianDays: median(rows.map(x => Math.max(0, daysFrom(x.asked, x.completedAt!)))) };
 });
 const all = finished(r), before = compare ? finished(compare) : null, other = (rows: Done[]) => rows.filter(x => !SETUPS.includes(x.kind) && x.kind !== 'REMOVAL').length;
 const current = onTime(r), previous = compare ? onTime(compare) : null;
 return {
  unit, weekly, days,
  finished: pair(all.length, before?.length ?? null), setups: pair(setups(r), compare ? setups(compare) : null), removals: pair(removals(r), compare ? removals(compare) : null),
  other: other(all), onTime: { ...current, previousShare: previous?.share ?? null, previousOnTime: previous?.onTime ?? null, previousTotal: previous?.total ?? null },
  pastDueNow: data.removals.filter(x => !x.cancelled && !x.completedAt && dueDay(x) < today).length,
  blocked: data.blocked,
 };
}
