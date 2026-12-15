import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 75, slice 3 (approved Dec 15, 2026, docs/workflow/sheets/section-75-mc-google-domains.md): one-click actions for
// emails at a connected MC's domain. Each connection gets what the main connection keeps in google_settings for its
// actions: the two Admin console ticks an administrator confirms (licenses assigned automatically in /Dispatch and
// /Support; outside forwarding off), with who and when, and when its test last showed the change role working
// ("changeRolePassedAt": NULL until a test's CHANGE_ROLE step passes; a new key clears it). The actions switch itself
// ("actionsOn") is slice 1's column.
// The rollback refuses once an MC's actions were turned on or a tick or a change-role pass was recorded.
export class GoogleMcActions1793750000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE google_connections ADD "licensesConfirmedAt" timestamptz NULL, ADD "licensesConfirmedBy" uuid NULL,
   ADD "forwardingOffConfirmedAt" timestamptz NULL, ADD "forwardingOffConfirmedBy" uuid NULL, ADD "changeRolePassedAt" timestamptz NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM google_connections WHERE "actionsOn" OR "licensesConfirmedAt" IS NOT NULL OR "forwardingOffConfirmedAt" IS NOT NULL
   OR "changeRolePassedAt" IS NOT NULL) AS used`);
  if (row?.used) throw new Error('Refusing to roll back: an MC’s Google actions were set up (turned on, ticked or tested)');
  await q.query(`ALTER TABLE google_connections DROP COLUMN "licensesConfirmedAt", DROP COLUMN "licensesConfirmedBy", DROP COLUMN "forwardingOffConfirmedAt",
   DROP COLUMN "forwardingOffConfirmedBy", DROP COLUMN "changeRolePassedAt"`);
 }
}
