import { removalDueDay } from '../it/due';
import { addBusinessHours, businessHoursBetween } from '../updates/help-hours';
import type { DataSource } from 'typeorm';
import { buckets, daysFrom, easternDay, easternStart, inRange, median, pair, share, type Range } from './period';

/**
 * Section 62: the IT tab. It measures the process, never a person: no row says who did the work. Days to finish count from
 * when IT could act: a setup from when it was asked (an approval creates it in the same transaction), a leave's suspend
 * checklist from the first day away (leave can be recorded up to 30 days ahead), a load board seat from when it was sent to
 * IT (a team lead's ask waits for a manager first). Removals done by the last day: finished on or before their day (the day a
 * manager asked to remove access now, else the last day, never before the day IT was asked). Cancelled checklists are left out.
 */
interface Done { kind: string; asked: Date; completedAt: Date | null; cancelled: boolean }
interface RemovalRow { dueOn: string; removeNowAt: Date | null; createdAt: Date; completedAt: Date | null; cancelled: boolean }
/** Section 73: one help request, as counted (never who asked). source is read from its chat for tickets from before section 73. */
interface HelpRow { createdAt: Date; closedAt: Date | null; closedHow: string | null; kind: string | null; source: string; itForwarded: boolean; askedAt: Date | null;
  firstAnswerAt: Date | null; addedFixed: boolean; urgent: boolean }
/** Section 74: what became of a possible request from a group message (counts only, never who or what). */
interface PossibleRow { outcome: string; messageAt: Date; decidedAt: Date }
export interface ItData { checklists: Done[]; removals: RemovalRow[]; blocked: { checklists: number; tasks: number }; help?: HelpRow[]; answerHours?: number; possible?: PossibleRow[] }

export async function loadIt(db: DataSource): Promise<ItData> {
 const [setups, leave, accounts, seats, removals, help, [settings], [blocked], possible] = await Promise.all([
  db.query(`SELECT CASE WHEN purpose = 'DISPATCHER' THEN 'DISPATCHER_SETUP' WHEN purpose = 'SUPPORT' THEN 'SUPPORT_SETUP' ELSE 'REHIRE_RESTORE' END AS kind,
    "createdAt" AS asked, "completedAt", ("cancelledAt" IS NOT NULL) AS cancelled FROM it_onboarding_requests`),
  db.query(`SELECT CASE WHEN r.kind = 'SUSPEND' THEN 'LEAVE_SUSPEND' ELSE 'LEAVE_RESTORE' END AS kind,
    CASE WHEN r.kind = 'SUSPEND' THEN GREATEST(r."createdAt", (l."firstDay"::timestamp AT TIME ZONE 'America/New_York')) ELSE r."createdAt" END AS asked,
    r."completedAt", (r."cancelledAt" IS NOT NULL) AS cancelled FROM it_leave_requests r JOIN member_leaves l ON l.id = r."leaveId"`),
  db.query(`SELECT 'ACCOUNT' AS kind, "createdAt" AS asked, "completedAt", ("cancelledAt" IS NOT NULL) AS cancelled FROM it_account_requests`),
  db.query(`SELECT 'SEAT' AS kind, COALESCE("sentAt", "createdAt") AS asked, CASE WHEN status = 'DONE' THEN "doneAt" END AS "completedAt", (status IN ('CANCELLED','DECLINED')) AS cancelled
   FROM load_board_seat_requests WHERE status <> 'ASKED'`),
  // A removal IT finished stays finished when a rehire or Undo leaving later reverses it (reversedAt also sets cancelledAt).
  db.query(`SELECT "dueOn"::text AS "dueOn", "removeNowAt", "createdAt", "completedAt", ("cancelledAt" IS NOT NULL AND NOT ("completedAt" IS NOT NULL AND "reversedAt" IS NOT NULL)) AS cancelled FROM it_removal_requests`),
  // Section 73: help requests (never who asked). A ticket IT forwarded has a quiet answer and IT had it when they wrote.
  db.query(`SELECT "createdAt", "closedAt", "closedHow", kind, urgent, "addedFixed", "askedAt", "firstAnswerAt", (source = 'FORWARD' AND quiet) AS "itForwarded",
    CASE WHEN source IS NOT NULL THEN CASE WHEN source = 'TAG' THEN 'MENTION' ELSE source END WHEN mentioned THEN 'MENTION' WHEN "chatKind" = 'PRIVATE' THEN 'PRIVATE' ELSE 'GROUP' END AS source
    FROM help_tickets WHERE status <> 'ASKING'`),
  db.query(`SELECT "answerHours" FROM help_settings WHERE id = 1`),
  // Blocked now: tasks of checklists still open.
  db.query(`SELECT count(DISTINCT x."requestId")::int AS checklists, count(*)::int AS tasks FROM (
    SELECT t."requestId" FROM it_onboarding_tasks t JOIN it_onboarding_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
    UNION ALL SELECT t."requestId" FROM it_removal_tasks t JOIN it_removal_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
    UNION ALL SELECT t."requestId" FROM it_leave_tasks t JOIN it_leave_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
    UNION ALL SELECT t."requestId" FROM it_account_tasks t JOIN it_account_requests r ON r.id = t."requestId" WHERE t.status = 'BLOCKED' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL) x`),
  db.query(`SELECT outcome, "messageAt", "decidedAt" FROM help_possible_outcomes`),
 ]);
 const removalDone = (removals as RemovalRow[]).map(x => ({ kind: 'REMOVAL', asked: easternStart(dueDay(x)), completedAt: x.completedAt, cancelled: x.cancelled }));
 return { checklists: [...setups, ...leave, ...accounts, ...seats, ...removalDone], removals, blocked, help, answerHours: settings?.answerHours ?? 4, possible };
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
  help: data.help ? { ...helpReport(data.help, data.answerHours ?? 4, r, compare, list, unit), ...(data.possible ? { possible: possibleReport(data.possible, r) } : {}) } : null,
 };
}
export const HELP_SOURCES = ['FORWARD', 'MANUAL', 'GROUP', 'MENTION', 'PRIVATE', 'KEYWORD', 'CODRIVER'];
/**
 * Section 74: possible requests from group messages that IT decided in the period: created, added to an open request, not IT's,
 * and forgotten after 3 business days; the median time from the message to IT's decision in IT's hours. Counts only.
 */
