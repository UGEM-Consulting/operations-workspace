import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 2b (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md): a driver who stops too,
// one who didn't go, the first driver going on, a carrier found by the broker, and Put back.
// - load_recovery_drivers.outcome: STOPPED or DID_NOT_GO for a recovery driver or carrier who no longer has the load; stoppedAt, stopProblem
//   and stopReason are where and why. On the first driver stoppedAt is kept once someone else stopped after them (until then it is the
//   recovery's own stoppedAt, which is always the last place the load stopped), and expectedAt is filled while they drive on themselves.
// - load_recoveries.stoppedDriverId: who stopped last, whose truck it is; empty means the first driver.
// - One recovery driver or carrier has the load at a time (the unique index, which goes with the outcome column).
// Additive: every column may be empty and has no default, so an older API goes on as before.
// The rollback refuses once anything of theirs exists: a value, a carrier, or a step this slice made.
const DRIVER = ['outcome', 'stoppedAt', 'stopProblem', 'stopReason'];
const EVENTS = `'DRIVER_STOPPED','DRIVER_DID_NOT_GO','FIRST_CONTINUES','FIRST_STOPPED_AGAIN','CARRIER_GIVEN','CARRIER_CHANGED','PUT_BACK'`;
export class LoadRecoveryStops1794030000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE load_recovery_drivers ADD COLUMN outcome varchar(20) NULL CHECK (outcome IN ('STOPPED','DID_NOT_GO')), ADD COLUMN "stoppedAt" varchar(60) NULL,
   ADD COLUMN "stopProblem" varchar(20) NULL CHECK ("stopProblem" IN ('TRUCK','ACCIDENT','DRIVER','POLICE','OTHER')),
   ADD COLUMN "stopReason" varchar(20) NULL CHECK ("stopReason" IN ('HEALTH','HOURS','UNSAFE','DOCUMENT','QUIT','OTHER'))`);
  await q.query(`ALTER TABLE load_recoveries ADD COLUMN "stoppedDriverId" uuid NULL REFERENCES load_recovery_drivers(id)`);
  await q.query(`CREATE UNIQUE INDEX "UQ_load_recovery_drivers_holder" ON load_recovery_drivers ("recoveryId") WHERE kind IN ('RECOVERY','CARRIER') AND outcome IS NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recoveries WHERE "stoppedDriverId" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM load_recovery_drivers WHERE ${DRIVER.map(column => `"${column}" IS NOT NULL`).join(' OR ')} OR kind = 'CARRIER' OR (kind = 'FIRST' AND "expectedAt" IS NOT NULL))
   OR EXISTS(SELECT 1 FROM load_recovery_events WHERE kind IN (${EVENTS})) AS found`);
  if (found.found) throw new Error('Refusing to roll back while a load recovery has a second stop, its first driver driving again, a carrier, or was put back.');
  await q.query(`ALTER TABLE load_recoveries DROP COLUMN "stoppedDriverId"`);
  await q.query(`ALTER TABLE load_recovery_drivers ${DRIVER.map(column => `DROP COLUMN "${column}"`).join(', ')}`);
 }
}
