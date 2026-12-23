import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 89, slice 1b (option D, approved Dec 23, 2026; docs/workflow/sheets/section-89-ringcentral-mcs.md): one read-only
// connection per MC's own RingCentral account. The main company's stays in the server's settings and has no row here.
// - rc_connections: the MC, the app's client ID (shown), its secret and JWT encrypted (AES-256-GCM,
//   RINGCENTRAL_KEYS_ENCRYPTION_KEY, the field, connection and MC as associated data), when the JWT expires, the RingCentral
//   account the test found, and what rc_settings holds for the main account: the switch, the last test, a refusal and the
//   last read (the switch and the reads are used from slice 2a). onlyEmails: on staging, the only users ever read.
//   One live connection per MC, per client ID and per RingCentral account. A removed one keeps its row as history, with its
//   secrets, test users and readings gone.
// - rc_settings gains the main account's own RingCentral id, kept by its test, so an MC can't be connected to it.
// No key to users or mcs, as google_connections: clearing staff or MCs in tests never reaches it, and MCs are archived, never deleted.
// The rollback refuses while any connection exists, removed ones included.
export class RingCentralMcConnections1793950000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE rc_connections (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mcId" uuid NOT NULL,
   "clientId" varchar(200) NOT NULL, "secretCiphertext" text NULL, "jwtCiphertext" text NULL, "jwtExpiresAt" timestamptz NULL, "accountId" varchar(20) NULL,
   "credentialsAddedAt" timestamptz NOT NULL DEFAULT now(), "credentialsAddedBy" uuid NULL, "onlyEmails" jsonb NOT NULL DEFAULT '[]',
   "checksOn" boolean NOT NULL DEFAULT false, "readingUntil" timestamptz NULL, "lastTestAt" timestamptz NULL, "lastTest" jsonb NULL, "testPassedAt" timestamptz NULL,
   "refusedAt" timestamptz NULL, "refusedCode" varchar(40) NULL, "lastFailureCode" varchar(40) NULL, "lastReadAt" timestamptz NULL, "lastGoodReadAt" timestamptz NULL,
   "lastReadUsers" integer NULL, "lastReadNumbers" integer NULL, "lastReadMs" integer NULL,
   "createdAt" timestamptz NOT NULL DEFAULT now(), "createdBy" uuid NULL, "updatedAt" timestamptz NOT NULL DEFAULT now(), "updatedBy" uuid NULL,
   "removedAt" timestamptz NULL, "removedBy" uuid NULL, version integer NOT NULL DEFAULT 1,
   CONSTRAINT "CHK_rc_connections_live" CHECK ("removedAt" IS NOT NULL OR ("secretCiphertext" IS NOT NULL AND "jwtCiphertext" IS NOT NULL)),
   CONSTRAINT "CHK_rc_connections_removed" CHECK ("removedAt" IS NULL OR ("secretCiphertext" IS NULL AND "jwtCiphertext" IS NULL AND NOT "checksOn" AND "onlyEmails" = '[]')))`);
  for (const [name, column] of [['mc', 'mcId'], ['client', 'clientId'], ['account', 'accountId']]) await q.query(`CREATE UNIQUE INDEX "UQ_rc_connections_${name}" ON rc_connections ("${column}") WHERE "removedAt" IS NULL`);
  await q.query(`ALTER TABLE rc_settings ADD "accountId" varchar(20) NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM rc_connections) AS used`);
  if (row?.used) throw new Error('Refusing to roll back: an MC RingCentral connection exists');
  await q.query(`ALTER TABLE rc_settings DROP COLUMN "accountId"`); // migration-check: RingCentral's own id for the account; the next test writes it again
  await q.query(`DROP TABLE rc_connections`);
 }
}
