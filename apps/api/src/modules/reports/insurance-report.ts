import type { DataSource } from 'typeorm';
import { addDays, dayInRange, daysFrom, easternDay, inRange, median, pair, type Range } from './period';
import { OPEN_CLAIM_STATUSES } from '../insurance/insurance.dto';

/**
 * Section 62: the Insurance tab, for the claims roles. Money is what the workspace records, never moved. Claims "in the period"
 * are those that happened in it (the day of the incident, else the day the claim was opened). Open now means Open or Filed;
 * open on an earlier day means opened by then and not yet settled, closed or dismissed (claim_events STATUS).
 */
interface ClaimRow { id: string; kind: string; mcId: string | null; occurredOn: string | null; createdAt: Date; status: string; amountClaimed: string | null;
 chargeDecision: string; chargeAmount: string | null; chargeDecidedAt: Date | null; driverKey: string | null; lastChangeAt: Date; settledAt: Date | null }
interface StatusRow { claimId: string; at: Date; to: string; from?: string | null }
interface PaymentRow { claimId: string; payer: string; amount: string }
interface ExpiryRow { what: 'COI' | 'POLICY'; expiresOn: string }
export interface InsuranceData { claims: ClaimRow[]; statuses: StatusRow[]; payments: PaymentRow[]; expiries: ExpiryRow[]; mcs: { id: string; name: string }[] }

export async function loadInsurance(db: DataSource): Promise<InsuranceData> {
 const [claims, statuses, payments, expiries, mcs] = await Promise.all([
  db.query(`SELECT c.id, c.kind, c."mcId", c."occurredOn"::text AS "occurredOn", c."createdAt", c.status, c."amountClaimed", c."chargeDecision", c."chargeAmount", c."chargeDecidedAt", c."lastChangeAt",
    -- The driver's name (as typed, else from their Safety record), so a linked and an unlinked claim of one driver meet.
    NULLIF(lower(regexp_replace(btrim(COALESCE(c."driverName", (SELECT x."firstName" || ' ' || x."lastName" FROM drivers x WHERE x.id = c."driverId"))), '\\s+', '', 'g')), '') AS "driverKey",
    (SELECT min(e."createdAt") FROM claim_events e WHERE e."claimId" = c.id AND e.event = 'STATUS' AND e.metadata->>'to' = 'SETTLED') AS "settledAt"
   FROM claims c`),
  db.query(`SELECT "claimId", "createdAt" AS at, metadata->>'to' AS to, metadata->>'from' AS "from" FROM claim_events WHERE event = 'STATUS' ORDER BY "createdAt"`),
  db.query(`SELECT "claimId", payer, amount FROM claim_payments WHERE "removedAt" IS NULL`),
  db.query(`SELECT 'COI' AS what, d."expiresOn"::text AS "expiresOn" FROM mc_documents d JOIN mcs m ON m.id = d."mcId" AND m."archivedAt" IS NULL WHERE d.kind = 'COI' AND d."replacedAt" IS NULL AND d."expiresOn" IS NOT NULL
   UNION ALL SELECT 'POLICY', p."expiresOn"::text FROM insurance_policies p JOIN mcs m ON m.id = p."mcId" AND m."archivedAt" IS NULL WHERE p."archivedAt" IS NULL`),
  db.query(`SELECT id, name FROM mcs`),
 ]);
 return { claims, statuses, payments, expiries, mcs };
}

const PAYERS = ['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'] as const;
const AGES: [string, number][] = [['UNDER_30_DAYS', 30], ['30_TO_60_DAYS', 60], ['60_TO_90_DAYS', 90], ['OVER_90_DAYS', Infinity]];
const OPEN: readonly string[] = OPEN_CLAIM_STATUSES, STALE_DAYS = 30, EXPIRING_DAYS = 30;
const money = (value: string | number | null) => Math.round(Number(value ?? 0) * 100) / 100;

