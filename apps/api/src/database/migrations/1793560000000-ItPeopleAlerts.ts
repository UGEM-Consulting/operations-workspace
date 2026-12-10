import { MigrationInterface, QueryRunner } from 'typeorm';
// IT alerts for a one-person IT department (the user's decision 2026-12-09):
// - notification kinds IT_SIGN_IN_WAITING (a team lead sign-in by person, when IT's group isn't linked or was lost),
//   IT_ACCOUNT_WAITING (a company account to close, or a move's new accounts), IT_REMOVAL_OVERDUE (the daily count of removals
//   past their day) and IT_OVERDUE_TO_GM (the daily count of removals a full day overdue, to the GM);
// - it_overdue_runs: one row per US Eastern business day the overdue check ran, so it runs once a day (the deliveries point to it).
// The rollback refuses while any of these alerts or runs exist.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT','INSURANCE_EXPIRING'`;
const NEW_KINDS = `'IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM'`;
export class ItPeopleAlerts1793560000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE it_overdue_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), day date NOT NULL CONSTRAINT "UQ_it_overdue_runs_day" UNIQUE,
   overdue integer NOT NULL DEFAULT 0, escalated integer NOT NULL DEFAULT 0, "createdAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},${NEW_KINDS}))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM it_overdue_runs) OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind IN (${NEW_KINDS}))
   OR EXISTS(SELECT 1 FROM telegram_group_deliveries WHERE kind IN ('IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE')) AS found`);
  if (found.found) throw new Error('Refusing to roll back while IT account, sign-in or overdue alerts, or overdue runs, exist.');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`DROP TABLE it_overdue_runs`);
 }
}
