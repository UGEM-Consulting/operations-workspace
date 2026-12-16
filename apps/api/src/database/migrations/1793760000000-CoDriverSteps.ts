import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 76 slice 4: Co-driver on a checklist step and on the Help list. A question's row records the setup or removal it read
 * and which step (the person is never named in it), so Save as a note can check the answer was about that step. A saved answer
 * is an activity entry on the setup or removal (event CO_DRIVER_NOTE), as the activity tables take any event name.
 * Additive; the rollback refuses once a question read a step or an answer was saved on one.
 */
export class CoDriverSteps1793760000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE co_driver_uses ADD "setupId" uuid NULL REFERENCES it_onboarding_requests(id) ON DELETE SET NULL,
      ADD "removalId" uuid NULL REFERENCES it_removal_requests(id) ON DELETE SET NULL, ADD "stepKey" varchar(40) NULL,
      ADD CONSTRAINT co_driver_uses_one_step CHECK ("setupId" IS NULL OR "removalId" IS NULL)`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM co_driver_uses WHERE "setupId" IS NOT NULL OR "removalId" IS NOT NULL OR page IN ('STEP', 'HELP_LIST'))
        OR EXISTS (SELECT 1 FROM it_onboarding_activity WHERE event = 'CO_DRIVER_NOTE') OR EXISTS (SELECT 1 FROM it_removal_activity WHERE event = 'CO_DRIVER_NOTE')
      THEN RAISE EXCEPTION 'Co-driver read a checklist step or the Help list, or saved a note on a step; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE co_driver_uses DROP CONSTRAINT co_driver_uses_one_step, DROP COLUMN "stepKey", DROP COLUMN "removalId", DROP COLUMN "setupId"`);
  }
}
