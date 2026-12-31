import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 3a (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md, "The amounts").
// - load_recovery_costs: the bills and the broker's rate cut, each with one payer. Remove hides a cost and empties its typed text.
// - load_recovery_choices: who pays or gets an amount that is worked out: a recovery driver's extra pay, saving or empty miles, the
//   broker's added money and what is left of it, and what the broker still pays for miles nobody drove. No row means the usual one.
// - load_recovery_drivers.keepsPercent: the percent of the agreed pay the company keeps.
// - load_recoveries.broker…: what the broker was asked for more money and answered; an empty brokerAnswer means not asked.
// Nothing worked out is stored: every amount comes from the calculation (calculation.ts).
// Additive: every new column may be empty and has no default, so an older API goes on as before.
// The rollback refuses once anything of theirs exists: a row, a value, or a step this slice made.
const BROKER = ['brokerAnswer', 'brokerAskedCents', 'brokerAskedAt', 'brokerAgreedCents', 'brokerAgreedBy', 'brokerAnsweredAt'];
const WHO = `who varchar(10) NOT NULL CHECK (who IN ('FIRST','COMPANY','OWNER','DRIVER')), "whoDriverId" uuid NULL REFERENCES load_recovery_drivers(id), reason varchar(300) NULL`;
export class LoadRecoveryAmounts1794040000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE load_recovery_costs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY, "recoveryId" uuid NOT NULL REFERENCES load_recoveries(id),
   kind varchar(20) NOT NULL CHECK (kind IN ('TOW','PARKING','TICKET','HOTEL','REPAIR','RATE_CUT','OTHER')), name varchar(60) NULL, "amountCents" integer NOT NULL CHECK ("amountCents" > 0), ${WHO},
   "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "removedAt" timestamptz NULL, "removedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   CONSTRAINT "CHK_load_recovery_costs_who" CHECK ((who = 'DRIVER') = ("whoDriverId" IS NOT NULL)))`);
  await q.query(`CREATE INDEX "IDX_load_recovery_costs_recovery" ON load_recovery_costs ("recoveryId", seq)`);
  await q.query(`CREATE TABLE load_recovery_choices (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "recoveryId" uuid NOT NULL REFERENCES load_recoveries(id),
   about varchar(20) NOT NULL CHECK (about IN ('EXTRA','SAVED','EMPTY','BROKER','BROKER_LEFT','NOBODY_DROVE')), "driverId" uuid NULL REFERENCES load_recovery_drivers(id), ${WHO},
   "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_load_recovery_choices_who" CHECK ((who = 'DRIVER') = ("whoDriverId" IS NOT NULL)),
   CONSTRAINT "CHK_load_recovery_choices_about" CHECK ((about IN ('EXTRA','SAVED','EMPTY')) = ("driverId" IS NOT NULL)))`);
  await q.query(`CREATE UNIQUE INDEX "UQ_load_recovery_choices_driver" ON load_recovery_choices ("recoveryId", about, "driverId") WHERE "driverId" IS NOT NULL`);
  await q.query(`CREATE UNIQUE INDEX "UQ_load_recovery_choices_load" ON load_recovery_choices ("recoveryId", about) WHERE "driverId" IS NULL`);
  await q.query(`ALTER TABLE load_recovery_drivers ADD COLUMN "keepsPercent" smallint NULL CHECK ("keepsPercent" BETWEEN 1 AND 99)`);
  await q.query(`ALTER TABLE load_recoveries ADD COLUMN "brokerAnswer" varchar(10) NULL CHECK ("brokerAnswer" IN ('ASKED','AGREED','REFUSED')), ADD COLUMN "brokerAskedCents" integer NULL CHECK ("brokerAskedCents" > 0), ADD COLUMN "brokerAskedAt" timestamptz NULL,
   ADD COLUMN "brokerAgreedCents" integer NULL CHECK ("brokerAgreedCents" > 0), ADD COLUMN "brokerAgreedBy" varchar(120) NULL, ADD COLUMN "brokerAnsweredAt" timestamptz NULL,
   ADD CONSTRAINT "CHK_load_recoveries_broker_agreed" CHECK (("brokerAnswer" IS NOT DISTINCT FROM 'AGREED') = ("brokerAgreedCents" IS NOT NULL))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recovery_costs) OR EXISTS(SELECT 1 FROM load_recovery_choices) OR EXISTS(SELECT 1 FROM load_recovery_drivers WHERE "keepsPercent" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM load_recoveries WHERE ${BROKER.map(column => `"${column}" IS NOT NULL`).join(' OR ')}) OR EXISTS(SELECT 1 FROM load_recovery_events WHERE kind IN ('AMOUNTS_CHANGED','BROKER_ASKED','BROKER_ANSWERED')) AS found`);
  if (found.found) throw new Error('Refusing to roll back while a load recovery has a cost, a payer that was chosen, a percent the company keeps, or an answer from the broker.');
  await q.query(`DROP TABLE load_recovery_choices, load_recovery_costs`);
  await q.query(`ALTER TABLE load_recovery_drivers DROP COLUMN "keepsPercent"`);
  await q.query(`ALTER TABLE load_recoveries ${BROKER.map(column => `DROP COLUMN "${column}"`).join(', ')}`);
 }
}
