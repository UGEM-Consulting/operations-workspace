import { MigrationInterface, QueryRunner } from 'typeorm';
// Sections 60 and 61 (approved 2026-12-08). Section 60: a possible claim records which keyword found it and the word as written
// ("foundKeyword", "foundWord"); keywords may end in * and up to 100 are kept (the column was already a text array).
// Section 61 (the user authorized it 2026-12-08: "yes, send the text to Anthropic"): Claude reads the masked text of messages the
// keywords flag. claude_settings is one row only an administrator changes (on, ask only for claims, a monthly limit), apart from
// claim_settings so the claims manager's settings and the administrator's never clash on one version. claim_reports keeps what
// Claude was asked (the masked text, "aiSentText") and its answer, or why the keywords decided instead ("aiFallback").
// Additive: an older API ignores the columns and table. Its rollback refuses once Claude has answered, a report records a
// keyword, or an administrator changed the settings.
export class ClaimKeywordsClaude1793520000000 implements MigrationInterface {
 name = 'ClaimKeywordsClaude1793520000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claim_reports ADD COLUMN "foundKeyword" varchar(60) NULL, ADD COLUMN "foundWord" varchar(60) NULL,
   ADD COLUMN "aiSentText" text NULL, ADD COLUMN "aiAskedAt" timestamptz NULL, ADD COLUMN "aiAt" timestamptz NULL,
   ADD COLUMN "aiVerdict" varchar(8) NULL CONSTRAINT "CHK_claim_reports_ai_verdict" CHECK ("aiVerdict" IN ('CLAIM','NOT','UNSURE')),
   ADD COLUMN "aiKind" varchar(16) NULL CONSTRAINT "CHK_claim_reports_ai_kind" CHECK ("aiKind" IN ('CARGO','AUTO_LIABILITY','OWN_EQUIPMENT')),
   ADD COLUMN "aiSure" varchar(8) NULL CONSTRAINT "CHK_claim_reports_ai_sure" CHECK ("aiSure" IN ('HIGH','MEDIUM','LOW')),
   ADD COLUMN "aiSummary" varchar(200) NULL, ADD COLUMN "aiLanguage" varchar(40) NULL,
   ADD COLUMN "aiFallback" varchar(10) NULL CONSTRAINT "CHK_claim_reports_ai_fallback" CHECK ("aiFallback" IN ('TIMEOUT','ERROR','REFUSED','LIMIT','LOST'))`);
  await q.query(`ALTER TABLE claim_settings ALTER COLUMN keywords TYPE varchar(60)[]`);
  // Before this version * was an ordinary character; a keyword saved with one would now break the new rules and block every save
  // of the settings, so any * already saved is removed (keywords then match as the whole words they matched before).
  // Keeps the list's order (the first keyword that matches names the possible claim), dropping repeats after the first.
  await q.query(`UPDATE claim_settings SET keywords = ARRAY(SELECT word FROM (SELECT btrim(replace(t.word, '*', '')) AS word, min(t.at) AS at FROM unnest(keywords) WITH ORDINALITY AS t(word, at)
   GROUP BY 1) kept WHERE word <> '' ORDER BY at) WHERE EXISTS(SELECT 1 FROM unnest(keywords) AS word WHERE word LIKE '%*%')`);
  // Only calls still waiting, for the check for lost calls that runs after every Telegram check.
  await q.query(`CREATE INDEX "IDX_claim_reports_ai_waiting" ON claim_reports ("aiAskedAt") WHERE "aiAskedAt" IS NOT NULL AND "aiAt" IS NULL AND "aiFallback" IS NULL`);
  await q.query(`CREATE TABLE claude_settings (id smallint PRIMARY KEY CHECK (id = 1), "on" boolean NOT NULL DEFAULT false, "askOnlyClaims" boolean NOT NULL DEFAULT true,
   "monthlyLimit" integer NOT NULL DEFAULT 2000 CHECK ("monthlyLimit" BETWEEN 0 AND 100000), version integer NOT NULL DEFAULT 1,
   "updatedBy" uuid NULL, "updatedAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`INSERT INTO claude_settings (id) VALUES (1)`);
  // The month's use, kept apart from the reports: a possible claim merged into a report is deleted, but its Claude call still counts.
  await q.query(`CREATE TABLE claude_usage (month date PRIMARY KEY, asked integer NOT NULL DEFAULT 0, failed integer NOT NULL DEFAULT 0)`);
  // Section 64: a possible claim joined to a report is deleted, so its result is kept here first (a claim, since it joined one):
  // when it was found, the keyword and Claude's answer. No names, no message text.
  await q.query(`CREATE TABLE claim_keyword_merges (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "foundAt" timestamptz NOT NULL, "mergedAt" timestamptz NOT NULL DEFAULT now(),
   keyword varchar(60) NOT NULL, "aiVerdict" varchar(8) NULL, "aiFallback" varchar(10) NULL)`);
  await q.query(`CREATE INDEX "IDX_claim_keyword_merges_found" ON claim_keyword_merges ("foundAt")`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [{ found }] = await q.query(`SELECT EXISTS(SELECT 1 FROM claim_reports WHERE "aiAskedAt" IS NOT NULL OR "foundKeyword" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claude_settings WHERE version > 1) OR EXISTS(SELECT 1 FROM claude_usage) OR EXISTS(SELECT 1 FROM claim_keyword_merges)
   OR EXISTS(SELECT 1 FROM claim_settings, unnest(keywords) AS word WHERE length(word) > 40 OR word LIKE '%*') AS found`);
  if (found) throw new Error('Refusing rollback: Claude or the keywords have recorded answers, an administrator changed the Claude settings, or a keyword uses * or is longer than 40 characters.');
  await q.query(`DROP TABLE claim_keyword_merges`);
  await q.query(`DROP TABLE claude_usage`);
  await q.query(`DROP TABLE claude_settings`);
  await q.query(`ALTER TABLE claim_settings ALTER COLUMN keywords TYPE varchar(40)[]`);
  await q.query(`DROP INDEX "IDX_claim_reports_ai_waiting"`);
  await q.query(`ALTER TABLE claim_reports DROP COLUMN "aiFallback", DROP COLUMN "aiLanguage", DROP COLUMN "aiSummary", DROP COLUMN "aiSure", DROP COLUMN "aiKind",
   DROP COLUMN "aiVerdict", DROP COLUMN "aiAt", DROP COLUMN "aiAskedAt", DROP COLUMN "aiSentText", DROP COLUMN "foundWord", DROP COLUMN "foundKeyword"`);
 }
}