export function possibleReport(rows: PossibleRow[], r: Range) {
 const now = rows.filter(x => inRange(x.decidedAt, r));
 const count = (outcome: string) => now.filter(x => x.outcome === outcome).length;
 const decided = now.filter(x => ['CREATED', 'ADDED', 'NOT_IT'].includes(x.outcome));
 return { created: count('CREATED'), added: count('ADDED'), notIt: count('NOT_IT'), forgotten: count('FORGOTTEN'), ignored: count('IGNORED'),
  medianDecisionHours: median(decided.map(x => businessHoursBetween(new Date(x.messageAt), new Date(x.decidedAt)))) };
}
export const HELP_CLOSED = ['FIXED', 'AUTO', 'NOT_IT', 'NOTHING', 'MANAGER'];
/**
 * Section 73: help requests in the period. The first answer is IT's first Send or Send and wait, a close the bot tells them
 * about (or, for one IT forwarded, its first note that IT answered them directly, or the close), timed in IT's hours from when it opened, or from when they
 * wrote when IT itself forwarded it. Requests added by hand count everywhere but the two first-answer measures, and those
 * added as already fixed are left out of the time to fixed. Counts only, never who asked.
 */
export function helpReport(rows: HelpRow[], answerHours: number, r: Range, compare: Range | null, list: { key: string; from: string; to: string; end: Date }[], unit: 'week' | 'month') {
 const opened = (range: Range) => rows.filter(x => inRange(x.createdAt, range));
 const now = rows.filter(x => inRange(x.createdAt, r));
 const timed = now.filter(x => x.source !== 'MANUAL');
 const start = (x: HelpRow) => x.itForwarded && x.askedAt ? x.askedAt : x.createdAt;
 const answered = timed.filter(x => x.firstAnswerAt);
 // Within the target: answered by the time it was due; one not answered counts once its time has passed.
 // The target is timed like the median: from when they wrote when IT forwarded it, else from when it opened.
 const due = (x: HelpRow) => addBusinessHours(start(x), x.urgent ? 1 : answerHours);
 // A request closed with no answer at all (Nothing for IT, or closed without telling them) isn't judged: nothing was owed.
 const judged = timed.filter(x => x.firstAnswerAt || (!x.closedAt && due(x) < new Date()));
 const inTime = judged.filter(x => x.firstAnswerAt && x.firstAnswerAt <= due(x)).length;
 const toFixed = (x: HelpRow) => businessHoursBetween(x.createdAt, x.closedAt!);
 const closed = Object.fromEntries([...HELP_CLOSED.map(how => [how, now.filter(x => x.closedHow === how).length]), ['OPEN', now.filter(x => !x.closedAt).length]]);
 const kinds = [...new Set(now.map(x => x.kind ?? 'NONE'))];
 return {
  opened: pair(now.length, compare ? opened(compare).length : null),
  fixed: now.filter(x => x.closedHow === 'FIXED').length, closed,
  medianFirstAnswerHours: median(answered.map(x => businessHoursBetween(start(x), x.firstAnswerAt!))),
  withinTarget: { inTime, total: judged.length, share: share(inTime, judged.length) }, answerHours,
  byKind: kinds.map(kind => { const of = now.filter(x => (x.kind ?? 'NONE') === kind);
   return { kind, opened: of.length, fixed: of.filter(x => x.closedHow === 'FIXED').length, medianHoursToFixed: median(of.filter(x => x.closedHow === 'FIXED' && !x.addedFixed).map(toFixed)) }; })
   .sort((a, b) => b.opened - a.opened),
  bySource: HELP_SOURCES.map(source => ({ source, opened: now.filter(x => x.source === source).length })),
  unit, weekly: list.map((b, index) => { const part: Range = { from: b.from, to: b.to, start: index === 0 ? r.start : list[index - 1].end, end: b.end };
   return { key: b.key, opened: opened(part).length, fixed: rows.filter(x => x.closedHow === 'FIXED' && inRange(x.closedAt, part)).length }; }),
 };
}
