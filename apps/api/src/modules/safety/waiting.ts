import type { EntityManager } from 'typeorm';
import { Role, User } from '../users/user.entity';
import { DECIDERS } from './driver-records';
import { earliestFinalRejection, type DriverStatus } from './safety.entity';
import { usDay } from './screening-rules';

/**
 * The drivers waiting for this person, the one rule for the sidebar's Drivers count and Safety › Drivers' Waiting for you
 * tab, so the count always has a list. Deciders (the Safety Director, administrators and the GM): drivers awaiting a
 * decision, pre-adverse drivers whose waiting period is over, and approved drivers with a failed clearance result (a drug
 * test, the Clearinghouse or E-Verify). Every decider may see test results (safety/results.ts), so counting a failed result
 * reveals nothing. A Safety lead: the drivers they lead that are in screening. Anyone else: null (no count, no tab).
 */
export async function waitingDriverIds(db: Pick<EntityManager, 'query'>, user: User): Promise<string[] | null> {
 if (DECIDERS.includes(user.role)) {
  const rows: { id: string; status: DriverStatus; notice: string | null }[] = await db.query(`SELECT d.id, d.status, (SELECT to_char(r."noticeSentOn", 'YYYY-MM-DD') FROM driver_reviews r
   WHERE r."driverId" = d.id AND r.action = 'PRE_ADVERSE' ORDER BY r."createdAt" DESC LIMIT 1) AS notice FROM drivers d WHERE d.status IN ('AWAITING_DECISION','PRE_ADVERSE')
    OR (d.status = 'APPROVED' AND EXISTS(SELECT 1 FROM driver_clearance_items c WHERE c."driverId" = d.id AND c.status = 'BLOCKED' AND c.result IS NOT NULL))`);
  const today = usDay('earliest');
  return rows.filter(row => row.status !== 'PRE_ADVERSE' || (row.notice !== null && earliestFinalRejection(row.notice) <= today)).map(row => row.id);
 }
 if (user.role !== Role.SAFETY_LEAD) return null;
 const rows: { id: string }[] = await db.query(`SELECT id FROM drivers WHERE status = 'SCREENING' AND "safetyLeadId" = $1`, [user.id]);
 return rows.map(row => row.id);
}
