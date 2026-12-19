import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 83, slice 1 (approved Dec 18, 2026, docs/workflow/sheets/section-83-dispatch-group-buttons.md): Dispatch group
// by button. The service account is a Manager of the Dispatch group only; Test connection's Manage the Dispatch group step
// checks it (read only) and records when it last passed ("groupManagePassedAt": NULL until it passes; a refusal or a new
// Dispatch group clears it; for an MC in slice 2, a new key too). The group buttons show only while it is set. The main company's is on
// google_settings; each MC's on google_connections (used from slice 2). Additive.
// The rollback refuses once any company's test step has passed.
export class GoogleGroupManage1793850000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE google_settings ADD "groupManagePassedAt" timestamptz NULL`);
  await q.query(`ALTER TABLE google_connections ADD "groupManagePassedAt" timestamptz NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM google_settings WHERE "groupManagePassedAt" IS NOT NULL) OR EXISTS (SELECT 1 FROM google_connections WHERE "groupManagePassedAt" IS NOT NULL) AS used`);
  if (row?.used) throw new Error('Refusing to roll back: a Dispatch group Manager test has passed');
  await q.query(`ALTER TABLE google_connections DROP COLUMN "groupManagePassedAt"`);
  await q.query(`ALTER TABLE google_settings DROP COLUMN "groupManagePassedAt"`);
 }
}
