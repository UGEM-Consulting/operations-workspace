import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 74, IT keywords in group messages (approved Dec 14, 2026, authorizing the help bot to read every message in department
// and team groups with help on, keep for a moment one with a problem word, send its masked text to Claude and keep it as a
// possible request when Claude says it's a problem for IT):
// - help_settings: "keywordsOn" (off to start), "problemWords" (the one list) and "keywordLimit" (Claude's keyword checks a month,
//   apart from mention sorting; claude_usage."helpKeywords");
// - help_possible: a possible request (their words, the masked text Claude read, the word that found it, Claude's answer, the
//   group, the message time and who wrote it) until IT creates a request, adds it to one, marks it not IT's, or it is forgotten;
// - help_possible_outcomes: what became of each one, counts only (never who or what), for Settings and Reports;
// - help_password_seen: a group message with a problem word that looked like a password (the group and when only), counted in
//   IT's password notice;
// - help_group_notices: the one notice the bot posts in each group (by chat), each language once Telegram took it, retried after a failure;
// - help_tickets.source KEYWORD, and the alert kinds IT_HELP_POSSIBLE and IT_HELP_PASSWORD.
// The kinds before it include section 56's (ClaimsWorkflow1793660000000). The rollback refuses once any of these was used.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT','INSURANCE_EXPIRING','IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM','EMERGENCY_SIGN_IN','IT_HELP_WAITING','IT_HELP_URGENT','CLAIM_DUE','ACCIDENT_REPORTED','INCIDENT_ASKED'`;
export class HelpKeywords1793680000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE help_settings ADD COLUMN "keywordsOn" boolean NOT NULL DEFAULT false, ADD COLUMN "problemWords" varchar(60)[] NOT NULL DEFAULT '{}',
   ADD COLUMN "keywordLimit" integer NOT NULL DEFAULT 300 CHECK ("keywordLimit" BETWEEN 0 AND 10000)`);
  await q.query(`ALTER TABLE claude_usage ADD COLUMN "helpKeywords" integer NOT NULL DEFAULT 0`);
  await q.query(`ALTER TABLE help_tickets DROP CONSTRAINT IF EXISTS help_tickets_source_check,
   ADD CONSTRAINT "CHK_help_tickets_source" CHECK (source IN ('GROUP','PRIVATE','MENTION','FORWARD','TAG','MANUAL','KEYWORD'))`);
  await q.query(`CREATE TABLE help_possible (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   status varchar(8) NOT NULL CHECK (status IN ('CHECKING','WAITING')),
   "groupId" uuid NOT NULL REFERENCES telegram_groups(id), "chatId" varchar(32) NOT NULL, "threadId" integer, "telegramMessageId" bigint,
   "senderTelegramId" bigint NOT NULL, "senderUsername" varchar(32), "senderName" varchar(120),
   "askerUserId" uuid REFERENCES users(id) ON DELETE SET NULL, "askerMemberId" uuid REFERENCES dispatch_members(id) ON DELETE SET NULL,
   "matchedBy" varchar(10) NOT NULL DEFAULT 'NONE' CHECK ("matchedBy" IN ('STAFF','LINKED','USERNAME','NONE')),
   text varchar(4000) NOT NULL, "aiSentText" text, "foundKeyword" varchar(60) NOT NULL, "foundWord" varchar(60) NOT NULL,
   "aiVerdict" varchar(6) CHECK ("aiVerdict" IN ('IT','NOT','UNSURE')), "aiSure" varchar(6) CHECK ("aiSure" IN ('HIGH','MEDIUM','LOW')),
   "aiKind" varchar(12) CHECK ("aiKind" IN ('EMAIL','RINGCENTRAL','LOAD_BOARD','DEVICE','SIGN_IN','OTHER')), "aiBroken" boolean, "aiSummary" varchar(200),
   "aiFallback" varchar(10), "decidedBy" varchar(8) CHECK ("decidedBy" IN ('CLAUDE','RULES')), "suggestedKind" varchar(12),
   urgent boolean NOT NULL DEFAULT false, "messageAt" timestamptz NOT NULL, "lastMessageAt" timestamptz NOT NULL, "dueAt" timestamptz,
   "alertAt" timestamptz, "alertedAt" timestamptz, version integer NOT NULL DEFAULT 1, "createdAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`CREATE INDEX "IDX_help_possible_status" ON help_possible (status, "createdAt")`);
  await q.query(`CREATE INDEX "IDX_help_possible_sender" ON help_possible ("chatId", "senderTelegramId", "lastMessageAt")`);
  await q.query(`CREATE TABLE help_possible_outcomes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   outcome varchar(10) NOT NULL CHECK (outcome IN ('CREATED','ADDED','NOT_IT','FORGOTTEN','IGNORED','DROPPED')), urgent boolean NOT NULL DEFAULT false,
   "messageAt" timestamptz NOT NULL, "decidedAt" timestamptz NOT NULL DEFAULT now(), "ticketId" uuid REFERENCES help_tickets(id) ON DELETE SET NULL)`);
  await q.query(`CREATE INDEX "IDX_help_possible_outcomes_decided" ON help_possible_outcomes ("decidedAt")`);
  // messageId: the message that held it, so a reply to it never counts it again (UQ_help_password_seen).
  await q.query(`CREATE TABLE help_password_seen (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "groupId" uuid NOT NULL REFERENCES telegram_groups(id), "messageId" bigint,
   "seenAt" timestamptz NOT NULL DEFAULT now(), CONSTRAINT "UQ_help_password_seen" UNIQUE ("groupId", "messageId"))`);
  await q.query(`CREATE INDEX "IDX_help_password_seen_group" ON help_password_seen ("groupId", "seenAt")`);
  // languages: those Telegram took (en, ru, and ky once checked); failedAt: the last post that failed, tried again after an hour; sendingAt: a post under way.
  await q.query(`CREATE TABLE help_group_notices ("chatId" varchar(32) PRIMARY KEY, languages varchar(2)[] NOT NULL DEFAULT '{}', "postedAt" timestamptz, "failedAt" timestamptz, "sendingAt" timestamptz)`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'IT_HELP_POSSIBLE','IT_HELP_PASSWORD'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM help_possible) OR EXISTS(SELECT 1 FROM help_possible_outcomes) OR EXISTS(SELECT 1 FROM help_password_seen)
   OR EXISTS(SELECT 1 FROM help_group_notices) OR EXISTS(SELECT 1 FROM help_tickets WHERE source = 'KEYWORD') OR EXISTS(SELECT 1 FROM claude_usage WHERE "helpKeywords" > 0)
   OR EXISTS(SELECT 1 FROM help_settings WHERE "keywordsOn" OR cardinality("problemWords") > 0 OR "keywordLimit" <> 300)
   OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind IN ('IT_HELP_POSSIBLE','IT_HELP_PASSWORD'))
   OR EXISTS(SELECT 1 FROM telegram_group_deliveries WHERE kind = 'IT_HELP_POSSIBLE') AS used`);
  if (found?.used) throw new Error('Refusing to roll back: IT keyword reading was set up or used (possible requests, outcomes, password notices, group notices or keyword alerts exist)');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`DROP TABLE help_group_notices, help_password_seen, help_possible_outcomes, help_possible`);
  await q.query(`ALTER TABLE help_tickets DROP CONSTRAINT "CHK_help_tickets_source", ADD CONSTRAINT help_tickets_source_check CHECK (source IN ('GROUP','PRIVATE','MENTION','FORWARD','TAG','MANUAL'))`);
  await q.query(`ALTER TABLE claude_usage DROP COLUMN "helpKeywords"`);
  await q.query(`ALTER TABLE help_settings DROP COLUMN "keywordsOn", DROP COLUMN "problemWords", DROP COLUMN "keywordLimit"`);
 }
}
