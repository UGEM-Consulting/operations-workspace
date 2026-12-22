import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 85, slice 2 (option A, approved Dec 21, 2026; docs/workflow/sheets/section-85-ringcentral.md): the read of the main
// company's RingCentral account that IT's checklist lines show. Only the latest read, a named allowlist pick:
// - rc_directory_users: each user's RingCentral id, extension, name, email (indexed, not unique), status, type and readAt;
// - rc_numbers: each kept number's key (phoneKey, unique), how RingCentral uses it, whose it is and readAt;
// - rc_missed: a person a checklist found in no RingCentral user, and when, so every instance waits 5 minutes before asking again;
// - rc_settings gains the last read's counts and time taken.
// Each copy table has a nullable "connectionId", so other MCs' accounts (option D) need no key change. No key to users or
// records. Additive. The rollback drops the copy: it is emptied anyway when the checks go off, and the next read fills it.
export class RingCentralRead1793900000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE rc_directory_users (id varchar(20) PRIMARY KEY, extension varchar(10), name varchar(200), email varchar(254), status varchar(40) NOT NULL,
   type varchar(40) NOT NULL, "readAt" timestamptz NOT NULL, "connectionId" uuid)`);
  await q.query(`CREATE INDEX "IDX_rc_directory_users_email" ON rc_directory_users (email)`);
  await q.query(`CREATE TABLE rc_numbers ("numberKey" varchar(15) PRIMARY KEY, "usageType" varchar(40) NOT NULL, "userId" varchar(20), "readAt" timestamptz NOT NULL, "connectionId" uuid)`);
  await q.query(`CREATE INDEX "IDX_rc_numbers_user" ON rc_numbers ("userId")`);
  await q.query(`CREATE TABLE rc_missed (key varchar(270) PRIMARY KEY, "missedAt" timestamptz NOT NULL, "connectionId" uuid)`);
  await q.query(`ALTER TABLE rc_settings ADD "lastReadUsers" integer, ADD "lastReadNumbers" integer, ADD "lastReadMs" integer`);
 }
 async down(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE rc_settings DROP COLUMN "lastReadMs", DROP COLUMN "lastReadNumbers", DROP COLUMN "lastReadUsers"`); // migration-check: counts of the last read only; the next read writes them again
  await q.query(`DROP TABLE rc_missed`); // migration-check: a five-minute memory of a person not found; nothing recorded
  await q.query(`DROP TABLE rc_numbers`); // migration-check: a copy of RingCentral, emptied whenever the checks go off; the next read fills it
  await q.query(`DROP TABLE rc_directory_users`); // migration-check: a copy of RingCentral, emptied whenever the checks go off; the next read fills it
 }
}
