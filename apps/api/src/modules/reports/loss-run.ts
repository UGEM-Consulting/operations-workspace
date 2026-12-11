import type { DataSource } from 'typeorm';
import { OPEN_CLAIM_STATUSES } from '../insurance/insurance.dto';

const PAYERS = ['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'] as const;
const money = (value: string | number | null) => Math.round(Number(value ?? 0) * 100) / 100;
export interface LossRunQuery { mcId?: string; from?: string; to?: string; kind?: string }

/**
 * Section 56, C: the loss run, a second part of Reports › Insurance (the claims manager, the GM and administrators). Claims per MC
 * and policy year, as recorded here, for checking against the insurer's own loss run and for renewals. Reporting only: paid is what
 * each claim records (the workspace moves no money), the reserve is the insurer's as last recorded, and only open claims count
 * toward open reserves. The year is one of the MC's policy periods; a claim with a policy counts in its policy's period, a claim
 * without one in one period its day (else the day it was opened) falls in: when the MC's policies overlap (auto from January, cargo
 * from July), the period of a policy of the claim's kind first, then the latest to start, so it is never counted in two years.
 * No names, notes or contacts.
 */
export async function lossRun(db: DataSource, query: LossRunQuery) {
 const mcs: { id: string; name: string }[] = await db.query(`SELECT m.id, m.name FROM mcs m WHERE EXISTS(SELECT 1 FROM insurance_policies p WHERE p."mcId" = m.id)
  OR EXISTS(SELECT 1 FROM claims c WHERE c."mcId" = m.id) ORDER BY lower(m.name)`);
 const mcId = query.mcId && mcs.some(mc => mc.id === query.mcId) ? query.mcId : mcs[0]?.id ?? null;
 if (!mcId) return { mcs, mcId: null, periods: [], period: null, kind: query.kind ?? null, items: [], totals: null };
 const periods: { from: string; to: string }[] = await db.query(`SELECT DISTINCT to_char("effectiveOn", 'YYYY-MM-DD') AS "from", to_char("expiresOn", 'YYYY-MM-DD') AS "to"
  FROM insurance_policies WHERE "mcId" = $1 ORDER BY 1 DESC`, [mcId]);
 // Two years may start on the same day (one to January, one to July): the last day tells them apart; without it, the first that starts then.
 const period = periods.find(item => item.from === query.from && (!query.to || item.to === query.to)) ?? periods[0] ?? null;
 if (!period) return { mcs, mcId, periods, period: null, kind: query.kind ?? null, items: [], totals: null };
 const rows: { id: string; number: number; kind: string; occurredOn: string | null; status: string; reserveAmount: number | null; payer: string | null; paid: string | null }[] = await db.query(`
  SELECT c.id, c.number, c.kind, to_char(c."occurredOn", 'YYYY-MM-DD') AS "occurredOn", c.status, c."reserveAmount"::float AS "reserveAmount", p.payer, p.paid
  FROM claims c LEFT JOIN insurance_policies pol ON pol.id = c."policyId"
  CROSS JOIN LATERAL (SELECT coalesce(c."occurredOn", (c."createdAt" AT TIME ZONE 'America/New_York')::date) AS day) d
  LEFT JOIN LATERAL (SELECT q."effectiveOn", q."expiresOn" FROM insurance_policies q
   WHERE pol.id IS NULL AND q."mcId" = c."mcId" AND d.day >= q."effectiveOn" AND d.day < q."expiresOn"
   ORDER BY (q.kind::text = CASE c.kind::text WHEN 'OWN_EQUIPMENT' THEN 'PHYSICAL_DAMAGE' ELSE c.kind::text END) DESC, q."effectiveOn" DESC, q."expiresOn" DESC LIMIT 1) home ON true
  LEFT JOIN (SELECT "claimId", payer, sum(amount) AS paid FROM claim_payments WHERE "removedAt" IS NULL GROUP BY "claimId", payer) p ON p."claimId" = c.id
  WHERE c."mcId" = $1 AND ($4::text IS NULL OR c.kind = $4)
   AND CASE WHEN pol.id IS NOT NULL THEN pol."effectiveOn" = $2::date AND pol."expiresOn" = $3::date
    ELSE home."effectiveOn" = $2::date AND home."expiresOn" = $3::date END
  ORDER BY c."occurredOn" DESC NULLS LAST, c.number DESC`, [mcId, period.from, period.to, query.kind || null]);
 const byClaim = new Map<string, { id: string; number: string; kind: string; occurredOn: string | null; status: string; open: boolean; reserve: number | null; paid: Record<string, number> }>();
 for (const row of rows) {
  const open = OPEN_CLAIM_STATUSES.includes(row.status as never);
  const item = byClaim.get(row.id) ?? { id: row.id, number: `C-${String(row.number).padStart(4, '0')}`, kind: row.kind, occurredOn: row.occurredOn, status: row.status, open,
   reserve: open && row.reserveAmount !== null ? money(row.reserveAmount) : null, paid: Object.fromEntries(PAYERS.map(payer => [payer, 0])) };
  if (row.payer) item.paid[row.payer] = money(row.paid);
  byClaim.set(row.id, item);
 }
 const items = [...byClaim.values()];
 const sum = (pick: (item: typeof items[number]) => number) => money(items.reduce((total, item) => total + pick(item), 0));
 const totals = { claims: items.length, open: items.filter(item => item.open).length, closed: items.filter(item => !item.open).length,
  paid: Object.fromEntries(PAYERS.map(payer => [payer, sum(item => item.paid[payer])])), openReserves: sum(item => item.reserve ?? 0) };
 return { mcs, mcId, periods, period, kind: query.kind ?? null, items, totals };
}
