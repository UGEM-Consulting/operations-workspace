import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 1b (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md).
// - The Telegram group purpose LOAD_RECOVERY, for groups and their link codes. A group with it can never have IT help (a CHECK).
// - Its three messages (LR_NEW, LR_DELIVERED, LR_NOT_DELIVERED) as kinds in notification_deliveries, for recovery managers while the
//   group can't get them. telegram_group_deliveries has no list of kinds.
// Additive: nothing makes a code or queues a message before slice 4. The kinds before these are those of AdministratorChanged1793960000000.
// The rollback refuses once a group, a link code, a saved alert route or a message of theirs exists.
const PURPOSES = `'IT','SAFETY','DISPATCH_MANAGERS','TEAM','ONBOARDING'`;
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT','INSURANCE_EXPIRING','IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM','EMERGENCY_SIGN_IN','IT_HELP_WAITING','IT_HELP_URGENT','CLAIM_DUE','ACCIDENT_REPORTED','INCIDENT_ASKED','IT_HELP_POSSIBLE','IT_HELP_PASSWORD','ADMIN_CHANGED'`;
const NEW_KINDS = `'LR_NEW','LR_DELIVERED','LR_NOT_DELIVERED'`;
export class LoadRecoveryGroup1794010000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  for (const table of ['telegram_groups', 'telegram_group_link_codes'])
   await q.query(`ALTER TABLE ${table} DROP CONSTRAINT "CHK_${table}_purpose", ADD CONSTRAINT "CHK_${table}_purpose" CHECK (purpose IN (${PURPOSES},'LOAD_RECOVERY'))`);
  await q.query(`ALTER TABLE telegram_groups ADD CONSTRAINT "CHK_telegram_groups_recovery_help" CHECK (purpose <> 'LOAD_RECOVERY' OR NOT "helpOn")`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},${NEW_KINDS}))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM telegram_groups WHERE purpose = 'LOAD_RECOVERY') OR EXISTS(SELECT 1 FROM telegram_group_link_codes WHERE purpose = 'LOAD_RECOVERY')
   OR EXISTS(SELECT 1 FROM telegram_alert_routes WHERE alert = 'LOAD_RECOVERY') OR EXISTS(SELECT 1 FROM telegram_group_deliveries WHERE kind IN (${NEW_KINDS}))
   OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind IN (${NEW_KINDS})) AS found`);
  if (found.found) throw new Error('Refusing to roll back while a Load recovery group, a link code for one, its alert route or its messages exist.');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`ALTER TABLE telegram_groups DROP CONSTRAINT "CHK_telegram_groups_recovery_help"`);
  for (const table of ['telegram_groups', 'telegram_group_link_codes'])
   await q.query(`ALTER TABLE ${table} DROP CONSTRAINT "CHK_${table}_purpose", ADD CONSTRAINT "CHK_${table}_purpose" CHECK (purpose IN (${PURPOSES}))`);
 }
}
