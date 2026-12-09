import type { DataSource } from 'typeorm';
import { onHoldSql, onHoldWithoutTestsSql } from '../safety/holds';
import { addDays, buckets, dayInRange, daysFrom, easternDay, inRange, median, pair, share, type Range } from './period';

/**
 * Section 62: the Safety tab. The Safety Director, the GM and administrators see every driver; a Safety Manager the drivers
 * they're Safety Manager for now; a Safety lead the drivers they take as leads and screen. Drug and alcohol tests show as totals
 * only to people allowed to see results (safety/results.ts): everyone with every driver here is a CLEARER, and a Safety Manager
 * sees their own drivers' results; a Safety lead gets none (null: Restricted). Drivers added from a paper file are left out of
 * how long clearing took, since they were added as cleared.
 */
export type SafetyScope = { kind: 'ALL' } | { kind: 'OWN'; userId: string } | { kind: 'LEAD'; userId: string };
interface DriverRow { id: string; status: string; createdAt: Date; clearedAt: Date | null; safetyLeadId: string | null; ownerId: string | null; fromPaper: boolean;
 approvedAt: Date | null; sentAt: Date | null; stepSince: Date; onHold: boolean; onHoldWithoutTests: boolean; waiting: string | null }
interface DocumentRow { driverId: string; kind: string; expiresOn: string }
interface IncidentRow { driverId: string; kind: string; occurredOn: string; preventable: string | null; outOfService: boolean | null }
interface TestRow { driverId: string; testedOn: string; result: string }
export interface SafetyData { drivers: DriverRow[]; documents: DocumentRow[]; incidents: IncidentRow[]; tests: TestRow[] }

// When each step began: the newest event that moves a driver to their current step, else when they were added.
/** When a driver reached the step they're at: the latest event that moved them, else when they were added. Safety › Drivers reads it too. */
export const stepSinceSql = (d: string) => `COALESCE((SELECT max(e."createdAt") FROM driver_events e WHERE e."driverId" = ${d}.id AND e.event IN (${STEP_EVENTS})), ${d}."createdAt")`;
const STEP_EVENTS = `'CREATED','REOPENED','LINK_SENT','APPLICATION_SUBMITTED','CORRECTIONS_REQUESTED','SENT_FOR_DECISION','MORE_INFO_REQUESTED','APPROVED','PRE_ADVERSE_RECORDED','CLEARED'`;
// What clearance most often waits on, for the hover on the clearance step: the first item started and not done, in checklist order.
// The drug test and Clearinghouse are left out: a blocked one could tell someone who may not see results how a test came out.
const CLEARANCE_ORDER = `'PREVIOUS_EMPLOYERS','MEDICAL_REGISTRY','ROAD_TEST','E_VERIFY'`;

