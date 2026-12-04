import { MigrationInterface, QueryRunner } from 'typeorm';

// Which bot the stored read position belongs to (Dec 4, 2026: production's bot will be replaced with one whose name isn't
// about hiring). Each bot numbers its updates separately, so a position kept from another bot could skip every message
// of the new one. The poller compares this with the bot whose token it runs with and starts over when it differs.
//
// The migration records the bot the API runs with as it deploys (start-render runs migrations with the API's settings): the
// stored position was read with that bot, as long as the token isn't replaced in the same deploy. Swap a token only once
// this version is the only one running. Without a token (Telegram off, tests) it stays NULL, and the first check records
// the bot then. Only the number before the colon is read; the token itself is never stored or logged. Additive: an older
// API reading the table ignores the column.
export class TelegramPollBot1793470000000 implements MigrationInterface {
 name = 'TelegramPollBot1793470000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE telegram_poll_state ADD COLUMN "botId" varchar(20) NULL`);
  const botId = /^(\d{1,20}):/.exec(process.env.TELEGRAM_BOT_TOKEN ?? '')?.[1] ?? null;
  if (botId) await q.query(`UPDATE telegram_poll_state SET "botId" = $1`, [botId]);
 }

 // Dropping it only forgets which bot the position belongs to.
 async down(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE telegram_poll_state DROP COLUMN "botId"`);
 }
}
