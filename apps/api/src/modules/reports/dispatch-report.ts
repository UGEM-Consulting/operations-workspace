import type { DataSource } from 'typeorm';
import { buckets, daysFrom, easternDay, inRange, median, pair, RATE_MINIMUM, share, type Range } from './period';

/**
 * Section 62: the Onboarding and Dispatch tab. Rows are read once and counted here, so every number follows the same rules:
 * - working means Active (on leave and on notice included); people starting work (Onboarding) aren't working yet;
 * - a stay runs from the day they started working (a new hire when IT finished their setup) to their last day; a rehire's
 *   earlier stay comes from member_returns, so people with No MC yet count too;
 * - joined is a hire (an approval, catch-up paperwork left out) or a rehire, on the day it happened;
 * - every duration is a median.
 * A team lead's scope is the people of the teams they lead: no hiring numbers, leaving reasons or time worked (section 62).
 */
interface MemberRow { id: string; position: 'DISPATCHER' | 'SUPPORT'; supportType: 'SUPPORT' | 'UPDATER'; status: string; joinedAt: Date; leftAt: Date | null;
 startKnown: boolean; setupDone: Date | null; mcId: string | null; teamId: string | null; leftDecision: string | null; leftCategory: string | null }
interface ReturnRow { memberId: string; kind: string; leftAt: Date | null; leftKnown: boolean; previousJoinedAt: Date | null; previousStartKnown: boolean; firstDay: string | null; createdAt: Date; setupDone: Date | null; setupOpen: boolean }
interface DecisionRow { type: string; at: Date; sent: Date | null; cameBack: boolean }
interface InvitationRow { createdAt: Date; consumedAt: Date | null; submittedAt: Date | null; approved: boolean }
interface ApprovalRow { at: Date; memberId: string | null }
interface PromotionRow { memberId: string; decidedAt: Date; completedAt: Date | null; open: boolean; firstTask: Date | null }
interface SetupRow { memberId: string | null; approvedAt: Date; firstTask: Date | null; completedAt: Date }
interface AssignmentRow { memberId: string; startedAt: Date; endedAt: Date | null }
interface LeaveRow { memberId: string; firstDay: string; backOn: string; startedAt: Date | null; endedAt: Date | null }
interface LinkRow { supportId: string; dispatcherId: string | null; teamId: string | null; endedAt: Date | null }
interface Named { id: string; name: string; mcId?: string | null }
export interface DispatchData { members: MemberRow[]; returns: ReturnRow[]; decisions: DecisionRow[]; invitations: InvitationRow[]; approvals: ApprovalRow[]; promotions: PromotionRow[];
 setups: SetupRow[]; drivers: AssignmentRow[]; leaves: LeaveRow[]; links: LinkRow[]; mcs: Named[]; teams: Named[] }

