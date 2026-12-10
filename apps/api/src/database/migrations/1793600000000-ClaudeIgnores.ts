import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 70, after the staging test (Dec 10, 2026): a flagged message Claude is highly sure isn't a claim is ignored like any other
 * chat message, so nothing of it is kept; only how many there were, per month (claude_usage.ignored), for Settings › Claude.
 */
export class ClaudeIgnores1793600000000 implements MigrationInterface {
 name = 'ClaudeIgnores1793600000000';
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claude_usage ADD COLUMN ignored integer NOT NULL DEFAULT 0`);
  // Only the count: reports the first version closed into Done are turned into ignored by the bot (ClaimBot.ignoreFirstVersion), on
  // every check, so one an older instance closes during the deploy goes too, and this migration stays additive. The partial index keeps
  // that check from reading the whole table: it holds only such reports, so it is almost always empty.
  await q.query(`CREATE INDEX "IDX_claim_reports_closed_by_claude" ON claim_reports (id) WHERE "aiClosedAt" IS NOT NULL AND "aiReopenedAt" IS NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [{ n }]: { n: number }[] = await q.query(`SELECT count(*)::int AS n FROM claude_usage WHERE ignored > 0`);
  if (n) throw new Error('Refusing to roll back ClaudeIgnores: Claude has ignored messages, and the count would be lost.');
  await q.query(`DROP INDEX "IDX_claim_reports_closed_by_claude"`);
  await q.query(`ALTER TABLE claude_usage DROP COLUMN ignored`);
 }
}
