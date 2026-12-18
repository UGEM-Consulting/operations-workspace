import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 81 slice 5 (part 6, approved Dec 17, 2026): Draft a reply in the asker's language. claude_settings."coDriverReplies" (off to
 * start) and, on co_driver_uses, "replyDraft" for a draft (it counts as a question; the draft itself is never kept). Additive; the
 * rollback refuses once a draft was asked for or Reply drafts was turned on.
 */
export class CoDriverReplies1793860000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE claude_settings ADD COLUMN "coDriverReplies" boolean NOT NULL DEFAULT false`);
    await q.query(`ALTER TABLE co_driver_uses ADD COLUMN "replyDraft" boolean NOT NULL DEFAULT false`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM co_driver_uses WHERE "replyDraft") OR EXISTS (SELECT 1 FROM claude_settings WHERE "coDriverReplies")
      THEN RAISE EXCEPTION 'Co-driver drafted a reply; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE co_driver_uses DROP COLUMN "replyDraft"`);
    await q.query(`ALTER TABLE claude_settings DROP COLUMN "coDriverReplies"`);
  }
}