export async function loadDispatch(db: DataSource): Promise<DispatchData> {
 const lastPlace = (col: 'mcId' | 'teamId') => `COALESCE((SELECT a."${col}" FROM member_assignments a WHERE a."memberId" = d.id ORDER BY a."startedAt" DESC LIMIT 1),
  (SELECT ${col === 'teamId' ? 'COALESCE(l."teamId", (SELECT a."teamId" FROM member_assignments a WHERE a."memberId" = l."dispatcherId" ORDER BY a."startedAt" DESC LIMIT 1))'
   : 'COALESCE((SELECT t."mcId" FROM teams t WHERE t.id = l."teamId"), (SELECT a."mcId" FROM member_assignments a WHERE a."memberId" = l."dispatcherId" ORDER BY a."startedAt" DESC LIMIT 1))'}
   FROM member_support_links l WHERE l."supportId" = d.id ORDER BY l."startedAt" DESC LIMIT 1))`;
 const firstTask = (request: string) => `(SELECT min(x."createdAt") FROM it_onboarding_activity x WHERE x."requestId" = ${request} AND x.event = 'TASK_UPDATED')`;
 const [members, returns, decisions, invitations, approvals, promotions, setups, drivers, leaves, links, mcs, teams] = await Promise.all([
  db.query(`SELECT d.id, d.position, d."supportType", d.status, d."joinedAt", d."leftAt", d."leftDecision", d."leftCategory", COALESCE(e."startDateKnown", true) AS "startKnown",
    (SELECT min(r."completedAt") FROM it_onboarding_requests r WHERE r."applicationId" = d."applicationId" AND r.purpose = 'DISPATCHER' AND r."cancelledAt" IS NULL) AS "setupDone",
    ${lastPlace('mcId')} AS "mcId", ${lastPlace('teamId')} AS "teamId"
   FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id`),
  db.query(`SELECT r."memberId", r.kind, r."leftAt", r."leftKnown", r."previousJoinedAt", r."previousStartKnown", r."firstDay"::text AS "firstDay", r."createdAt",
    s."completedAt" AS "setupDone", (s.id IS NOT NULL AND s."completedAt" IS NULL AND s."cancelledAt" IS NULL) AS "setupOpen"
   FROM member_returns r LEFT JOIN it_onboarding_requests s ON s.id = r."setupRequestId"`),
  db.query(`SELECT r."decisionType" AS type, r."createdAt" AS at,
    (SELECT max(s."createdAt") FROM application_submissions s WHERE s."applicationId" = r."applicationId" AND s."createdAt" <= r."createdAt") AS sent,
    EXISTS(SELECT 1 FROM application_submissions s WHERE s."applicationId" = r."applicationId" AND s."createdAt" > r."createdAt") AS "cameBack"
   FROM application_reviews r JOIN dispatcher_applications a ON a.id = r."applicationId" JOIN invitations i ON i.id = a."invitationId" WHERE i."catchUpMemberId" IS NULL`),
  db.query(`SELECT i."createdAt", i."consumedAt", a."submittedAt", (a.status = 'APPROVED') AS approved FROM invitations i LEFT JOIN dispatcher_applications a ON a."invitationId" = i.id WHERE i."catchUpMemberId" IS NULL`),
  db.query(`SELECT r."createdAt" AS at, m.id AS "memberId" FROM application_reviews r JOIN dispatcher_applications a ON a.id = r."applicationId" JOIN invitations i ON i.id = a."invitationId"
   LEFT JOIN dispatch_members m ON m."applicationId" = a.id WHERE r."decisionType" = 'APPROVE' AND i."catchUpMemberId" IS NULL`),
  db.query(`SELECT p."supportId" AS "memberId", p."decidedAt", s."completedAt", (s.id IS NOT NULL AND s."completedAt" IS NULL AND s."cancelledAt" IS NULL) AS open, ${firstTask('s.id')} AS "firstTask"
   FROM promotion_requests p LEFT JOIN it_onboarding_requests s ON s.id = p."itRequestId" WHERE p.status = 'APPROVED' AND p."decidedAt" IS NOT NULL`),
  // New hires' setups: from an approval, never a promotion's (which reuses the original approval).
  db.query(`SELECT m.id AS "memberId", v."createdAt" AS "approvedAt", ${firstTask('s.id')} AS "firstTask", s."completedAt"
   FROM it_onboarding_requests s JOIN application_reviews v ON v.id = s."approvalId" LEFT JOIN dispatch_members m ON m."applicationId" = s."applicationId"
   WHERE s.purpose = 'DISPATCHER' AND s."completedAt" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM promotion_requests p WHERE p."itRequestId" = s.id)`),
  db.query(`SELECT "memberId", "startedAt", "endedAt" FROM driver_assignments`),
  db.query(`SELECT "memberId", "firstDay"::text AS "firstDay", "backOn"::text AS "backOn", "startedAt", "endedAt" FROM member_leaves`),
  db.query(`SELECT "supportId", "dispatcherId", "teamId", "endedAt" FROM member_support_links`),
  db.query(`SELECT id, name FROM mcs`),
  db.query(`SELECT id, name, "mcId" FROM teams`),
 ]);
 return { members, returns, decisions, invitations, approvals, promotions, setups, drivers, leaves, links, mcs, teams };
}

