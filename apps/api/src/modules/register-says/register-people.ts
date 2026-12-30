import type { DataSource } from 'typeorm';
import { leftDays, openItWork } from '../it/open-work';

/** Section 99, slice 6: someone the register names, as the window with their accounts shows them. Never a personal email or phone, a document or their history. */
export interface RegisterPerson { memberId: string; name: string; position: 'DISPATCHER' | 'SUPPORT' | 'UPDATER'; /** Where they work now; null for someone who left. */ company: string | null; status: string; leftOn: string | null; setupId: string | null; removalId: string | null }

/** A support's company is the one of the team or dispatcher they help, as Dispatch lists it. */
export async function readPeople(db: DataSource, ids: string[]): Promise<RegisterPerson[]> {
  if (!ids.length) return [];
  const [rows, lastDays, work] = await Promise.all([
    db.query(`SELECT d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS status, CASE WHEN d.position = 'SUPPORT' THEN d."supportType" ELSE d.position END AS position,
        CASE WHEN d.status <> 'LEFT' THEN m.name END AS company
      FROM dispatch_members d
      LEFT JOIN LATERAL (SELECT l."dispatcherId", l."teamId" FROM member_support_links l WHERE l."supportId" = d.id AND l."endedAt" IS NULL AND d.position = 'SUPPORT' LIMIT 1) s ON true
      LEFT JOIN teams t ON t.id = s."teamId"
      LEFT JOIN LATERAL (SELECT a."mcId" FROM member_assignments a WHERE a."memberId" = coalesce(s."dispatcherId", d.id) AND a."endedAt" IS NULL LIMIT 1) a ON true
      LEFT JOIN mcs m ON m.id = CASE WHEN t.id IS NOT NULL THEN t."mcId" ELSE a."mcId" END
      WHERE d.id = ANY($1) ORDER BY name, d.id`, [ids]) as Promise<Omit<RegisterPerson, 'leftOn' | 'setupId' | 'removalId'>[]>,
    leftDays(db), openItWork(db)]);
  return rows.map(row => ({ ...row, leftOn: lastDays.get(row.memberId) ?? null, setupId: work.get(row.memberId)?.setupId ?? null, removalId: work.get(row.memberId)?.removalId ?? null }));
}
