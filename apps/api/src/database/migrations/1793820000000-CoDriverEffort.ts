import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 81 slice 3 (approved Dec 17, 2026): how hard Co-driver thinks. Settings › Claude › Co-driver's Thinking (LOW is Quick, as
 * before; MEDIUM is Careful), and on each use the effort it was answered at and whether it was Ask again, more carefully. Additive;
 * the rollback refuses once a Careful question exists.
 */
export class CoDriverEffort1793820000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE claude_settings ADD COLUMN "coDriverEffort" varchar(10) NOT NULL DEFAULT 'LOW' CHECK ("coDriverEffort" IN ('LOW','MEDIUM'))`);
    await q.query(`ALTER TABLE co_driver_uses ADD COLUMN effort varchar(10) CHECK (effort IN ('LOW','MEDIUM')), ADD COLUMN "askedAgain" boolean NOT NULL DEFAULT false`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM co_driver_uses WHERE effort = 'MEDIUM' OR "askedAgain") OR EXISTS (SELECT 1 FROM claude_settings WHERE "coDriverEffort" <> 'LOW')
      THEN RAISE EXCEPTION 'Co-driver was asked to think carefully; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE co_driver_uses DROP COLUMN "askedAgain", DROP COLUMN effort`);
    await q.query(`ALTER TABLE claude_settings DROP COLUMN "coDriverEffort"`);
  }
}
