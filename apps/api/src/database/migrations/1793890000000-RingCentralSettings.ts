import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 85, slice 1 (option A, approved Dec 21, 2026; docs/workflow/sheets/section-85-ringcentral.md): RingCentral's
// read-only checks, the connection. rc_settings is one row (CHECK id = 1): the Read-only checks switch (off until an
// administrator turns it on after a passing Test connection), its version, the read's lease (readingUntil, used from slice
// 2), and how the last test and read went: times, counts and safe codes only (refusedAt is when RingCentral first refused
// the credential, refusedCode which refusal it was: the JWT or the client ID and secret). No key to users, so clearing staff never clears it. Additive.
// The rollback refuses once the checks were turned on or the settings changed (version over 1).
export class RingCentralSettings1793890000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE rc_settings (id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1), version integer NOT NULL DEFAULT 1,
   "checksOn" boolean NOT NULL DEFAULT false, "readingUntil" timestamptz, "lastTestAt" timestamptz, "lastTest" jsonb, "testPassedAt" timestamptz,
   "refusedAt" timestamptz, "refusedCode" varchar(40), "lastFailureCode" varchar(40), "lastReadAt" timestamptz, "lastGoodReadAt" timestamptz, "updatedBy" uuid, "updatedAt" timestamptz)`);
  await q.query(`INSERT INTO rc_settings (id) VALUES (1)`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT "checksOn" OR version > 1 AS changed FROM rc_settings WHERE id = 1`);
  if (row?.changed) throw new Error('Refusing to roll back: the RingCentral checks were turned on or their settings changed');
  await q.query(`DROP TABLE rc_settings`);
 }
}