export async function loadSafety(db: DataSource): Promise<SafetyData> {
 const [drivers, documents, incidents, tests] = await Promise.all([
  db.query(`SELECT d.id, d.status, d."createdAt", d."clearedAt", d."safetyLeadId", w."ownerId",
    EXISTS(SELECT 1 FROM existing_driver_records x WHERE x."driverId" = d.id) AS "fromPaper",
    (SELECT min(r."createdAt") FROM driver_reviews r WHERE r."driverId" = d.id AND r."newStatus" = 'APPROVED') AS "approvedAt",
    (SELECT min(e."createdAt") FROM driver_events e WHERE e."driverId" = d.id AND e.event = 'SENT_FOR_DECISION') AS "sentAt",
    ${stepSinceSql('d')} AS "stepSince",
    (d.status = 'CLEARED' AND ${onHoldSql('d')}) AS "onHold", (d.status = 'CLEARED' AND ${onHoldWithoutTestsSql('d')}) AS "onHoldWithoutTests",
    CASE WHEN d.status = 'APPROVED' THEN (SELECT k.key FROM unnest(ARRAY[${CLEARANCE_ORDER}]) WITH ORDINALITY k(key, n)
     WHERE EXISTS(SELECT 1 FROM driver_clearance_items c WHERE c."driverId" = d.id AND c.key = k.key AND c.status IN ('IN_PROGRESS','BLOCKED')) ORDER BY k.n LIMIT 1) END AS waiting
   FROM drivers d LEFT JOIN driver_owners w ON w."driverId" = d.id AND w."endedAt" IS NULL`),
  // The same documents Expiring documents lists: each driver's latest checked license, medical card and work authorization
  // (never a US passport or green card) and current owner-operator papers, for approved and cleared drivers.
  db.query(`SELECT e."driverId", e.kind, e."expiresOn" FROM (
    (SELECT DISTINCT ON (d."driverId", d.kind) d."driverId", d.kind, to_char(d."expiresOn", 'YYYY-MM-DD') AS "expiresOn", d.subtype
     FROM driver_documents d WHERE d."verifiedAt" IS NOT NULL AND d.kind <> 'RETURN_TO_DUTY' ORDER BY d."driverId", d.kind, d."createdAt" DESC)
    UNION ALL
    SELECT o."driverId", 'OWNER', to_char(o."expiresOn", 'YYYY-MM-DD'), NULL FROM driver_owner_documents o JOIN driver_trucks t ON t.id = o."truckId"
     WHERE o."replacedAt" IS NULL AND o."expiresOn" IS NOT NULL AND t."archivedAt" IS NULL
   ) e JOIN drivers x ON x.id = e."driverId" WHERE x.status IN ('APPROVED','CLEARED') AND e."expiresOn" IS NOT NULL AND (e.subtype IS NULL OR e.subtype NOT IN ('US_PASSPORT','GREEN_CARD'))`),
  db.query(`SELECT "driverId", kind, "occurredOn"::text AS "occurredOn", preventable, "outOfService" FROM driver_incidents WHERE "voidedAt" IS NULL`),
  db.query(`SELECT "driverId", "testedOn"::text AS "testedOn", result FROM driver_tests WHERE "voidedAt" IS NULL`),
 ]);
 return { drivers, documents, incidents, tests };
}

const STEPS: { key: string; statuses: string[] }[] = [
 { key: 'LEAD', statuses: ['LEAD'] }, { key: 'APPLYING', statuses: ['APPLYING'] }, { key: 'SCREENING', statuses: ['SCREENING'] },
 { key: 'DECISION', statuses: ['AWAITING_DECISION', 'PRE_ADVERSE'] }, { key: 'CLEARANCE', statuses: ['APPROVED'] }];
const STALLED_DAYS = 14, EXPIRING_DAYS = 30;