export function insuranceReport(data: InsuranceData, r: Range, compare: Range | null) {
 const now = new Date(), today = easternDay(now);
 const dayOf = (c: ClaimRow) => c.occurredOn ?? easternDay(c.createdAt);
 // Open on a day: opened by then, and its latest status change before then (if any) left it Open or Filed.
 const history = new Map<string, StatusRow[]>();
 for (const s of data.statuses) { const list = history.get(s.claimId); if (list) list.push(s); else history.set(s.claimId, [s]); }
 const openAt = (at: Date) => data.claims.filter(c => {
  if (c.createdAt >= at) return false;
  // Before its first status change a claim had that change's from (one brought in from the spreadsheet as Settled, then reopened,
  // was closed before); with no history it has always had its status now.
  const changes = history.get(c.id) ?? [], last = changes.filter(s => s.at < at).at(-1);
  if (last) return OPEN.includes(last.to);
  return OPEN.includes(changes[0]?.from ?? c.status);
 }).length;
 const open = data.claims.filter(c => OPEN.includes(c.status));
 const stale = (c: ClaimRow) => daysFrom(c.lastChangeAt, now) >= STALE_DAYS;
 const ages = AGES.map(([band]) => ({ band, count: 0, stale: 0 }));
 for (const c of open) {
  const age = daysFrom(c.createdAt, now), row = ages[AGES.findIndex(([, limit]) => age < limit)];
  row.count += 1; if (stale(c)) row.stale += 1;
 }
 // Who paid, against what was claimed, for the claims that happened in the period: by MC and by kind.
 const inPeriod = data.claims.filter(c => dayInRange(dayOf(c), r)), ids = new Set(inPeriod.map(c => c.id));
 const paidBy = new Map<string, Record<string, number>>();
 for (const p of data.payments) if (ids.has(p.claimId)) {
  const row = paidBy.get(p.claimId) ?? {}; row[p.payer] = money((row[p.payer] ?? 0) + money(p.amount)); paidBy.set(p.claimId, row);
 }
 const group = (key: (c: ClaimRow) => string | null) => {
  const rows = new Map<string, { key: string | null; claimed: number; paid: Record<string, number>; claims: number }>();
  for (const c of inPeriod) {
   const k = key(c) ?? 'NONE', row = rows.get(k) ?? { key: key(c), claimed: 0, paid: Object.fromEntries(PAYERS.map(payer => [payer, 0])), claims: 0 };
   row.claims += 1; row.claimed = money(row.claimed + money(c.amountClaimed));
   for (const payer of PAYERS) row.paid[payer] = money(row.paid[payer] + (paidBy.get(c.id)?.[payer] ?? 0));
   rows.set(k, row);
  }
  return [...rows.values()].map(row => ({ ...row, total: money(PAYERS.reduce((sum, payer) => sum + row.paid[payer], 0)) })).sort((a, b) => b.claimed - a.claimed);
 };
 const mcNames = new Map(data.mcs.map(mc => [mc.id, mc.name]));
 const byMc = group(c => c.mcId).map(row => ({ ...row, name: row.key ? mcNames.get(row.key) ?? 'MC' : 'No MC' }));
 const byKind = group(c => c.kind);
 const settled = (range: Range) => median(data.claims.filter(c => inRange(c.settledAt, range)).map(c => daysFrom(c.createdAt, c.settledAt!)));
 const settledCount = data.claims.filter(c => inRange(c.settledAt, r)).length;
 // Drivers with two or more claims that happened in the last 12 months (a count only: no list of who).
 const yearAgo = addDays(today, -365), perDriver = new Map<string, number>();
 for (const c of data.claims) if (c.driverKey && dayOf(c) >= yearAgo && c.status !== 'DISMISSED') perDriver.set(c.driverKey, (perDriver.get(c.driverKey) ?? 0) + 1);
 const charges = (range: Range) => data.claims.filter(c => c.chargeDecision === 'CHARGE' && inRange(c.chargeDecidedAt, range));
 const year = data.claims.filter(c => c.chargeDecision === 'CHARGE' && c.chargeDecidedAt && easternDay(c.chargeDecidedAt).slice(0, 4) === today.slice(0, 4));
 const limit = addDays(today, EXPIRING_DAYS);
 const expiry = (what: 'COI' | 'POLICY') => ({ expiring: data.expiries.filter(x => x.what === what && x.expiresOn >= today && x.expiresOn <= limit).length, expired: data.expiries.filter(x => x.what === what && x.expiresOn < today).length });
 const totals = { claimed: money(inPeriod.reduce((sum, c) => sum + money(c.amountClaimed), 0)), paid: money(byMc.reduce((sum, row) => sum + row.total, 0)) };
 return {
  open: pair(open.length, compare ? openAt(compare.end) : null), oldestDays: open.length ? Math.floor(Math.max(...open.map(c => daysFrom(c.createdAt, now)))) : null,
  stale: open.filter(stale).length, ages, byMc, byKind, totals,
  settleDays: pair(settled(r), compare ? settled(compare) : null), settled: settledCount,
  repeatDrivers: [...perDriver.values()].filter(n => n >= 2).length,
  charges: { amount: money(charges(r).reduce((sum, c) => sum + money(c.chargeAmount), 0)), claims: charges(r).length, previous: compare ? money(charges(compare).reduce((sum, c) => sum + money(c.chargeAmount), 0)) : null,
   year: money(year.reduce((sum, c) => sum + money(c.chargeAmount), 0)) },
  expiring: { coi: expiry('COI'), policies: expiry('POLICY') },
 };
}
