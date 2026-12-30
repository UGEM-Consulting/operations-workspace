import type { DataSource, EntityManager } from 'typeorm';
import { phoneSqlOf } from '../onboarding/already-here';

/**
 * The extension recorded with each person's number, by member and number key: a setup's wins over the manager's record, being IT's own.
 * closed: also the one on an account at another company that is closed, after every other (the Accounts register still lists its number).
 */
export async function recordedExtensions(db: Pick<DataSource | EntityManager, 'query'>, { closed = false } = {}): Promise<Map<string, string>> {
  const rows = await db.query(`SELECT "memberId", key, extension FROM (
      SELECT e."memberId", ${phoneSqlOf('e."ringCentralNumber"')} AS key, e."ringCentralExtension" AS extension, 1 AS rank, e."updatedAt" AS at FROM existing_member_records e
      UNION ALL SELECT x."memberId", ${phoneSqlOf('x."ringCentralNumber"')}, x."ringCentralExtension", CASE WHEN x.status = 'CLOSED' THEN 0 ELSE 2 END, x."updatedAt" FROM member_company_accounts x WHERE x.status <> 'CLOSED' OR $1
      UNION ALL SELECT d.id, ${phoneSqlOf('r."assignedRingCentralPhoneNumber"')}, r."ringCentralExtension", 3, r."updatedAt" FROM it_onboarding_requests r
        JOIN dispatch_members d ON d.id = r."memberId" OR (r."memberId" IS NULL AND d."applicationId" = r."applicationId") WHERE r."cancelledAt" IS NULL
      ) o WHERE key IS NOT NULL AND extension IS NOT NULL ORDER BY rank, at`, [closed]) as { memberId: string; key: string; extension: string }[];
  // In the order of what counts most, last: a stronger record also takes the later place.
  const found = new Map<string, string>();
  for (const row of rows) { const id = `${row.memberId}:${row.key}`; found.delete(id); found.set(id, row.extension); }
  return found;
}
