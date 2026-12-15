import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 75, slice 2 (approved Dec 15, 2026, docs/workflow/sheets/section-75-mc-google-domains.md): the read-only checks
// for each connected MC. Each connection keeps its own read state, with the same column names as google_settings (the main
// connection's), so one read works for both: its optional Dispatch group (an administrator's setting), the read lease, the
// last read and its failure, and the group's read. The rows a read stores already carry "connectionId" (slice 1).
// A Dispatch group may hold outside members, so the same email can be a member of the main group and of an MC's: a group
// member is unique per connection, not per email. (Older code inserts members with a bare ON CONFLICT DO NOTHING, which
// any unique index satisfies.)
// The rollback refuses once an MC's checks were used (a Dispatch group set, or members or marks stored for an MC), since
// it would lose the group setting and could not restore the email-only key.
const NIL = `'00000000-0000-0000-0000-000000000000'::uuid`;
export class GoogleMcChecks1793740000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE google_connections ADD "dispatchGroup" varchar(254) NULL, ADD "readingUntil" timestamptz NULL, ADD "lastReadAt" timestamptz NULL,
   ADD "lastGoodReadAt" timestamptz NULL, ADD "lastFailureCode" varchar(40) NULL, ADD "lastReadUsers" integer NULL, ADD "lastReadMs" integer NULL,
   ADD "groupReadAt" timestamptz NULL, ADD "groupFailureCode" varchar(40) NULL`);
  await q.query(`ALTER TABLE google_group_members DROP CONSTRAINT google_group_members_pkey`);
  await q.query(`CREATE UNIQUE INDEX "UQ_google_group_members_connection" ON google_group_members (email, coalesce("connectionId", ${NIL}))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM google_connections WHERE "dispatchGroup" IS NOT NULL)
   OR EXISTS (SELECT 1 FROM google_group_members WHERE "connectionId" IS NOT NULL) OR EXISTS (SELECT 1 FROM google_known WHERE "connectionId" IS NOT NULL) AS used`);
  if (row?.used) throw new Error('Refusing to roll back: an MC’s Google checks were used (a Dispatch group, members or marks)');
  await q.query(`DROP INDEX "UQ_google_group_members_connection"`);
  await q.query(`ALTER TABLE google_group_members ADD CONSTRAINT google_group_members_pkey PRIMARY KEY (email)`);
  await q.query(`ALTER TABLE google_connections DROP COLUMN "dispatchGroup", DROP COLUMN "readingUntil", DROP COLUMN "lastReadAt", DROP COLUMN "lastGoodReadAt",
   DROP COLUMN "lastFailureCode", DROP COLUMN "lastReadUsers", DROP COLUMN "lastReadMs", DROP COLUMN "groupReadAt", DROP COLUMN "groupFailureCode"`);
 }
}
