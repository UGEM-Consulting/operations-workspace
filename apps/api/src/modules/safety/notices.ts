import type { EntityManager } from 'typeorm';
import { SAFETY_LEADERS_SQL } from '../users/user.entity';

/**
 * Safety's bell (section 59, approved Dec 8, 2026): one portal notice per recipient about something another person did that
 * Safety waits on. Written in the causing transaction; it names the driver and the kind only. No Telegram or email is sent.
 * DRIVER_LEFT_GROUP: the driver left, so they and their dispatcher leave the truck's Telegram group.
 * - DRIVER_APPLICATION_SENT goes to the driver's Safety lead (who screens), else every active Safety Director and GM.
 * - The others go to the driver's Safety Manager (an active SAFETY_STAFF), else every active Safety Director and GM.
 * `exceptId` leaves out whoever did it themselves.
 */
export type SafetyNoticeKind = 'DRIVER_APPLICATION_SENT' | 'DRIVER_RENEWAL_SENT' | 'ACKNOWLEDGEMENT_SIGNED' | 'DRIVER_DISPATCH_CHANGED' | 'DRIVER_LEFT_GROUP';
export async function notifySafety(em: EntityManager, driverId: string, kind: SafetyNoticeKind, exceptId: string | null = null) {
 const contact = kind === 'DRIVER_APPLICATION_SENT'
  ? `SELECT u.id FROM drivers d JOIN users u ON u.id = d."safetyLeadId" WHERE d.id = $1 AND u.status = 'ACTIVE' AND u.role IN ('SAFETY_LEAD','SAFETY_MANAGER')`
  : `SELECT u.id FROM driver_owners o JOIN users u ON u.id = o."ownerId" WHERE o."driverId" = $1 AND o."endedAt" IS NULL AND u.status = 'ACTIVE' AND u.role = 'SAFETY_STAFF'`;
 await em.query(`WITH contact AS (${contact})
  INSERT INTO portal_notifications ("recipientId", "driverId", kind)
  SELECT u.id, $1, $2 FROM users u WHERE (u.id IN (SELECT id FROM contact) OR (NOT EXISTS(SELECT 1 FROM contact) AND u.role::text IN ${SAFETY_LEADERS_SQL} AND u.status = 'ACTIVE'))
   AND u.id IS DISTINCT FROM $3::uuid`, [driverId, kind, exceptId]);
}