export function safetyReport(data: SafetyData, r: Range, compare: Range | null, scope: SafetyScope, reviewsDue: { driverId: string; dueOn: string }[], seesTests: boolean) {
 const now = new Date(), today = easternDay(now);
 const mine = (d: DriverRow) => scope.kind === 'ALL' || (scope.kind === 'OWN' ? d.ownerId === scope.userId : d.safetyLeadId === scope.userId);
 const drivers = data.drivers.filter(mine), ids = new Set(drivers.map(d => d.id));
 const pipeline = STEPS.map(step => {
  const here = drivers.filter(d => step.statuses.includes(d.status)), days = here.map(d => daysFrom(d.stepSince, now));
  const waiting = new Map<string, number>();
  for (const d of here) if (d.waiting) waiting.set(d.waiting, (waiting.get(d.waiting) ?? 0) + 1);
  return { step: step.key, count: here.length, medianDays: median(days), over14: days.filter(n => n > STALLED_DAYS).length, waitingOn: [...waiting].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count) };
 });
 const clearedIn = (range: Range) => drivers.filter(d => !d.fromPaper && inRange(d.clearedAt, range));
 const clearDays = (range: Range) => median(clearedIn(range).map(d => daysFrom(d.createdAt, d.clearedAt!)));
 const { unit, list } = buckets(r);
 const monthly = list.map((b, index) => {
  const part: Range = { from: b.from, to: b.to, start: index === 0 ? r.start : list[index - 1].end, end: b.end }, cleared = clearedIn(part);
  return { key: b.key, cleared: cleared.length, medianDays: median(cleared.map(d => daysFrom(d.createdAt, d.clearedAt!))),
   toApproved: median(cleared.filter(d => d.approvedAt).map(d => daysFrom(d.createdAt, d.approvedAt!))), toCleared: median(cleared.filter(d => d.approvedAt).map(d => daysFrom(d.approvedAt!, d.clearedAt!))) };
 });
 // Documents today: up to date means not expired and not expiring within 30 days.
 const limit = addDays(today, EXPIRING_DAYS), documents = data.documents.filter(x => ids.has(x.driverId));
 const kinds = ['LICENSE', 'MEDICAL_CARD', 'WORK_AUTHORIZATION', 'OWNER'];
 const state = (x: DocumentRow) => x.expiresOn < today ? 'expired' : x.expiresOn <= limit ? 'expiring' : 'upToDate';
 const byKind = kinds.map(kind => { const rows = documents.filter(x => x.kind === kind); return { kind, upToDate: rows.filter(x => state(x) === 'upToDate').length, expiring: rows.filter(x => state(x) === 'expiring').length, expired: rows.filter(x => state(x) === 'expired').length }; });
 const totals = byKind.reduce((sum, row) => ({ upToDate: sum.upToDate + row.upToDate, expiring: sum.expiring + row.expiring, expired: sum.expired + row.expired }), { upToDate: 0, expiring: 0, expired: 0 });
 const incidents = data.incidents.filter(x => ids.has(x.driverId));
 const incidentMonths = list.map(b => {
  const rows = incidents.filter(x => x.occurredOn >= b.from && x.occurredOn <= b.to);
  return { key: b.key, preventable: rows.filter(x => x.kind === 'ACCIDENT' && x.preventable === 'YES').length, outOfService: rows.filter(x => x.kind === 'INSPECTION' && x.outOfService).length, all: rows.length };
 });
 const tests = data.tests.filter(x => ids.has(x.driverId) && dayInRange(x.testedOn, r));
 const result = {
  scope: scope.kind, unit,
  cleared: pair(clearedIn(r).length, compare ? clearedIn(compare).length : null), clearDays: pair(clearDays(r), compare ? clearDays(compare) : null),
  pipeline, monthly,
  documents: { ...totals, total: totals.upToDate + totals.expiring + totals.expired, share: share(totals.upToDate, totals.upToDate + totals.expiring + totals.expired), byKind },
  reviewsOverdue: reviewsDue.filter(x => ids.has(x.driverId) && x.dueOn < today).length,
  // Someone who may not see test results counts holds without a failed or refused test, so a hold never reveals one (49 CFR 40.321).
  onHold: drivers.filter(d => seesTests ? d.onHold : d.onHoldWithoutTests).length,
  incidents: incidentMonths,
  // Totals only, and only for those who may see results; null shows as Restricted.
  tests: seesTests ? { recorded: tests.length, negative: tests.filter(x => x.result === 'NEGATIVE').length, notNegative: tests.filter(x => x.result === 'NOT_NEGATIVE').length,
   refused: tests.filter(x => x.result === 'REFUSED').length, cancelled: tests.filter(x => x.result === 'CANCELLED').length } : null,
 };
 if (scope.kind !== 'LEAD') return { ...result, lead: null };
 // A Safety lead: new leads, drivers sent for a decision, and how long from lead to decision.
 const sentIn = (range: Range) => drivers.filter(d => inRange(d.sentAt, range));
 const leadsIn = (range: Range) => drivers.filter(d => inRange(d.createdAt, range) && !d.fromPaper);
 return { ...result, lead: { newLeads: pair(leadsIn(r).length, compare ? leadsIn(compare).length : null), sent: pair(sentIn(r).length, compare ? sentIn(compare).length : null),
  toDecision: pair(median(sentIn(r).map(d => daysFrom(d.createdAt, d.sentAt!))), compare ? median(sentIn(compare).map(d => daysFrom(d.createdAt, d.sentAt!))) : null) } };
}
