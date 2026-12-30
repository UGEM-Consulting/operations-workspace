import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 1a (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md).
// - The role RECOVERY_MANAGER. The API refuses giving it until slice 4, so nobody has it yet.
// - load_recoveries (LR-0001…): the load, where it stopped and who works on it. deliveryDue has no time zone on purpose: it is the
//   receiver's local time as typed from the rate confirmation, never changed to a reader's own.
// - load_recovery_drivers: the first driver, and from slice 2 the ones asked, the recovery drivers and a broker's carrier. busyAt and
//   freeAt say when each was kept busy. Drivers are typed; a link to a driver's record comes with its own section.
// - load_recovery_events: the history. Its body is the only typed text (a note or a reason), so clearing it leaves none behind.
// Every state, kind of driver row and kind of event is in the CHECKs now, so no later slice alters one.
// The rollback refuses once a recovery or an account with the role exists, turned-off accounts too; the enum value stays.
export class LoadRecovery1794000000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'RECOVERY_MANAGER'`);
  await q.query(`CREATE SEQUENCE load_recoveries_number_seq`);
  await q.query(`CREATE TABLE load_recoveries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number integer NOT NULL UNIQUE DEFAULT nextval('load_recoveries_number_seq'),
   status varchar(20) NOT NULL CHECK (status IN ('NEW','FINDING','ON_THE_WAY','AMOUNTS','FINISHED','NOT_NEEDED')),
   problem varchar(20) NOT NULL CHECK (problem IN ('TRUCK','ACCIDENT','DRIVER','POLICE','OTHER')),
   "problemReason" varchar(20) NULL CHECK ("problemReason" IN ('HEALTH','HOURS','UNSAFE','DOCUMENT','QUIT','OTHER')),
   note varchar(1000) NULL, "stoppedAt" varchar(60) NOT NULL, "exactPlace" varchar(160) NULL, origin varchar(60) NULL, "deliversTo" varchar(60) NULL,
   "loadNumber" varchar(60) NULL, broker varchar(160) NULL, "deliveryDue" timestamp NULL, "claimNumber" varchar(10) NULL,
   "mcId" uuid NOT NULL REFERENCES mcs(id), "dispatcherId" uuid NULL REFERENCES dispatch_members(id), "dispatcherRemoved" boolean NOT NULL DEFAULT false,
   "managerId" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   version integer NOT NULL DEFAULT 1, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_load_recoveries_reason" CHECK ((problem = 'DRIVER') = ("problemReason" IS NOT NULL)),
   CONSTRAINT "CHK_load_recoveries_claim" CHECK (problem = 'ACCIDENT' OR "claimNumber" IS NULL))`);
  await q.query(`CREATE INDEX "IDX_load_recoveries_status" ON load_recoveries (status, "createdAt")`);
  await q.query(`CREATE INDEX "IDX_load_recoveries_dispatcher" ON load_recoveries ("dispatcherId") WHERE "dispatcherId" IS NOT NULL`);
  await q.query(`CREATE TABLE load_recovery_drivers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "recoveryId" uuid NOT NULL REFERENCES load_recoveries(id),
   kind varchar(20) NOT NULL CHECK (kind IN ('FIRST','ASKED','RECOVERY','CARRIER')),
   name varchar(120) NULL, phone varchar(40) NULL, "truckNumber" varchar(10) NULL, "truckType" varchar(10) NULL CHECK ("truckType" IN ('SEMI','PICKUP')), "trailerNumber" varchar(10) NULL,
   "busyAt" timestamptz NULL, "freeAt" timestamptz NULL, "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_load_recovery_drivers_busy" CHECK ("freeAt" IS NULL OR "busyAt" IS NOT NULL))`);
  await q.query(`CREATE INDEX "IDX_load_recovery_drivers_recovery" ON load_recovery_drivers ("recoveryId")`);
  await q.query(`CREATE UNIQUE INDEX "UQ_load_recovery_drivers_first" ON load_recovery_drivers ("recoveryId") WHERE kind = 'FIRST'`);
  await q.query(`CREATE TABLE load_recovery_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY, "recoveryId" uuid NOT NULL REFERENCES load_recoveries(id),
   kind varchar(30) NOT NULL CHECK (kind IN ('REPORTED','STARTED','STARTED_DIRECT','MANAGER_CHANGED','DETAILS_CHANGED','NOTE','NOTE_CLEARED','NOT_NEEDED',
    'PRICE_MILES_CHANGED','DRIVER_ASKED','ANSWER_CHANGED','ASKED_REMOVED','LOAD_GIVEN','DRIVER_CHANGED','DRIVER_STOPPED','DRIVER_DID_NOT_GO','FIRST_CONTINUES','FIRST_STOPPED_AGAIN',
    'CARRIER_GIVEN','CARRIER_CHANGED','CARRIER_STOPPED','CARRIER_DID_NOT_GO','DELIVERED','NOT_DELIVERED','PUT_BACK','AMOUNTS_CHANGED','BROKER_ASKED','BROKER_ANSWERED',
    'APPROVED','REOPENED','DRIVER_TOLD','RECEIPT_ADDED','RECEIPT_CLEARED')),
   body varchar(1000) NULL, shared boolean NOT NULL DEFAULT false, metadata jsonb NOT NULL DEFAULT '{}', "actorId" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   "clearedAt" timestamptz NULL, "clearedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "clearReason" varchar(300) NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_load_recovery_events_cleared" CHECK ("clearedAt" IS NULL OR body IS NULL))`);
  await q.query(`CREATE INDEX "IDX_load_recovery_events_recovery" ON load_recovery_events ("recoveryId", seq)`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recoveries) OR EXISTS(SELECT 1 FROM users WHERE role::text = 'RECOVERY_MANAGER') AS found`);
  if (found.found) throw new Error('Refusing to roll back while a load recovery or an account with the Recovery manager role exists.');
  await q.query(`DROP TABLE load_recovery_events, load_recovery_drivers, load_recoveries`);
  await q.query(`DROP SEQUENCE load_recoveries_number_seq`);
 }
}
