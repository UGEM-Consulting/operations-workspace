import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 65 (approved 2026-12-09): a group the bot left, and the same group coming back. On production a truck group showed twice
// after the bot was removed and added back (making the bot an admin can turn a small group into a supergroup with a new id, and a
// bot that isn't in the group doesn't hear the move). A new group named exactly like one group the bot left in the last 90 days
// is marked as looking like it ("looksLikeId"), and once the claims manager presses Continue it, continues it: "continuesFromId" names
// the earlier record and "continuedAt" when (its reports move to it). Additive: an older API ignores them. Its rollback refuses while
// any group continues another or is marked. claim_reports."movedFromChatId" records which reports came from the earlier group, so
// Not the same group? moves back only those (never reports started in the new group).
export class ClaimGroupReturns1793530000000 implements MigrationInterface {
 name = 'ClaimGroupReturns1793530000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claim_chats ADD COLUMN "continuesFromId" uuid NULL REFERENCES claim_chats(id) ON DELETE SET NULL, ADD COLUMN "continuedAt" timestamptz NULL,
   ADD COLUMN "looksLikeId" uuid NULL REFERENCES claim_chats(id) ON DELETE SET NULL`);
  await q.query(`ALTER TABLE claim_reports ADD COLUMN "movedFromChatId" uuid NULL REFERENCES claim_chats(id) ON DELETE SET NULL`);
  await q.query(`CREATE UNIQUE INDEX "UQ_claim_chats_continues" ON claim_chats ("continuesFromId") WHERE "continuesFromId" IS NOT NULL`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [{ found }] = await q.query(`SELECT EXISTS(SELECT 1 FROM claim_chats WHERE "continuesFromId" IS NOT NULL OR "looksLikeId" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_reports WHERE "movedFromChatId" IS NOT NULL) AS found`);
  if (found) throw new Error('Refusing rollback: a claims group continues, or looks like, an earlier one.');
  await q.query(`DROP INDEX "UQ_claim_chats_continues"`);
  await q.query(`ALTER TABLE claim_reports DROP COLUMN "movedFromChatId"`);
  await q.query(`ALTER TABLE claim_chats DROP COLUMN "looksLikeId", DROP COLUMN "continuedAt", DROP COLUMN "continuesFromId"`);
 }
}
