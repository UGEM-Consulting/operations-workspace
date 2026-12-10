import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 66 (approved 2026-12-09): the claims bot speaks the driver's language, and the claims manager reads an English translation.
// claim_chats learns its driver's language: "languageMarks" holds one letter (e, r, k) for each of the driver's last 10 messages and
// "languageUserId" the one Telegram account being counted (with where it came from); nothing else of ordinary chat is kept: no text,
// no time, no sender per message. "languageHadText" says the driver has written text, after which Telegram's app language no longer
// counts. claim_reports and claim_questions keep the language they were written in. claim_settings."languageWords" holds the claims
// manager's own words in Russian and Kyrgyz (and which are Claude's drafts not checked yet). claim_report_messages get an English
// translation from Claude (masked text, as section 61), with its own monthly limit on claude_settings and counts on claude_usage.
// Additive: an older API ignores them (and writes reports with no language, read as English). Its rollback refuses once a group's
// language was being learned, a translation asked for, translations turned on or their limit changed, a draft made, or words saved.
export class ClaimLanguages1793550000000 implements MigrationInterface {
 name = 'ClaimLanguages1793550000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claim_chats ADD COLUMN language varchar(2) NULL CHECK (language IN ('en','ru','ky')), ADD COLUMN "languageMarks" varchar(10) NOT NULL DEFAULT '',
   ADD COLUMN "languageUserId" bigint NULL, ADD COLUMN "languageUserFrom" varchar(10) NULL CHECK ("languageUserFrom" IN ('LINK','CLAIM','FIRST')),
   ADD COLUMN "languageHadText" boolean NOT NULL DEFAULT false, ADD COLUMN "languageAt" timestamptz NULL`);
  await q.query(`ALTER TABLE claim_reports ADD COLUMN language varchar(5) NULL CHECK (language IN ('en','ru','ky','en+ru'))`);
  // Section 70 (approved 2026-12-09, deployed with section 66): a possible claim Claude closed as clearly not a claim, and when it was reopened.
  await q.query(`ALTER TABLE claim_reports ADD COLUMN "aiClosedAt" timestamptz NULL, ADD COLUMN "aiReopenedAt" timestamptz NULL`);
  await q.query(`ALTER TABLE claim_questions ADD COLUMN language varchar(5) NULL CHECK (language IN ('en','ru','ky','en+ru'))`);
  await q.query(`ALTER TABLE claim_settings ADD COLUMN "languageWords" jsonb NOT NULL DEFAULT '{}'::jsonb`);
  await q.query(`ALTER TABLE claim_report_messages ADD COLUMN "englishSent" text NULL, ADD COLUMN english text NULL, ADD COLUMN "englishAt" timestamptz NULL,
   ADD COLUMN "englishAskedAt" timestamptz NULL, ADD COLUMN "englishFallback" varchar(12) NULL`);
  // The translation check reads only messages not tried yet, of the last few days: this keeps it small as messages pile up.
  await q.query(`CREATE INDEX "IDX_claim_report_messages_untranslated" ON claim_report_messages ("createdAt") WHERE "englishAskedAt" IS NULL AND text IS NOT NULL`);
  // And the sweep for translations sent that never got an answer reads only those (a handful, of the last 30 days).
  await q.query(`CREATE INDEX "IDX_claim_report_messages_translating" ON claim_report_messages ("englishAskedAt") WHERE "englishSent" IS NOT NULL AND english IS NULL AND "englishFallback" IS NULL`);
  // translateOnSince: when translations were last turned on; only messages after it are ever said to have waited too long.
  await q.query(`ALTER TABLE claude_settings ADD COLUMN "translateOn" boolean NOT NULL DEFAULT false, ADD COLUMN "translateLimit" integer NOT NULL DEFAULT 3000 CHECK ("translateLimit" BETWEEN 0 AND 100000),
   ADD COLUMN "translateVersion" integer NOT NULL DEFAULT 1, ADD COLUMN "translateOnSince" timestamptz NULL`);
  await q.query(`ALTER TABLE claude_usage ADD COLUMN translated integer NOT NULL DEFAULT 0, ADD COLUMN drafted integer NOT NULL DEFAULT 0`);
 }

 async down(q: QueryRunner): Promise<void> {
  // A report's or question's language only says how the bot wrote it: losing it on rollback reads them as English, as before.
  const [{ found }] = await q.query(`SELECT EXISTS(SELECT 1 FROM claim_chats WHERE language IS NOT NULL OR "languageMarks" <> '' OR "languageUserId" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_reports WHERE "aiClosedAt" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_settings WHERE "languageWords" <> '{}'::jsonb) OR EXISTS(SELECT 1 FROM claim_report_messages WHERE "englishAskedAt" IS NOT NULL OR "englishFallback" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claude_settings WHERE "translateOn" OR "translateLimit" <> 3000 OR "translateVersion" <> 1) OR EXISTS(SELECT 1 FROM claude_usage WHERE translated > 0 OR drafted > 0) AS found`);
  if (found) throw new Error('Refusing rollback: a claims group learned its language, or translations or language words were recorded.');
  await q.query(`ALTER TABLE claude_usage DROP COLUMN drafted, DROP COLUMN translated`);
  await q.query(`ALTER TABLE claude_settings DROP COLUMN "translateOnSince", DROP COLUMN "translateVersion", DROP COLUMN "translateLimit", DROP COLUMN "translateOn"`);
  await q.query(`DROP INDEX "IDX_claim_report_messages_translating"`);
  await q.query(`DROP INDEX "IDX_claim_report_messages_untranslated"`);
  await q.query(`ALTER TABLE claim_report_messages DROP COLUMN "englishFallback", DROP COLUMN "englishAskedAt", DROP COLUMN "englishAt", DROP COLUMN english, DROP COLUMN "englishSent"`);
  await q.query(`ALTER TABLE claim_settings DROP COLUMN "languageWords"`);
  await q.query(`ALTER TABLE claim_questions DROP COLUMN language`);
  await q.query(`ALTER TABLE claim_reports DROP COLUMN "aiReopenedAt", DROP COLUMN "aiClosedAt", DROP COLUMN language`);
  await q.query(`ALTER TABLE claim_chats DROP COLUMN "languageAt", DROP COLUMN "languageHadText", DROP COLUMN "languageUserFrom", DROP COLUMN "languageUserId", DROP COLUMN "languageMarks", DROP COLUMN language`);
 }
}
