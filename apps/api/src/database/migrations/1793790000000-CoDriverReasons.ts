import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 81 slice 1 (approved Dec 17, 2026): why an answer wasn't useful (one of five reasons, and an optional note of up to 200
 * characters, never sent to Claude), and PARTIAL: a streamed answer stopped after some of it showed counts as used. Additive; the
 * rollback refuses once a reason or a partial answer was recorded.
 */
export class CoDriverReasons1793790000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE co_driver_uses ADD "notUsefulReason" varchar(20) NULL
      CHECK ("notUsefulReason" IN ('WRONG','DIDNT_FIX','MISSED_PAGE','UNSAFE','TOO_LONG')), ADD "notUsefulNote" varchar(200) NULL`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_outcome_check`);
    await q.query(`ALTER TABLE co_driver_uses ADD CONSTRAINT co_driver_uses_outcome_check CHECK (outcome IN ('ANSWERED','TIMEOUT','ERROR','REFUSED','CUT_OFF','LIMIT','STOPPED','PARTIAL'))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM co_driver_uses WHERE "notUsefulReason" IS NOT NULL OR "notUsefulNote" IS NOT NULL OR outcome = 'PARTIAL')
      THEN RAISE EXCEPTION 'A Co-driver reason or a partial answer was recorded; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_outcome_check`);
    await q.query(`ALTER TABLE co_driver_uses ADD CONSTRAINT co_driver_uses_outcome_check CHECK (outcome IN ('ANSWERED','TIMEOUT','ERROR','REFUSED','CUT_OFF','LIMIT','STOPPED'))`);
    await q.query(`ALTER TABLE co_driver_uses DROP COLUMN "notUsefulNote", DROP COLUMN "notUsefulReason"`);
  }
}
