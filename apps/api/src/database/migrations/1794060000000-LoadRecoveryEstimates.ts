import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 5a (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md, "Miles from the map").
// - load_recovery_estimates: each answer of the map service: the checked places asked about, the places it found, and its miles. Only the API writes it, so
//   what a page sends is never taken for the map's. One nobody saved is removed after a day.
// - load_recovery_drivers: where their miles come from (MAP, HAND: an estimate changed afterwards, TYPED), who and when; the estimate behind their miles and their
//   empty miles; and where, and after how many miles of their own, their last stretch began, so a later stop splits only the miles that were left.
// Additive: a new table and empty columns, so an older API goes on as before.
// The rollback refuses once anything of theirs exists.
export class LoadRecoveryEstimates1794060000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE load_recovery_estimates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "recoveryId" uuid NOT NULL REFERENCES load_recoveries(id) ON DELETE CASCADE,
   "fromPlace" varchar(60) NOT NULL, "stopPlace" varchar(60) NULL, "toPlace" varchar(60) NOT NULL, found jsonb NOT NULL, "drivenMiles" integer NOT NULL CHECK ("drivenMiles" >= 0), "leftMiles" integer NOT NULL DEFAULT 0 CHECK ("leftMiles" >= 0),
   "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), CONSTRAINT "CHK_load_recovery_estimates_miles" CHECK ("drivenMiles" + "leftMiles" BETWEEN 1 AND 4999))`);
  await q.query(`CREATE INDEX "IDX_load_recovery_estimates_recovery" ON load_recovery_estimates ("recoveryId")`);
  await q.query(`CREATE INDEX "IDX_load_recovery_estimates_created" ON load_recovery_estimates ("createdAt")`);
  await q.query(`ALTER TABLE load_recovery_drivers ADD COLUMN "milesFrom" varchar(10) NULL CONSTRAINT "CHK_load_recovery_drivers_miles_from" CHECK ("milesFrom" IN ('MAP','HAND','TYPED')),
   ADD COLUMN "milesBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, ADD COLUMN "milesAt" timestamptz NULL, ADD COLUMN "milesEstimateId" uuid NULL REFERENCES load_recovery_estimates(id),
   ADD COLUMN "emptyEstimateId" uuid NULL REFERENCES load_recovery_estimates(id), ADD COLUMN "fromPlace" varchar(60) NULL, ADD COLUMN "fromMiles" integer NULL CHECK ("fromMiles" >= 0)`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recovery_estimates) OR EXISTS(SELECT 1 FROM load_recovery_drivers WHERE "milesFrom" IS NOT NULL OR "fromPlace" IS NOT NULL OR "fromMiles" IS NOT NULL) AS found`);
  if (found.found) throw new Error('Refusing to roll back while a load recovery has an estimate, or says where its miles come from.');
  await q.query(`ALTER TABLE load_recovery_drivers DROP COLUMN "milesFrom", DROP COLUMN "milesBy", DROP COLUMN "milesAt", DROP COLUMN "milesEstimateId", DROP COLUMN "emptyEstimateId", DROP COLUMN "fromPlace", DROP COLUMN "fromMiles"`);
  await q.query(`DROP TABLE load_recovery_estimates`);
 }
}
