import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 75, slice 2 (approved Dec 15, 2026, docs/workflow/sheets/section-75-mc-google-domains.md): the read-only checks
// for each connected MC. Each connection keeps its own read state, with the same column names as google_settings (the main
// connection's), so one read works for both: its optional Dispatch group, the read lease, the last read and its failure,
// and the group's read. The rows a read stores already carry "connectionId" (slice 1). Additive; the rollback drops only
// this read state (the next read fills it again).
const COLUMNS = ['dispatchGroup', 'readingUntil', 'lastReadAt', 'lastGoodReadAt', 'lastFailureCode', 'lastReadUsers', 'lastReadMs', 'groupReadAt', 'groupFailureCode'];
export class GoogleMcChecks1793740000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE google_connections ADD "dispatchGroup" varchar(254) NULL, ADD "readingUntil" timestamptz NULL, ADD "lastReadAt" timestamptz NULL,
   ADD "lastGoodReadAt" timestamptz NULL, ADD "lastFailureCode" varchar(40) NULL, ADD "lastReadUsers" integer NULL, ADD "lastReadMs" integer NULL,
   ADD "groupReadAt" timestamptz NULL, ADD "groupFailureCode" varchar(40) NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE google_connections ${COLUMNS.map(column => `DROP COLUMN "${column}"`).join(', ')}`);
 }
}
