import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 67 part 2 (designed Dec 9, 2026; the user chose the suggested defaults and asked to build it Dec 10):
// - job_runs: when each background job last ran and last succeeded, and a safe failure code (counts only, no records),
//   read by Admin › System health;
// - notification_deliveries and applicant_update_deliveries."retriedAt"/"retriedBy": an administrator put a failed message
//   back in its outbox once (it then gets its normal tries; the page never sends);
// - it_targets: the IT due-date targets in business days, one row, changed in Settings › IT;
// - it_onboarding_requests."firstDay": a new hire's first day recorded at approval, so their setup is due the day before;
// - load_board_accounts."paidSeats": how many sign-ins the invoice pays for (never prices);
// - company_mailboxes: a company email or number that belongs to no person (dispatch.desk@ and the like), so the
//   Accounts register doesn't flag it as having no owner.
// The rollback refuses while a retry, first day, paid seat count, mailbox or changed target is recorded.
const DEFAULTS = { setupDays: 3, accountDays: 3, signInDays: 1, seatDays: 2 };
export class AdminItPart21793580000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE job_runs (job varchar(40) PRIMARY KEY, "lastRunAt" timestamptz NOT NULL, "lastOkAt" timestamptz,
   "lastFailedAt" timestamptz, "failureCode" varchar(32), runs integer NOT NULL DEFAULT 0)`);
  for (const table of ['notification_deliveries', 'applicant_update_deliveries'])
   await q.query(`ALTER TABLE ${table} ADD COLUMN "retriedAt" timestamptz, ADD COLUMN "retriedBy" uuid REFERENCES users(id),
    ADD CONSTRAINT "CHK_${table}_retried" CHECK (("retriedAt" IS NULL) = ("retriedBy" IS NULL))`);
  await q.query(`CREATE TABLE it_targets (id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
   "setupDays" integer NOT NULL CHECK ("setupDays" BETWEEN 1 AND 15), "accountDays" integer NOT NULL CHECK ("accountDays" BETWEEN 1 AND 15),
   "signInDays" integer NOT NULL CHECK ("signInDays" BETWEEN 1 AND 15), "seatDays" integer NOT NULL CHECK ("seatDays" BETWEEN 1 AND 15),
   version integer NOT NULL DEFAULT 1, "updatedBy" uuid, "updatedAt" timestamptz)`); // no key to users, so clearing staff never clears the targets
  await q.query(`INSERT INTO it_targets ("setupDays", "accountDays", "signInDays", "seatDays") VALUES ($1, $2, $3, $4)`,
   [DEFAULTS.setupDays, DEFAULTS.accountDays, DEFAULTS.signInDays, DEFAULTS.seatDays]);
  await q.query(`ALTER TABLE it_onboarding_requests ADD COLUMN "firstDay" date`);
  await q.query(`ALTER TABLE load_board_accounts ADD COLUMN "paidSeats" integer CHECK ("paidSeats" BETWEEN 0 AND 1000)`);
  await q.query(`CREATE TABLE company_mailboxes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind varchar(6) NOT NULL CHECK (kind IN ('EMAIL','NUMBER')),
   "valueKey" varchar(200) NOT NULL, note varchar(200), "createdBy" uuid NOT NULL REFERENCES users(id), "createdAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "UQ_company_mailboxes_value" UNIQUE (kind, "valueKey"))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM notification_deliveries WHERE "retriedAt" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM applicant_update_deliveries WHERE "retriedAt" IS NOT NULL) OR EXISTS(SELECT 1 FROM it_onboarding_requests WHERE "firstDay" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM load_board_accounts WHERE "paidSeats" IS NOT NULL) OR EXISTS(SELECT 1 FROM company_mailboxes)
   OR EXISTS(SELECT 1 FROM it_targets WHERE "updatedAt" IS NOT NULL OR ("setupDays", "accountDays", "signInDays", "seatDays") <> ($1, $2, $3, $4)) AS found`,
   [DEFAULTS.setupDays, DEFAULTS.accountDays, DEFAULTS.signInDays, DEFAULTS.seatDays]); // changed by value, not version: a re-created row may start at 0
  if (found.found) throw new Error('Refusing to roll back while a retried message, first day, paid seat count, company mailbox or changed IT target is recorded.');
  await q.query(`DROP TABLE company_mailboxes, it_targets, job_runs`);
  await q.query(`ALTER TABLE load_board_accounts DROP COLUMN "paidSeats"`);
  await q.query(`ALTER TABLE it_onboarding_requests DROP COLUMN "firstDay"`);
  for (const table of ['notification_deliveries', 'applicant_update_deliveries'])
   await q.query(`ALTER TABLE ${table} DROP CONSTRAINT "CHK_${table}_retried", DROP COLUMN "retriedAt", DROP COLUMN "retriedBy"`);
 }
}
