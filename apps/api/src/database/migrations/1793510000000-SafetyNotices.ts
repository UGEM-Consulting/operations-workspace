import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 59 (approved Dec 8, 2026): Safety roles get the bell. portal_notifications."driverId" names the driver a Safety notice
// is about, for five kinds: DRIVER_APPLICATION_SENT (to the driver's Safety lead), DRIVER_RENEWAL_SENT (a renewal scan to check),
// ACKNOWLEDGEMENT_SIGNED (the driver or the truck owner signed), DRIVER_DISPATCH_CHANGED (Dispatch changed their dispatcher or
// truck: the truck's Telegram group needs updating) and DRIVER_LEFT_GROUP (the driver left: remove them from it); all but the first
// to the driver's Safety Manager, else every Safety Director, never to whoever did it.
// The notice holds the kind and the driver only. Additive: an older API never reads these rows (its list joins only IT records).
// telegram_group_changes gains "memberId" (the driver's dispatcher when the change was asked for, so a truck-only change still
// says whose dispatcher moves with them) and "noTruck" (the change left the driver with no truck: they leave the old group
// and join none); both only guide the group card, so the rollback drops them. Its rollback refuses while any Safety notice exists.
const PORTAL_KINDS = `'IT_ONBOARDING_COMPLETED','IT_REMOVAL_COMPLETED','IT_SUSPEND_COMPLETED','IT_RESTORE_COMPLETED','IT_ACCOUNT_COMPLETED','IT_SEAT_DONE'`;
const SAFETY_KINDS = `'DRIVER_APPLICATION_SENT','DRIVER_RENEWAL_SENT','ACKNOWLEDGEMENT_SIGNED','DRIVER_DISPATCH_CHANGED','DRIVER_LEFT_GROUP'`;
export class SafetyNotices1793510000000 implements MigrationInterface {
 name = 'SafetyNotices1793510000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE portal_notifications ADD COLUMN "driverId" uuid NULL REFERENCES drivers(id) ON DELETE CASCADE,
   DROP CONSTRAINT portal_notifications_subject_check, ADD CONSTRAINT portal_notifications_subject_check CHECK (num_nonnulls("requestId", "removalId", "leaveRequestId", "accountRequestId", "seatRequestId", "driverId") = 1),
   DROP CONSTRAINT portal_notifications_kind_check, ADD CONSTRAINT portal_notifications_kind_check CHECK (kind IN (${PORTAL_KINDS},${SAFETY_KINDS}))`);
  await q.query(`ALTER TABLE telegram_group_changes ADD COLUMN "memberId" uuid NULL REFERENCES dispatch_members(id) ON DELETE SET NULL, ADD COLUMN "noTruck" boolean NOT NULL DEFAULT false`);
  await q.query(`CREATE INDEX "IDX_portal_notifications_driver" ON portal_notifications ("driverId") WHERE "driverId" IS NOT NULL`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS(SELECT 1 FROM portal_notifications WHERE "driverId" IS NOT NULL) AS found`) as { found: boolean }[];
  if (row.found) throw new Error('Refusing to roll back: Safety notices exist.');
  await q.query(`DROP INDEX "IDX_portal_notifications_driver"`);
  await q.query(`ALTER TABLE telegram_group_changes DROP COLUMN "noTruck", DROP COLUMN "memberId"`);
  await q.query(`ALTER TABLE portal_notifications DROP CONSTRAINT portal_notifications_kind_check, DROP CONSTRAINT portal_notifications_subject_check, DROP COLUMN "driverId",
   ADD CONSTRAINT portal_notifications_subject_check CHECK (num_nonnulls("requestId", "removalId", "leaveRequestId", "accountRequestId", "seatRequestId") = 1),
   ADD CONSTRAINT portal_notifications_kind_check CHECK (kind IN (${PORTAL_KINDS}))`);
 }
}
