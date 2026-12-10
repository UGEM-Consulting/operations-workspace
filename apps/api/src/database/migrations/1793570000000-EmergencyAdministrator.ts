import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 67 (decided Dec 9, 2026): the emergency administrator, a second administrator account never used day to day.
// - users."emergency": marks it, so pickers and alerts skip it (never a responsible manager, hand-over target or invitation's
//   manager; no IT alerts as an administrator) and the Security page shows its last sign-in;
// - notification kind EMERGENCY_SIGN_IN: each of its sign-ins alerts the other active administrators by Telegram.
// The rollback refuses while an account is marked or any such alert exists.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT','INSURANCE_EXPIRING','IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM'`;
export class EmergencyAdministrator1793570000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE users ADD COLUMN emergency boolean NOT NULL DEFAULT false`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'EMERGENCY_SIGN_IN'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM users WHERE emergency) OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind = 'EMERGENCY_SIGN_IN') AS found`);
  if (found.found) throw new Error('Refusing to roll back while an emergency administrator is marked or its sign-in alerts exist.');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`ALTER TABLE users DROP COLUMN emergency`);
 }
}