const positionOf = (m: MemberRow) => m.position === 'DISPATCHER' ? 'dispatchers' : m.supportType === 'UPDATER' ? 'updaters' : 'supports';
/** Each stay as [start, end): the current one from when they started working, earlier ones (before a rehire) from member_returns. */
function stays(data: DispatchData, ids: Set<string> | null) {
 const result: { member: MemberRow; start: Date; end: Date | null }[] = [];
 const byId = new Map(data.members.map(m => [m.id, m]));
 for (const m of data.members) {
  if (ids && !ids.has(m.id)) continue;
  if (m.status !== 'ONBOARDING') result.push({ member: m, start: m.setupDone && m.setupDone > m.joinedAt ? m.setupDone : m.joinedAt, end: m.leftAt });
 }
 for (const r of data.returns) {
  const m = byId.get(r.memberId);
  if (!m || (ids && !ids.has(m.id)) || r.kind !== 'REHIRE' || !r.previousJoinedAt || !r.leftAt) continue;
  result.push({ member: m, start: r.previousJoinedAt, end: r.leftAt });
 }
 return result;
}
const workingAt = (list: ReturnType<typeof stays>, at: Date) => list.filter(s => s.start < at && (!s.end || s.end >= at));

/** The people a team lead's report covers: those whose team is one they lead, and supports helping them or the whole team. */
export function teamScope(data: DispatchData, teamIds: string[]) {
 const teams = new Set(teamIds), ids = new Set(data.members.filter(m => m.position === 'DISPATCHER' && m.teamId && teams.has(m.teamId)).map(m => m.id));
 const lastLink = new Map<string, LinkRow>();
 for (const link of data.links) if (!lastLink.has(link.supportId) || !link.endedAt) lastLink.set(link.supportId, link);
 for (const [supportId, link] of lastLink) if ((link.teamId && teams.has(link.teamId)) || (link.dispatcherId && ids.has(link.dispatcherId))) ids.add(supportId);
 return ids;
}

/** Leavings in a range: a member's last day, and earlier last days of people rehired since. */
function leavings(data: DispatchData, r: Range, ids: Set<string> | null) {
 const byId = new Map(data.members.map(m => [m.id, m]));
 const list: { member: MemberRow; at: Date; started: Date | null }[] = [];
 for (const m of data.members) if ((!ids || ids.has(m.id)) && m.status === 'LEFT' && inRange(m.leftAt, r)) list.push({ member: m, at: m.leftAt!, started: m.startKnown ? m.joinedAt : null });
 for (const x of data.returns) {
  const m = byId.get(x.memberId);
  if (m && (!ids || ids.has(m.id)) && x.kind === 'REHIRE' && x.leftKnown && inRange(x.leftAt, r)) list.push({ member: m, at: x.leftAt!, started: x.previousStartKnown ? x.previousJoinedAt : null });
 }
 return list;
}

function figures(data: DispatchData, r: Range, ids: Set<string> | null) {
 const all = stays(data, ids), at = (when: Date) => workingAt(all, when).length;
 const { list } = buckets(r), ends = [r.start, ...list.map(b => b.end < new Date() ? b.end : new Date())];
 const average = ends.reduce((sum, end) => sum + at(end), 0) / ends.length;
 const left = leavings(data, r, ids).length;
 const hires = data.approvals.filter(a => inRange(a.at, r) && (!ids || (a.memberId && ids.has(a.memberId)))).length;
 const rehires = data.returns.filter(x => x.kind === 'REHIRE' && inRange(x.createdAt, r) && (!ids || ids.has(x.memberId))).length;
 const promotions = data.promotions.filter(p => inRange(p.decidedAt, r) && (!ids || ids.has(p.memberId))).length;
 const decisions = data.decisions.filter(d => inRange(d.at, r));
 const toWorking = data.setups.filter(s => inRange(s.completedAt, r)).map(s => daysFrom(s.approvedAt, s.completedAt));
 return { hires, rehires, promotions, left, average: Math.round(average * 10) / 10, turnover: average >= RATE_MINIMUM ? share(left, average) : null,
  decisions: decisions.length, decisionDays: median(decisions.filter(d => d.sent).map(d => daysFrom(d.sent!, d.at))),
  changesShare: share(decisions.filter(d => d.type === 'REQUEST_CHANGES').length, decisions.length), toWorking: median(toWorking) };
}

/** Who is starting work now, split by why (one count for Dispatch and IT). */
export function starting(data: DispatchData) {
 const onboarding = data.members.filter(m => m.status === 'ONBOARDING');
 const latestReturn = new Map<string, ReturnRow>();
 for (const r of data.returns) if (r.kind === 'REHIRE' && (!latestReturn.get(r.memberId) || latestReturn.get(r.memberId)!.createdAt < r.createdAt)) latestReturn.set(r.memberId, r);
 const promoting = new Set(data.promotions.filter(p => p.open).map(p => p.memberId));
 let newHires = 0, rehires = 0, promoted = 0, firstDayAhead = 0;
 for (const m of onboarding) {
  const back = latestReturn.get(m.id);
  if (promoting.has(m.id)) promoted += 1;
  else if (back && back.setupOpen) rehires += 1;
  else if (back) firstDayAhead += 1;
  else newHires += 1;
 }
 return { total: onboarding.length, newHires, rehires, promoted, firstDayAhead };
}

