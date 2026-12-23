import type { DataSource, EntityManager } from 'typeorm';

/**
 * The IT work that explains a difference on Compared with Google and Compared with RingCentral, for each dispatch member.
 * removing: an open removal due (or to do now); removed: a finished one, not reversed. pending: the steps an open setup (new
 * hire, rehire, restore, support) hasn't completed yet: it explains a difference only while its own step is among them (a
 * support's equipment-only setup explains nothing).
 */
export interface OpenWork { memberId: string; removalId: string | null; removing: boolean; removed: boolean; setupId: string | null; pending: string[] }
/** Each leaver's last day (US Eastern, YYYY-MM-DD), for those whose last day is known: an unknown one is never shown as a date. */
export async function leftDays(db: DataSource | EntityManager): Promise<Map<string, string>> {
  const rows: { id: string; day: string }[] = await db.query(`SELECT d.id, to_char(d."leftAt" AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS day FROM dispatch_members d
    WHERE d.status = 'LEFT' AND NOT EXISTS(SELECT 1 FROM existing_member_records e WHERE e."memberId" = d.id AND NOT e."leftDateKnown")`);
  return new Map(rows.map(row => [row.id, row.day]));
}
export async function openItWork(db: DataSource | EntityManager): Promise<Map<string, OpenWork>> {
  const setup = `(r."memberId" = d.id OR (r."memberId" IS NULL AND r."applicationId" = d."applicationId")) AND r."cancelledAt" IS NULL AND r."completedAt" IS NULL`;
  const rows: OpenWork[] = await db.query(`SELECT d.id AS "memberId",
    (SELECT x.id FROM it_removal_requests x WHERE x."memberId" = d.id AND x."cancelledAt" IS NULL AND x."completedAt" IS NULL LIMIT 1) AS "removalId",
    EXISTS(SELECT 1 FROM it_removal_requests x WHERE x."memberId" = d.id AND x."cancelledAt" IS NULL AND x."completedAt" IS NULL
      AND (x."removeNowAt" IS NOT NULL OR x."dueOn" <= (now() AT TIME ZONE 'America/New_York')::date)) AS removing,
    EXISTS(SELECT 1 FROM it_removal_requests x WHERE x."memberId" = d.id AND x."completedAt" IS NOT NULL AND x."cancelledAt" IS NULL AND x."reversedAt" IS NULL) AS removed,
    (SELECT r.id FROM it_onboarding_requests r WHERE ${setup} LIMIT 1) AS "setupId",
    ARRAY(SELECT DISTINCT t.key::text FROM it_onboarding_requests r JOIN it_onboarding_tasks t ON t."requestId" = r.id AND t.status <> 'COMPLETED' WHERE ${setup}) AS pending
    FROM dispatch_members d`);
  return new Map(rows.map(row => [row.memberId, row]));
}
