import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 80 slice 1 (approved Dec 17, 2026): Co-driver for claims. Its own switch and limits beside IT's (claude_settings and
 * claude_usage), each question's row marked with the conversation's kind and the report or claim it read, and whether what it
 * prepared was saved. A claim created or edited with fields Co-driver filled is marked on its event (claim_events."fromCoDriver").
 * Additive. The rollback refuses once a claims question was recorded, a claims setting changed or a change from Co-driver was saved.
 */
export class ClaimsCoDriver1793790000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE claude_settings ADD "claimsCoDriverOn" boolean NOT NULL DEFAULT false, ADD "claimsCoDriverLimit" integer NOT NULL DEFAULT 400,
      ADD "claimsCoDriverDaily" integer NOT NULL DEFAULT 60, ADD "claimsCoDriverVersion" integer NOT NULL DEFAULT 1`);
    await q.query(`ALTER TABLE claude_usage ADD "claimsCoDriver" integer NOT NULL DEFAULT 0, ADD "claimsCoDriverFailed" integer NOT NULL DEFAULT 0`);
    // Every row so far is IT's. An older API inserts without a kind and gets IT, as before.
    await q.query(`ALTER TABLE co_driver_uses ADD kind varchar(6) NOT NULL DEFAULT 'IT' CHECK (kind IN ('IT','CLAIMS')),
      ADD "claimId" uuid NULL REFERENCES claims(id) ON DELETE SET NULL, ADD "reportId" uuid NULL REFERENCES claim_reports(id) ON DELETE SET NULL,
      ADD prepared boolean NOT NULL DEFAULT false`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_page_check, ALTER COLUMN page TYPE varchar(12),
      ADD CONSTRAINT co_driver_uses_page_check CHECK (page IN ('TICKET','STEP','HELP_LIST','NONE','NEW_CLAIM','CLAIM'))`);
    await q.query(`ALTER TABLE claim_events ADD "fromCoDriver" boolean NOT NULL DEFAULT false`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM co_driver_uses WHERE kind = 'CLAIMS') OR EXISTS (SELECT 1 FROM claude_usage WHERE "claimsCoDriver" > 0 OR "claimsCoDriverFailed" > 0)
        OR EXISTS (SELECT 1 FROM claude_settings WHERE "claimsCoDriverVersion" > 1) OR EXISTS (SELECT 1 FROM claim_events WHERE "fromCoDriver")
      THEN RAISE EXCEPTION 'Co-driver for claims was used or set up; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE claim_events DROP COLUMN "fromCoDriver"`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_page_check, ALTER COLUMN page TYPE varchar(10),
      ADD CONSTRAINT co_driver_uses_page_check CHECK (page IN ('TICKET','STEP','HELP_LIST','NONE'))`);
    await q.query(`ALTER TABLE co_driver_uses DROP COLUMN prepared, DROP COLUMN "reportId", DROP COLUMN "claimId", DROP COLUMN kind`);
    await q.query(`ALTER TABLE claude_usage DROP COLUMN "claimsCoDriver", DROP COLUMN "claimsCoDriverFailed"`);
    await q.query(`ALTER TABLE claude_settings DROP COLUMN "claimsCoDriverOn", DROP COLUMN "claimsCoDriverLimit", DROP COLUMN "claimsCoDriverDaily", DROP COLUMN "claimsCoDriverVersion"`);
  }
}
