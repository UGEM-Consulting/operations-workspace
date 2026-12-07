import { MigrationInterface, QueryRunner } from 'typeorm';

// Which bot the stored read position belongs to (Dec 4, 2026: production's bot will be replaced with one whose name isn't
// about hiring). Each bot numbers its updates separately, so a position kept from another bot could skip every message
// of the new one. The poller compares this with the bot whose token it runs with and starts over when it differs.
//
// It starts NULL: the token may already have been replaced before this version deploys (production's was, on Dec 4, 2026),
// so the bot running now says nothing about whose position is stored. The first check finds out by itself
// (UpdatesService.foreignPosition: an unread update far below the stored position means another bot's) and records the bot.
// Additive: an older API reading the table ignores the column.
export class TelegramPollBot1793470000000 implements MigrationInterface {
 name = 'TelegramPollBot1793470000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE telegram_poll_state ADD COLUMN "botId" varchar(20) NULL`);
 }

 // Dropping it only forgets which bot the position belongs to.
 async down(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE telegram_poll_state DROP COLUMN "botId"`);
 }
}
