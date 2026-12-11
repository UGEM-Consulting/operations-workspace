import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 73, IT requests from everywhere (approved Dec 11, 2026, authorizing the bot to keep forwarded messages and the one
// message a tag replies to):
// - help_tickets.source: GROUP and PRIVATE (/it), MENTION, FORWARD (forwarded to the bot), TAG (a reply that tags IT) or
//   MANUAL (added by IT); NULL for tickets from before, read as their chat and mentioned. A ticket added by hand has no chat
//   and no Telegram account (chatKind NONE, chatId and askerTelegramId empty).
// - quiet: answers are notes (IT forwarded it, or it was added by hand); contactTelegramId: who may tap and gets answers
//   (whoever forwarded it, else the asker); forwardedBy, flaggedBy (the tagger), askedHow and askedAt (when they asked:
//   the original message's time when IT forwarded it, or what IT typed), firstAnswerAt (for the numbers), startedAt (In
//   progress on the board), addedFixed (added as Already fixed), confirmedBy and confirmedAt (This is them).
// - help_messages.direct: a note that IT answered them directly (counts as the first answer of a quiet ticket).
// - help_telegram_people: a Telegram account IT remembered for a person (Pick someone else), deleted with the person.
// - help_pending_comments: a forwarder's comment waiting up to 2 minutes for the forwards that follow it (any API instance reads it).
// The rollback refuses once any of these was used.
export class HelpEverywhere1793650000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE help_tickets ALTER COLUMN "chatId" DROP NOT NULL, ALTER COLUMN "askerTelegramId" DROP NOT NULL,
   DROP CONSTRAINT IF EXISTS "help_tickets_chatKind_check", DROP CONSTRAINT IF EXISTS "help_tickets_matchedBy_check",
   ADD CONSTRAINT "CHK_help_tickets_chat_kind" CHECK ("chatKind" IN ('DEPARTMENT','TEAM','PRIVATE','NONE')),
   ADD CONSTRAINT "CHK_help_tickets_matched_by" CHECK ("matchedBy" IN ('STAFF','LINKED','USERNAME','NONE','CONFIRMED')),
   ADD COLUMN source varchar(8) CHECK (source IN ('GROUP','PRIVATE','MENTION','FORWARD','TAG','MANUAL')),
   ADD COLUMN quiet boolean NOT NULL DEFAULT false, ADD COLUMN "contactTelegramId" bigint,
   ADD COLUMN "forwardedBy" uuid REFERENCES users(id) ON DELETE SET NULL,
   ADD COLUMN "flaggedByName" varchar(120), ADD COLUMN "flaggedByTelegramId" bigint,
   ADD COLUMN "askedHow" varchar(8) CHECK ("askedHow" IN ('TELEGRAM','CALL','PERSON','EMAIL','OTHER')), ADD COLUMN "askedAt" timestamptz,
   ADD COLUMN "firstAnswerAt" timestamptz, ADD COLUMN "startedAt" timestamptz, ADD COLUMN "addedFixed" boolean NOT NULL DEFAULT false,
   ADD COLUMN "confirmedBy" uuid REFERENCES users(id) ON DELETE SET NULL, ADD COLUMN "confirmedAt" timestamptz,
   ADD CONSTRAINT "CHK_help_tickets_chat" CHECK (("chatKind" = 'NONE') = ("chatId" IS NULL))`);
  await q.query(`CREATE INDEX "IDX_help_tickets_forward" ON help_tickets ("forwardedBy", "createdAt") WHERE source = 'FORWARD'`);
  await q.query(`ALTER TABLE help_messages ADD COLUMN direct boolean NOT NULL DEFAULT false`);
  await q.query(`CREATE TABLE help_pending_comments ("telegramId" bigint PRIMARY KEY, text varchar(4000) NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`CREATE TABLE help_telegram_people ("telegramId" bigint PRIMARY KEY,
   "memberId" uuid REFERENCES dispatch_members(id) ON DELETE CASCADE, "userId" uuid REFERENCES users(id) ON DELETE CASCADE,
   "createdBy" uuid REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_help_telegram_people_one" CHECK (("memberId" IS NULL) <> ("userId" IS NULL)))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM help_telegram_people) OR EXISTS(SELECT 1 FROM help_messages WHERE direct)
   OR EXISTS(SELECT 1 FROM help_pending_comments)
   OR EXISTS(SELECT 1 FROM help_tickets WHERE source IS NOT NULL OR "chatKind" = 'NONE' OR "matchedBy" = 'CONFIRMED' OR quiet OR "startedAt" IS NOT NULL
     OR "firstAnswerAt" IS NOT NULL OR "askedAt" IS NOT NULL OR "askedHow" IS NOT NULL OR "addedFixed" OR "contactTelegramId" IS NOT NULL) AS used`);
  if (found?.used) throw new Error('Refusing to roll back: forwarded, tagged or hand-added help requests, confirmed people or remembered Telegram accounts are recorded');
  await q.query(`DROP TABLE help_pending_comments`);
  await q.query(`DROP TABLE help_telegram_people`);
  await q.query(`ALTER TABLE help_messages DROP COLUMN direct`);
  await q.query(`DROP INDEX "IDX_help_tickets_forward"`);
  await q.query(`ALTER TABLE help_tickets DROP CONSTRAINT "CHK_help_tickets_chat", DROP CONSTRAINT "CHK_help_tickets_chat_kind", DROP CONSTRAINT "CHK_help_tickets_matched_by",
   DROP COLUMN source, DROP COLUMN quiet, DROP COLUMN "contactTelegramId", DROP COLUMN "forwardedBy", DROP COLUMN "flaggedByName", DROP COLUMN "flaggedByTelegramId",
   DROP COLUMN "askedHow", DROP COLUMN "askedAt", DROP COLUMN "firstAnswerAt", DROP COLUMN "startedAt", DROP COLUMN "addedFixed", DROP COLUMN "confirmedBy", DROP COLUMN "confirmedAt",
   ADD CONSTRAINT "help_tickets_chatKind_check" CHECK ("chatKind" IN ('DEPARTMENT','TEAM','PRIVATE')),
   ADD CONSTRAINT "help_tickets_matchedBy_check" CHECK ("matchedBy" IN ('STAFF','LINKED','USERNAME','NONE')),
   ALTER COLUMN "chatId" SET NOT NULL, ALTER COLUMN "askerTelegramId" SET NOT NULL`);
 }
}
