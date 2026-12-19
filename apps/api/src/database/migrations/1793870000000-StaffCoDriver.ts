import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 81 slice 6 (part 8, approved Dec 17, 2026; built early, off, on the user's word Dec 19): Co-driver for staff, "Ask IT how".
 * - claude_settings: its own switch (off), limits (200 a month, 10 a person a day) and version, beside IT's and claims'.
 * - claude_usage: this month's staff questions and failures.
 * - co_driver_uses: kind STAFF (a staff question's row, never its words).
 * - it_guides: checklist STAFF, a guide IT writes for everyone, with its title (stepKey is a short slug of it).
 * - co_driver_staff_gaps: per month and topic, how many staff questions found no guide (a count, never the words).
 * - help_tickets: source CODRIVER (Send to IT; "WORKSPACE" in the sheet doesn't fit varchar(8)) and "requestKey", so the same
 *   answer sent twice finds the request already made.
 * Additive. The rollback refuses once Co-driver for staff was set up or used, a staff guide was written or a request was sent from it.
 */
export class StaffCoDriver1793870000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE claude_settings ADD "staffCoDriverOn" boolean NOT NULL DEFAULT false, ADD "staffCoDriverLimit" integer NOT NULL DEFAULT 200,
      ADD "staffCoDriverDaily" integer NOT NULL DEFAULT 10, ADD "staffCoDriverVersion" integer NOT NULL DEFAULT 1`);
    await q.query(`ALTER TABLE claude_usage ADD "staffCoDriver" integer NOT NULL DEFAULT 0, ADD "staffCoDriverFailed" integer NOT NULL DEFAULT 0`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_kind_check, ADD CONSTRAINT co_driver_uses_kind_check CHECK (kind IN ('IT','CLAIMS','STAFF'))`);
    // UNCOVERED: Claude read the matching staff guides and said none answers the question (it counted).
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_outcome_check,
      ADD CONSTRAINT co_driver_uses_outcome_check CHECK (outcome IN ('ANSWERED','TIMEOUT','ERROR','REFUSED','CUT_OFF','LIMIT','STOPPED','PARTIAL','UNCOVERED'))`);
    await q.query(`ALTER TABLE it_guides DROP CONSTRAINT it_guides_checklist_check, ADD CONSTRAINT it_guides_checklist_check CHECK (checklist IN ('SETUP','REMOVAL','HELP','STAFF'))`);
    await q.query(`ALTER TABLE it_guides ADD title varchar(120) NULL`);
    await q.query(`CREATE TABLE co_driver_staff_gaps (month date NOT NULL, topic varchar(12) NOT NULL, count integer NOT NULL DEFAULT 0, PRIMARY KEY (month, topic))`);
    await q.query(`ALTER TABLE help_tickets DROP CONSTRAINT "CHK_help_tickets_source",
      ADD CONSTRAINT "CHK_help_tickets_source" CHECK (source IN ('GROUP','PRIVATE','MENTION','FORWARD','TAG','MANUAL','KEYWORD','CODRIVER'))`);
    await q.query(`ALTER TABLE help_tickets ADD "requestKey" uuid NULL`);
    await q.query(`CREATE UNIQUE INDEX "UQ_help_tickets_requestKey" ON help_tickets ("requestKey") WHERE "requestKey" IS NOT NULL`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM co_driver_uses WHERE kind = 'STAFF') OR EXISTS (SELECT 1 FROM claude_usage WHERE "staffCoDriver" > 0 OR "staffCoDriverFailed" > 0)
        OR EXISTS (SELECT 1 FROM claude_settings WHERE "staffCoDriverVersion" > 1) OR EXISTS (SELECT 1 FROM it_guides WHERE checklist = 'STAFF')
        OR EXISTS (SELECT 1 FROM co_driver_staff_gaps) OR EXISTS (SELECT 1 FROM help_tickets WHERE source = 'CODRIVER')
      THEN RAISE EXCEPTION 'Co-driver for staff was set up or used; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`DROP INDEX "UQ_help_tickets_requestKey"`);
    await q.query(`ALTER TABLE help_tickets DROP COLUMN "requestKey"`);
    await q.query(`ALTER TABLE help_tickets DROP CONSTRAINT "CHK_help_tickets_source",
      ADD CONSTRAINT "CHK_help_tickets_source" CHECK (source IN ('GROUP','PRIVATE','MENTION','FORWARD','TAG','MANUAL','KEYWORD'))`);
    await q.query(`DROP TABLE co_driver_staff_gaps`);
    await q.query(`ALTER TABLE it_guides DROP COLUMN title`);
    await q.query(`ALTER TABLE it_guides DROP CONSTRAINT it_guides_checklist_check, ADD CONSTRAINT it_guides_checklist_check CHECK (checklist IN ('SETUP','REMOVAL','HELP'))`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_outcome_check,
      ADD CONSTRAINT co_driver_uses_outcome_check CHECK (outcome IN ('ANSWERED','TIMEOUT','ERROR','REFUSED','CUT_OFF','LIMIT','STOPPED','PARTIAL'))`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_kind_check, ADD CONSTRAINT co_driver_uses_kind_check CHECK (kind IN ('IT','CLAIMS'))`);
    await q.query(`ALTER TABLE claude_usage DROP COLUMN "staffCoDriver", DROP COLUMN "staffCoDriverFailed"`);
    await q.query(`ALTER TABLE claude_settings DROP COLUMN "staffCoDriverOn", DROP COLUMN "staffCoDriverLimit", DROP COLUMN "staffCoDriverDaily", DROP COLUMN "staffCoDriverVersion"`);
  }
}
