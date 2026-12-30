import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 2a (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md).
// - load_recoveries: the load's price in cents, the whole trip's miles, and when it was delivered (the receiver's local time as typed,
//   so no time zone, like deliveryDue).
// - load_recovery_drivers: the miles each drove; where a driver asked is, their empty miles, answer and the pay they want; and for the
//   one who gets the load the pay agreed, what an empty mile pays, when they are expected (the receiver's time) and who in Safety said
//   they can drive the truck. payCents is what they are paid for the miles they drove, once the load is delivered or not.
// Additive: every column may be empty and has no default, so an older API goes on as before.
// The rollback refuses once anything of theirs exists: a value, a driver asked or given the load, or a step or event this slice made.
const RECOVERY = ['priceCents', 'wholeMiles', 'deliveredAt'];
const DRIVER = ['mcId', 'miles', 'place', 'emptyMiles', 'answer', 'wantsCents', 'agreedCents', 'emptyRateCents', 'expectedAt', 'safetyUserId', 'safetyAskedBy', 'payCents', 'removedAt', 'removedBy'];
const EVENTS = `'PRICE_MILES_CHANGED','DRIVER_ASKED','ANSWER_CHANGED','ASKED_REMOVED','LOAD_GIVEN','DRIVER_CHANGED','DELIVERED','NOT_DELIVERED'`;
const any = (columns: string[]) => columns.map(column => `"${column}" IS NOT NULL`).join(' OR ');
export class LoadRecoveryDrivers1794020000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE load_recoveries ADD COLUMN "priceCents" integer NULL CHECK ("priceCents" > 0), ADD COLUMN "wholeMiles" integer NULL CHECK ("wholeMiles" > 0), ADD COLUMN "deliveredAt" timestamp NULL`);
  await q.query(`ALTER TABLE load_recovery_drivers ADD COLUMN "mcId" uuid NULL REFERENCES mcs(id), ADD COLUMN miles integer NULL CHECK (miles >= 0), ADD COLUMN place varchar(60) NULL,
   ADD COLUMN "emptyMiles" integer NULL CHECK ("emptyMiles" >= 0), ADD COLUMN answer varchar(10) NULL CHECK (answer IN ('WAITING','YES','NO')), ADD COLUMN "wantsCents" integer NULL CHECK ("wantsCents" >= 0),
   ADD COLUMN "agreedCents" integer NULL CHECK ("agreedCents" >= 0), ADD COLUMN "emptyRateCents" integer NULL CHECK ("emptyRateCents" >= 0), ADD COLUMN "expectedAt" timestamp NULL,
   ADD COLUMN "safetyUserId" uuid NULL REFERENCES users(id) ON DELETE SET NULL, ADD COLUMN "safetyAskedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, ADD COLUMN "payCents" integer NULL CHECK ("payCents" >= 0),
   ADD COLUMN "removedAt" timestamptz NULL, ADD COLUMN "removedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recoveries WHERE ${any(RECOVERY)} OR status IN ('ON_THE_WAY','AMOUNTS'))
   OR EXISTS(SELECT 1 FROM load_recovery_drivers WHERE ${any(DRIVER)} OR kind IN ('ASKED','RECOVERY')) OR EXISTS(SELECT 1 FROM load_recovery_events WHERE kind IN (${EVENTS})) AS found`);
  if (found.found) throw new Error('Refusing to roll back while a load recovery has a price, miles, a driver asked or given the load, or was delivered or not delivered.');
  await q.query(`ALTER TABLE load_recovery_drivers ${DRIVER.map(column => `DROP COLUMN "${column}"`).join(', ')}`);
  await q.query(`ALTER TABLE load_recoveries ${RECOVERY.map(column => `DROP COLUMN "${column}"`).join(', ')}`);
 }
}
