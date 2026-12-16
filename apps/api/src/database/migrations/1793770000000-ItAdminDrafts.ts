import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 76 slice 5 (section 68 parts 1 and 2, approved Dec 9 and Dec 15, 2026): the morning plan and the note and vendor
 * drafts each get a switch, off to start, and a count of this month's uses; they share the IT and admin limit with IT guide drafts.
 * Nothing a plan or a draft said is kept. Additive; the rollback refuses once a plan was written, a draft made or a switch turned on.
 */
export class ItAdminDrafts1793770000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE claude_settings ADD "planOn" boolean NOT NULL DEFAULT false, ADD "draftsOn" boolean NOT NULL DEFAULT false`);
    await q.query(`ALTER TABLE claude_usage ADD "plansWritten" integer NOT NULL DEFAULT 0, ADD "notesDrafted" integer NOT NULL DEFAULT 0`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM claude_usage WHERE "plansWritten" > 0 OR "notesDrafted" > 0) OR EXISTS (SELECT 1 FROM claude_settings WHERE "planOn" OR "draftsOn")
      THEN RAISE EXCEPTION 'Claude wrote a morning plan or a draft, or one was turned on; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE claude_usage DROP COLUMN "notesDrafted", DROP COLUMN "plansWritten"`);
    await q.query(`ALTER TABLE claude_settings DROP COLUMN "draftsOn", DROP COLUMN "planOn"`);
  }
}
