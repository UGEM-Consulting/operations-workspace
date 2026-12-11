import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 71 part 3, one-click actions on IT's checklists (designed Dec 9, 2026; decisions Dec 10; the user approved building
// them, Google write access for the main domain included, Dec 11, 2026). Part A: Create, Archive, Suspend, Restore, and
// Sign out and set a new password for a kept email.
// - google_settings."actionsOn": the switch, off until an administrator turns it on;
// - the two settings Google's Directory can't show, confirmed by an administrator with who and when: licenses are given
//   automatically in /Dispatch and /Support (Create waits for it), and automatic forwarding outside the company is off.
// No key to users (as "updatedBy"): a TRUNCATE users CASCADE must never empty google_settings.
// Every action is written in the checklist's own activity (GOOGLE_ACTION). The rollback refuses once actions were turned
// on, a setting was confirmed or an action was recorded.
export class GoogleActions1793670000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE google_settings ADD "actionsOn" boolean NOT NULL DEFAULT false,
   ADD "licensesConfirmedAt" timestamptz, ADD "licensesConfirmedBy" uuid,
   ADD "forwardingOffConfirmedAt" timestamptz, ADD "forwardingOffConfirmedBy" uuid`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT "actionsOn" OR "licensesConfirmedAt" IS NOT NULL OR "forwardingOffConfirmedAt" IS NOT NULL
   OR EXISTS (SELECT 1 FROM it_onboarding_activity WHERE event = 'GOOGLE_ACTION') OR EXISTS (SELECT 1 FROM it_removal_activity WHERE event = 'GOOGLE_ACTION') AS used
   FROM google_settings WHERE id = 1`);
  if (row?.used) throw new Error('Refusing to roll back: Google actions were turned on, a setting was confirmed or an action was recorded');
  await q.query(`ALTER TABLE google_settings DROP COLUMN "actionsOn", DROP COLUMN "licensesConfirmedAt", DROP COLUMN "licensesConfirmedBy",
   DROP COLUMN "forwardingOffConfirmedAt", DROP COLUMN "forwardingOffConfirmedBy"`);
 }
}
