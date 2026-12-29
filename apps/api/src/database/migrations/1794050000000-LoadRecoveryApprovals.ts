import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 3b (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md, "Approving").
// - load_recovery_approvals: each time the amounts were approved, numbered from 1. Rows are only added. `content` holds the price, miles, every
//   line with its payer and reason, the broker's money and what came out (approved.ts); drivers by their row, never by name. Only Clear changes it,
//   and only typed text.
// - load_recovery_told: that a driver was told one approval's amount: when, how, and whether they dispute it.
// Additive: two new tables, so an older API goes on as before.
// The rollback refuses once anything of theirs exists: a row, a finished recovery, or a step this slice made.
export class LoadRecoveryApprovals1794050000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE load_recovery_approvals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "recoveryId" uuid NOT NULL REFERENCES load_recoveries(id), number integer NOT NULL CHECK (number > 0),
   content jsonb NOT NULL, "approvedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "approvedAt" timestamptz NOT NULL DEFAULT now(), CONSTRAINT "UQ_load_recovery_approvals_number" UNIQUE ("recoveryId", number))`);
  await q.query(`CREATE TABLE load_recovery_told (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "approvalId" uuid NOT NULL REFERENCES load_recovery_approvals(id), "driverId" uuid NOT NULL REFERENCES load_recovery_drivers(id),
   "toldAt" timestamptz NOT NULL, how varchar(10) NOT NULL CHECK (how IN ('IN_PERSON','PHONE','WRITING')), disputed boolean NOT NULL DEFAULT false, said varchar(300) NULL, version integer NOT NULL DEFAULT 1,
   "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), CONSTRAINT "UQ_load_recovery_told_driver" UNIQUE ("approvalId", "driverId"))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recovery_approvals) OR EXISTS(SELECT 1 FROM load_recovery_told) OR EXISTS(SELECT 1 FROM load_recoveries WHERE status = 'FINISHED')
   OR EXISTS(SELECT 1 FROM load_recovery_events WHERE kind IN ('APPROVED','REOPENED','DRIVER_TOLD') OR metadata->>'what' IN ('COST_NAME','BROKER_NAME')) AS found`);
  if (found.found) throw new Error('Refusing to roll back while a load recovery is finished, or its amounts were ever approved.');
  await q.query(`DROP TABLE load_recovery_told, load_recovery_approvals`);
 }
}