const BANDS: [string, number][] = [['UNDER_30_DAYS', 30], ['1_TO_3_MONTHS', 91], ['3_TO_6_MONTHS', 182], ['6_TO_12_MONTHS', 365], ['1_TO_2_YEARS', 730], ['OVER_2_YEARS', Infinity]];
const LEAVE_BANDS: [string, number][] = [['UP_TO_A_WEEK', 7], ['1_TO_2_WEEKS', 14], ['2_TO_4_WEEKS', 28], ['OVER_4_WEEKS', Infinity]];
const band = (bands: [string, number][], days: number) => bands.find(([, limit]) => days < limit)![0];

export function dispatchReport(data: DispatchData, r: Range, compare: Range | null, scope: { teamIds: string[] | null }) {
 const ids = scope.teamIds ? teamScope(data, scope.teamIds) : null, lead = !!scope.teamIds;
 const now = new Date(), cur = figures(data, r, ids), prev = compare ? figures(data, compare, ids) : null;
 const all = stays(data, ids), { unit, list } = buckets(r);
 const atEnd = (end: Date) => end < now ? end : now;
 const monthly = list.map((b, index) => {
  const inBucket: Range = { from: b.from, to: b.to, start: index === 0 ? r.start : list[index - 1].end, end: b.end };
  const working = workingAt(all, atEnd(b.end));
  const count = (position: string) => working.filter(s => positionOf(s.member) === position).length;
  const f = figures(data, inBucket, ids);
  return { key: b.key, dispatchers: count('dispatchers'), supports: count('supports'), updaters: count('updaters'), hires: f.hires, rehires: f.rehires, promotions: f.promotions, left: f.left };
 });
 const workingNow = workingAt(all, now).length, workingBefore = compare ? workingAt(all, compare.end).length : null;
 // Who left in the period: time worked in bands, and the reasons (none of this for a team lead).
 const left = leavings(data, r, ids);
 const tenure = BANDS.map(([key]) => ({ band: key, count: 0 }));
 let unknownStart = 0;
 for (const item of left) {
  if (!item.started) { unknownStart += 1; continue; }
  tenure.find(row => row.band === band(BANDS, daysFrom(item.started!, item.at)))!.count += 1;
 }
 const reasons = new Map<string, { decision: string | null; category: string; count: number }>();
 let notCategorised = 0;
 for (const item of left) {
  // A rehired person's earlier leaving keeps no reason; only their current record does.
  const m = item.member;
  if (m.status !== 'LEFT' || !m.leftCategory) { notCategorised += 1; continue; }
  const key = `${m.leftCategory}:${m.leftDecision ?? ''}`;
  const row = reasons.get(key) ?? { decision: m.leftDecision, category: m.leftCategory, count: 0 };
  row.count += 1; reasons.set(key, row);
 }
 // By MC: where they work now or last worked.
 const mcNames = new Map(data.mcs.map(mc => [mc.id, mc.name]));
 const byMc = new Map<string, { mcId: string | null; name: string; working: number; joined: number; left: number; start: number; end: number }>();
 const mcRow = (mcId: string | null) => { const key = mcId ?? 'NONE'; if (!byMc.has(key)) byMc.set(key, { mcId, name: mcId ? mcNames.get(mcId) ?? 'MC' : 'No MC yet', working: 0, joined: 0, left: 0, start: 0, end: 0 }); return byMc.get(key)!; };
 for (const s of workingAt(all, now)) mcRow(s.member.mcId).working += 1;
 for (const s of workingAt(all, r.start)) mcRow(s.member.mcId).start += 1;
 for (const s of workingAt(all, atEnd(r.end))) mcRow(s.member.mcId).end += 1;
 const memberById = new Map(data.members.map(m => [m.id, m]));
 for (const a of data.approvals) if (inRange(a.at, r) && a.memberId && (!ids || ids.has(a.memberId))) mcRow(memberById.get(a.memberId)?.mcId ?? null).joined += 1;
 for (const x of data.returns) if (x.kind === 'REHIRE' && inRange(x.createdAt, r) && (!ids || ids.has(x.memberId))) mcRow(memberById.get(x.memberId)?.mcId ?? null).joined += 1;
 for (const item of left) mcRow(item.member.mcId).left += 1;
 const mcs = [...byMc.values()].map(row => {
  const average = (row.start + row.end) / 2;
  return { mcId: row.mcId, name: row.name, working: row.working, joined: row.joined, left: row.left, turnover: average >= RATE_MINIMUM ? share(row.left, average) : null };
 }).sort((a, b) => b.working - a.working || a.name.localeCompare(b.name));
 // Drivers per dispatcher, now and on the same day of the period before.
 const dispatchersAt = (when: Date) => workingAt(all, when).filter(s => s.member.position === 'DISPATCHER').map(s => s.member.id);
 const driversOf = (id: string, when: Date) => data.drivers.filter(a => a.memberId === id && a.startedAt <= when && (!a.endedAt || a.endedAt > when)).length;
 const nowDispatchers = dispatchersAt(now), counts = nowDispatchers.map(id => driversOf(id, now));
 const histogram = ['0', '1', '2', '3', '4', '5', '6', '7+'].map((key, index) => ({ drivers: key, count: counts.filter(n => index === 7 ? n >= 7 : n === index).length }));
 const totalDrivers = counts.reduce((sum, n) => sum + n, 0);
 const beforeDispatchers = compare ? dispatchersAt(compare.end) : [], beforeCounts = beforeDispatchers.map(id => driversOf(id, compare!.end));
 const helpers = workingAt(all, now).filter(s => s.member.position === 'SUPPORT').length;
 // By team (now): dispatchers in each team, their drivers, and who helps them or the whole team.
 const openLinks = data.links.filter(l => !l.endedAt && (!ids || ids.has(l.supportId)));
 const teamNames = new Map(data.teams.map(t => [t.id, t.name]));
 const teamRows = new Map<string, { teamId: string | null; name: string; dispatchers: number; drivers: number; withoutDrivers: number; helpers: number }>();
 const teamRow = (teamId: string | null) => { const key = teamId ?? 'NONE'; if (!teamRows.has(key)) teamRows.set(key, { teamId, name: teamId ? teamNames.get(teamId) ?? 'Team' : 'Independent', dispatchers: 0, drivers: 0, withoutDrivers: 0, helpers: 0 }); return teamRows.get(key)!; };
 nowDispatchers.forEach((id, index) => { const row = teamRow(memberById.get(id)?.teamId ?? null); row.dispatchers += 1; row.drivers += counts[index]; if (!counts[index]) row.withoutDrivers += 1; });
 for (const link of openLinks) teamRow(link.teamId ?? (link.dispatcherId ? memberById.get(link.dispatcherId)?.teamId ?? null : null)).helpers += 1;
 // Leave: away now, and leaves that started in the period by length (to the day they worked again, or today).
 const scopedLeaves = data.leaves.filter(l => !ids || ids.has(l.memberId));
 const today = easternDay(now);
 const away = scopedLeaves.filter(l => l.startedAt && !l.endedAt);
 const started = scopedLeaves.filter(l => l.startedAt && l.firstDay >= r.from && l.firstDay <= r.to);
 const lengths = started.map(l => {
  const back = l.endedAt ? easternDay(l.endedAt) : today;
  return Math.max(1, Math.round((Date.parse(`${back}T12:00:00Z`) - Date.parse(`${l.firstDay}T12:00:00Z`)) / 86_400_000));
 });
 const nextBack = away.map(l => l.backOn).sort()[0] ?? null;
 const people = {
  hires: pair(cur.hires, prev?.hires), rehires: pair(cur.rehires, prev?.rehires), promotions: pair(cur.promotions, prev?.promotions), left: pair(cur.left, prev?.left),
  turnover: pair(cur.turnover, prev?.turnover), averageWorking: cur.average, working: pair(workingNow, workingBefore), unit, monthly,
  ...(lead ? {} : { tenure, unknownStart, reasons: [...reasons.values()], notCategorised }), mcs: lead ? undefined : mcs,
 };
 const driversPart = {
  histogram, dispatchers: nowDispatchers.length, average: nowDispatchers.length ? Math.round(totalDrivers / nowDispatchers.length * 10) / 10 : null,
  averagePrevious: beforeDispatchers.length ? Math.round(beforeCounts.reduce((sum, n) => sum + n, 0) / beforeDispatchers.length * 10) / 10 : null,
  withoutDrivers: pair(counts.filter(n => !n).length, compare ? beforeCounts.filter(n => !n).length : null), helpers,
  teams: [...teamRows.values()].sort((a, b) => a.teamId === null ? 1 : b.teamId === null ? -1 : a.name.localeCompare(b.name)),
  awayNow: away.length, nextBack, leaveMedian: median(lengths), leaves: LEAVE_BANDS.map(([key]) => ({ band: key, count: lengths.filter(n => band(LEAVE_BANDS, n) === key).length })),
 };
 if (lead) return { scope: 'TEAMS' as const, people, drivers: driversPart };
 // Hiring follows the invitations created in the period to today; decisions and approvals are those made in the period.
 const cohort = data.invitations.filter(i => inRange(i.createdAt, r));
 const funnel = { created: cohort.length, claimed: cohort.filter(i => i.consumedAt).length, sent: cohort.filter(i => i.submittedAt).length, approved: cohort.filter(i => i.approved).length };
 const decisions = data.decisions.filter(d => inRange(d.at, r));
 const weekly = list.map((b, index) => {
  const start = index === 0 ? r.start : list[index - 1].end;
  const inside = decisions.filter(d => d.at >= start && d.at < b.end);
  return { key: b.key, medianDays: median(inside.filter(d => d.sent).map(d => daysFrom(d.sent!, d.at))), decisions: inside.length };
 });
 // From approval to working, for the people who started working in the period, by who they are.
 const newHires = data.setups.filter(s => inRange(s.completedAt, r));
 const promotedDone = data.promotions.filter(p => p.completedAt && inRange(p.completedAt, r));
 const rehiredDone = data.returns.filter(x => x.kind === 'REHIRE' && (x.setupDone ? inRange(x.setupDone, r) : !!x.firstDay && x.firstDay >= r.from && x.firstDay <= r.to && x.firstDay <= today));
 const parts = (from: Date, firstTask: Date | null, done: Date) => ({ total: daysFrom(from, done), waiting: firstTask ? daysFrom(from, firstTask) : null, working: firstTask ? daysFrom(firstTask, done) : null });
 const summary = (rows: { total: number; waiting: number | null; working: number | null }[]) => ({ people: rows.length, median: median(rows.map(x => x.total)),
  waiting: median(rows.filter(x => x.waiting !== null).map(x => x.waiting!)), working: median(rows.filter(x => x.working !== null).map(x => x.working!)) });
 const toWorking = [
  { kind: 'NEW_HIRE', ...summary(newHires.map(s => parts(s.approvedAt, s.firstTask, s.completedAt))) },
  { kind: 'PROMOTED', ...summary(promotedDone.map(p => parts(p.decidedAt, p.firstTask, p.completedAt!))) },
  { kind: 'REHIRED', ...summary(rehiredDone.map(x => x.setupDone ? { total: daysFrom(x.createdAt, x.setupDone), waiting: null, working: null } : { total: Math.max(0, daysFrom(x.createdAt, new Date(`${x.firstDay}T12:00:00Z`))), waiting: null, working: null })) },
 ];
 const hiring = {
  approved: pair(cur.hires, prev?.hires), decisionDays: pair(cur.decisionDays, prev?.decisionDays), changesShare: pair(cur.changesShare, prev?.changesShare), toWorking: pair(cur.toWorking, prev?.toWorking),
  funnel: { ...funnel, fromEarlier: Math.max(0, cur.hires - funnel.approved) },
  decisions: { total: decisions.length, approved: decisions.filter(d => d.type === 'APPROVE').length, changes: decisions.filter(d => d.type === 'REQUEST_CHANGES').length,
   cameBack: decisions.filter(d => d.type === 'REQUEST_CHANGES' && d.cameBack).length, rejected: decisions.filter(d => d.type === 'REJECT').length },
  weekly, unit, toWorkingKinds: toWorking,
 };
 return { scope: 'ALL' as const, hiring, people, drivers: driversPart, starting: starting(data) };
}
