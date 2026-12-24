import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 92 slice 4 (docs/workflow/sheets/section-92-stolen-accounts.md): the alert kind ADMIN_CHANGED, a Telegram message to the
// everyday administrators whenever an administrator account is added or changed. Additive: an older API only never queues it. The
// kinds before it are those of HelpKeywords1793680000000. The rollback refuses while such an alert is recorded.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT','INSURANCE_EXPIRING','IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM','EMERGENCY_SIGN_IN','IT_HELP_WAITING','IT_HELP_URGENT','CLAIM_DUE','ACCIDENT_REPORTED','INCIDENT_ASKED','IT_HELP_POSSIBLE','IT_HELP_PASSWORD'`;
export class AdministratorChanged1793960000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'ADMIN_CHANGED'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM notification_deliveries WHERE kind = 'ADMIN_CHANGED') AS found`);
  if (found?.found) throw new Error('Refusing to roll back: alerts about a changed administrator account are recorded');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
 }
}
