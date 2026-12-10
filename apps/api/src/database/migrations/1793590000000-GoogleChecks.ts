import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 71 part 2 (designed Dec 9, 2026; decided Dec 10; the user asked to build part 1, the read-only checks, Dec 10):
// - google_settings: one row, the Read-only checks switch (off until an administrator turns it on), the Dispatch group's
//   email, and how the last read and the last Test connection went (times, counts and safe codes only);
// - google_directory_users: the latest read of each Google user (primary email, aliases, unit, suspended, archived, last
//   sign-in day), replaced each read, never kept as history;
// - google_group_members: the Dispatch group's direct members' emails, as of the latest read;
// - google_known: a difference IT marked as known on Compared with Google, with why, until Google or the record changes.
// No keys to users, so clearing staff never clears these (as it_targets). The rollback refuses once the checks were turned
// on or anything was marked as known; the read itself is only a copy of Google and is dropped.
export class GoogleChecks1793590000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE google_settings (id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1), "checksOn" boolean NOT NULL DEFAULT false,
   "dispatchGroup" varchar(254), version integer NOT NULL DEFAULT 1, "updatedBy" uuid, "updatedAt" timestamptz,
   "lastReadAt" timestamptz, "lastGoodReadAt" timestamptz, "lastFailureCode" varchar(40), "lastReadUsers" integer, "lastReadMs" integer,
   "groupReadAt" timestamptz, "lastTestAt" timestamptz, "lastTest" jsonb)`);
  await q.query(`INSERT INTO google_settings (id) VALUES (1)`);
  await q.query(`CREATE TABLE google_directory_users ("googleId" varchar(64) PRIMARY KEY, "primaryEmail" varchar(254) NOT NULL,
   aliases varchar(254)[] NOT NULL DEFAULT '{}', "orgUnitPath" varchar(300) NOT NULL DEFAULT '/', suspended boolean NOT NULL, archived boolean NOT NULL,
   "lastLoginDay" date, "readAt" timestamptz NOT NULL)`);
  await q.query(`CREATE UNIQUE INDEX "UQ_google_directory_users_email" ON google_directory_users ("primaryEmail")`);
  await q.query(`CREATE INDEX "IDX_google_directory_users_aliases" ON google_directory_users USING gin (aliases)`);
  await q.query(`CREATE TABLE google_group_members (email varchar(254) PRIMARY KEY, "readAt" timestamptz NOT NULL)`);
  await q.query(`CREATE TABLE google_known (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind varchar(30) NOT NULL, "valueKey" varchar(254) NOT NULL,
   fingerprint varchar(300) NOT NULL, note varchar(500) NOT NULL, "markedBy" uuid NOT NULL, "markedAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "UQ_google_known" UNIQUE (kind, "valueKey"))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [settings] = await q.query(`SELECT "checksOn" OR version > 1 AS changed FROM google_settings WHERE id = 1`);
  const [known] = await q.query(`SELECT count(*)::integer AS n FROM google_known`);
  if (settings?.changed || known.n > 0) throw new Error('Refusing to roll back: the Google checks were set up or a difference was marked as known');
  await q.query(`DROP TABLE google_known`);
  await q.query(`DROP TABLE google_group_members`);
  await q.query(`DROP TABLE google_directory_users`);
  await q.query(`DROP TABLE google_settings`);
 }
}
