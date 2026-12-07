import { MigrationInterface, QueryRunner } from 'typeorm';
// A claims helper in Telegram (Design System section 53, approved 2026-12-07).
// - claim_settings: a switch for each thing the bot does in the groups (the keyword question, What happened, the question about
//   photos sent soon after a report, the status line, the pinned how-to), the photos that help for each kind, the company's
//   accident first steps (none until the claims manager writes them) and the pinned message's words.
// - claim_reports: the kind tapped in the group and by whom, the bot's own report message (replying to it adds to the report),
//   when the claims manager first saw it (Received), and the answer to a keyword question.
// - claim_report_messages."senderTelegramId": who put each kept message in the report (its sender, or whoever replied /claim or
//   #R-… to it), so photos they send soon after can be asked about;
//   "via" says how a message was added (a reply to the bot's message, or a button).
// - claim_questions: a keyword question or a question about photos sent soon after a report, its buttons' choices, and for the
//   latter the Telegram file references held until someone answers (24 hours at most, then forgotten).
// - claim_chats: the pinned how-to's message and whether it is pinned, and when the bot last asked a keyword question there.
// - telegram_poll_state."waiterId" and "waiterUntil": which API instance keeps the waiting read open, so two instances (during a
//   deploy) don't keep ending each other's reads; the lease runs out on its own if that instance stops.
// The bot's message ids hold a negative number (minus the Unix time) while a send is on its way; one older than two minutes is
// taken as lost and sent again.
// Additive: an older API ignores every new column and table. The rollback refuses while any question, kind, bot message,
// pinned message or changed helper setting exists.
const PIN_TEXT = '📸 Damage, accident or a claim?\nWrite /claim and what happened, with photos in the same message. The bot answers with a report number like R-0012.\nTo add more later, reply to the bot’s message.\nNothing else in this chat is saved.';
const PHOTO_LISTS = {
 CARGO: ['The damage, close up and from further away', 'The BOL with the receiver’s notes', 'The seal and its number', 'Inside the trailer, before anything is moved'],
 AUTO_LIABILITY: ['Every vehicle, from all sides', 'License plates', 'The road, signs and where it happened', 'The police report number, if police came'],
 OWN_EQUIPMENT: ['The damage, close up and from further away', 'The whole truck or trailer, with its number', 'Where it happened'],
};
export class ClaimHelper1793480000000 implements MigrationInterface {
 name = 'ClaimHelper1793480000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claim_settings ADD COLUMN "askKeyword" boolean NOT NULL DEFAULT true, ADD COLUMN "askKind" boolean NOT NULL DEFAULT true,
   ADD COLUMN "askFollowUp" boolean NOT NULL DEFAULT true, ADD COLUMN "showStatus" boolean NOT NULL DEFAULT true, ADD COLUMN "pinOn" boolean NOT NULL DEFAULT true,
   ADD COLUMN "pinText" varchar(600) NOT NULL DEFAULT '${PIN_TEXT.replace(/'/g, "''")}',
   ADD COLUMN "accidentSteps" varchar(400) NULL, ADD COLUMN "photoLists" jsonb NOT NULL DEFAULT '${JSON.stringify(PHOTO_LISTS).replace(/'/g, "''")}'::jsonb`);
  await q.query(`ALTER TABLE claim_reports ADD COLUMN kind varchar(16) NULL CHECK (kind IN ('CARGO','AUTO_LIABILITY','OWN_EQUIPMENT','OTHER')), ADD COLUMN "kindBy" varchar(160) NULL,
   ADD COLUMN "kindClosedAt" timestamptz NULL, ADD COLUMN "firstStepsShown" boolean NOT NULL DEFAULT false,
   ADD COLUMN "botMessageId" bigint NULL, ADD COLUMN "botThreadId" bigint NULL, ADD COLUMN "receivedAt" timestamptz NULL,
   ADD COLUMN answer varchar(12) NULL CHECK (answer IN ('NEW','NOT_A_CLAIM')), ADD COLUMN "answeredBy" varchar(160) NULL, ADD COLUMN "answeredAt" timestamptz NULL`);
  await q.query(`CREATE INDEX "IDX_claim_reports_bot_message" ON claim_reports ("chatId", "botMessageId") WHERE "botMessageId" IS NOT NULL`);
  await q.query(`ALTER TABLE claim_report_messages ADD COLUMN "senderTelegramId" bigint NULL, ADD COLUMN via varchar(10) NULL CHECK (via IN ('BOT_REPLY','BUTTON'))`);
  await q.query(`CREATE TABLE claim_questions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind varchar(10) NOT NULL CHECK (kind IN ('KEYWORD','FOLLOW_UP')),
   "chatId" uuid NOT NULL REFERENCES claim_chats(id), "reportId" uuid NULL REFERENCES claim_reports(id) ON DELETE SET NULL, "threadId" bigint NULL,
   "replyTo" bigint NOT NULL, "botMessageId" bigint NULL, choices uuid[] NOT NULL DEFAULT '{}', "senderTelegramId" bigint NULL, "mediaGroupId" varchar(64) NULL, held jsonb NULL,
   answer varchar(12) NULL CHECK (answer IN ('NEW','ADD','NOT_A_CLAIM','NO','EXPIRED','HANDLED')), "answeredBy" varchar(160) NULL, "answeredAt" timestamptz NULL,
   "addedTo" uuid NULL REFERENCES claim_reports(id) ON DELETE SET NULL, "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_claim_questions_held" CHECK (held IS NULL OR (kind = 'FOLLOW_UP' AND answer IS NULL)))`);
  await q.query(`CREATE INDEX "IDX_claim_questions_open" ON claim_questions ("expiresAt") WHERE answer IS NULL`);
  await q.query(`ALTER TABLE claim_chats ADD COLUMN "lastQuestionAt" timestamptz NULL, ADD COLUMN "pinMessageId" bigint NULL,
   ADD COLUMN "pinState" varchar(8) NULL CHECK ("pinState" IN ('PINNED','POSTED')), ADD COLUMN "pinnedAt" timestamptz NULL, ADD COLUMN "pinFailedAt" timestamptz NULL`);
  await q.query(`ALTER TABLE telegram_poll_state ADD COLUMN "waiterId" uuid NULL, ADD COLUMN "waiterUntil" timestamptz NULL`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM claim_questions) OR EXISTS(SELECT 1 FROM claim_reports WHERE kind IS NOT NULL OR "botMessageId" IS NOT NULL OR answer IS NOT NULL OR "receivedAt" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_chats WHERE "pinMessageId" IS NOT NULL) OR EXISTS(SELECT 1 FROM claim_report_messages WHERE via IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_settings WHERE NOT ("askKeyword" AND "askKind" AND "askFollowUp" AND "showStatus" AND "pinOn") OR "accidentSteps" IS NOT NULL
    OR "pinText" <> $1 OR "photoLists" <> $2::jsonb) AS found`, [PIN_TEXT, JSON.stringify(PHOTO_LISTS)]);
  if (found.found) throw new Error('Refusing to roll back while claim questions, report kinds, the bot’s report messages, pinned messages or changed helper settings (switches, wording or photo lists) exist.');
  await q.query(`ALTER TABLE telegram_poll_state DROP COLUMN "waiterUntil", DROP COLUMN "waiterId"`);
  await q.query(`ALTER TABLE claim_chats DROP COLUMN "pinFailedAt", DROP COLUMN "pinnedAt", DROP COLUMN "pinState", DROP COLUMN "pinMessageId", DROP COLUMN "lastQuestionAt"`);
  await q.query(`DROP TABLE claim_questions`);
  await q.query(`ALTER TABLE claim_report_messages DROP COLUMN via, DROP COLUMN "senderTelegramId"`);
  await q.query(`DROP INDEX "IDX_claim_reports_bot_message"`);
  await q.query(`ALTER TABLE claim_reports DROP COLUMN "answeredAt", DROP COLUMN "answeredBy", DROP COLUMN answer, DROP COLUMN "receivedAt", DROP COLUMN "botThreadId", DROP COLUMN "botMessageId",
   DROP COLUMN "firstStepsShown", DROP COLUMN "kindClosedAt", DROP COLUMN "kindBy", DROP COLUMN kind`);
  await q.query(`ALTER TABLE claim_settings DROP COLUMN "photoLists", DROP COLUMN "accidentSteps", DROP COLUMN "pinText", DROP COLUMN "pinOn", DROP COLUMN "showStatus", DROP COLUMN "askFollowUp", DROP COLUMN "askKind", DROP COLUMN "askKeyword"`);
 }
}
