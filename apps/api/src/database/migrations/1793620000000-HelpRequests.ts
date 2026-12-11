import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 69 (designed Dec 9, 2026; decisions made Dec 9 with the suggested defaults; the user asked to build it Dec 10):
// IT help requests from Telegram.
// - help_settings: one row (answer target in business hours, private chats on, tickets per person per hour, mentions on,
//   Claude sorting unclear mentions on);
// - telegram_groups."helpOn": /it in a linked department or team group (on by default; drivers' claims groups never);
// - help_tickets (H-0001…, help_tickets_number_seq), help_messages, help_files and help_private_links (a one-time start
//   link, hashed, for answers sent privately from a team group);
// - the alert kinds IT_HELP_WAITING and IT_HELP_URGENT.
// The rollback refuses while any ticket, private link, changed setting, turned-off group or help alert exists.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT','INSURANCE_EXPIRING','IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM','EMERGENCY_SIGN_IN'`;
export class HelpRequests1793620000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE help_settings (id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
   "answerHours" integer NOT NULL DEFAULT 4 CHECK ("answerHours" BETWEEN 1 AND 40), "privateOn" boolean NOT NULL DEFAULT true,
   "perHour" integer NOT NULL DEFAULT 5 CHECK ("perHour" BETWEEN 1 AND 50), "mentionsOn" boolean NOT NULL DEFAULT true,
   "claudeSorts" boolean NOT NULL DEFAULT true, "claudeLimit" integer NOT NULL DEFAULT 300 CHECK ("claudeLimit" BETWEEN 0 AND 10000), version integer NOT NULL DEFAULT 1, "updatedBy" uuid, "updatedAt" timestamptz)`);
  await q.query(`INSERT INTO help_settings (id) VALUES (1)`);
  await q.query(`ALTER TABLE telegram_groups ADD COLUMN "helpOn" boolean NOT NULL DEFAULT true`);
  await q.query(`CREATE SEQUENCE help_tickets_number_seq`);
  await q.query(`CREATE TABLE help_tickets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number integer NOT NULL DEFAULT nextval('help_tickets_number_seq') UNIQUE,
   status varchar(12) NOT NULL CHECK (status IN ('ASKING','WAITING_IT','WAITING_THEM','DONE','CLOSED')),
   "closedHow" varchar(10) CHECK ("closedHow" IN ('FIXED','AUTO','NOT_IT','NOTHING','MANAGER')),
   kind varchar(12) CHECK (kind IN ('EMAIL','RINGCENTRAL','LOAD_BOARD','DEVICE','SIGN_IN','OTHER')),
   "suggestedKind" varchar(12), language varchar(8), urgent boolean NOT NULL DEFAULT false, mentioned boolean NOT NULL DEFAULT false,
   "sortedBy" varchar(8) CHECK ("sortedBy" IN ('RULES','CLAUDE')),
   "chatId" varchar(32) NOT NULL, "chatKind" varchar(10) NOT NULL CHECK ("chatKind" IN ('DEPARTMENT','TEAM','PRIVATE')),
   "groupId" uuid REFERENCES telegram_groups(id), "threadId" integer,
   "askerTelegramId" bigint NOT NULL, "askerUsername" varchar(32), "askerName" varchar(120),
   "askerUserId" uuid REFERENCES users(id) ON DELETE SET NULL, "askerMemberId" uuid REFERENCES dispatch_members(id) ON DELETE SET NULL,
   "matchedBy" varchar(10) NOT NULL DEFAULT 'NONE' CHECK ("matchedBy" IN ('STAFF','LINKED','USERNAME','NONE')),
   "askerMessageId" bigint, "botMessageId" bigint, "privateChatId" varchar(32),
   "dueAt" timestamptz, "waitingSince" timestamptz, "closedAt" timestamptz, "closedBy" uuid REFERENCES users(id) ON DELETE SET NULL,
   "linkedKind" varchar(16), "linkedId" uuid, "alertAt" timestamptz, "alertedAt" timestamptz, version integer NOT NULL DEFAULT 1,
   "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(), "lastActivityAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_help_tickets_closed" CHECK ((status IN ('DONE','CLOSED')) = ("closedAt" IS NOT NULL)))`);
  await q.query(`CREATE INDEX "IDX_help_tickets_open" ON help_tickets (status, "dueAt") WHERE status IN ('WAITING_IT','WAITING_THEM')`);
  await q.query(`CREATE INDEX "IDX_help_tickets_chat" ON help_tickets ("chatId", "botMessageId")`);
  await q.query(`CREATE INDEX "IDX_help_tickets_asker" ON help_tickets ("askerTelegramId", "createdAt")`);
  await q.query(`CREATE TABLE help_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "ticketId" uuid NOT NULL REFERENCES help_tickets(id) ON DELETE CASCADE,
   author varchar(6) NOT NULL CHECK (author IN ('ASKER','OTHER','IT','BOT','NOTE')), "userId" uuid REFERENCES users(id) ON DELETE SET NULL,
   "senderTelegramId" bigint, text text, hidden varchar(8) CHECK (hidden IN ('PASSWORD','CODE')), deleted boolean NOT NULL DEFAULT false,
   "telegramMessageId" bigint, "telegramChatId" varchar(32), delivery varchar(8) CHECK (delivery IN ('SENT','WAITING','FAILED')),
   "createdAt" timestamptz NOT NULL DEFAULT now(), CONSTRAINT "CHK_help_messages_hidden" CHECK (hidden IS NULL OR text IS NULL))`);
  await q.query(`CREATE INDEX "IDX_help_messages_ticket" ON help_messages ("ticketId", "createdAt")`);
  // A reply to the bot is matched by its chat and message number (section 69 review): an index, never a scan of every ticket.
  await q.query(`CREATE INDEX "IDX_help_messages_telegram" ON help_messages ("telegramChatId", "telegramMessageId") WHERE "telegramMessageId" IS NOT NULL`);
  await q.query(`CREATE TABLE help_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "ticketId" uuid NOT NULL REFERENCES help_tickets(id) ON DELETE CASCADE,
   "messageId" uuid REFERENCES help_messages(id) ON DELETE CASCADE, "fileId" varchar(255) NOT NULL, "contentType" varchar(32) NOT NULL CHECK ("contentType" IN ('image/jpeg','application/pdf')),
   "fileName" varchar(255), "byteSize" integer, "createdAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`CREATE TABLE help_private_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "ticketId" uuid NOT NULL REFERENCES help_tickets(id) ON DELETE CASCADE,
   "tokenHash" char(64) NOT NULL UNIQUE, "telegramUserId" bigint NOT NULL, "expiresAt" timestamptz NOT NULL, "consumedAt" timestamptz)`);
  // Claude sorting unclear mentions counts apart from claims (section 69: its own switch and limit).
  await q.query(`ALTER TABLE claude_usage ADD COLUMN "helpSorted" integer NOT NULL DEFAULT 0`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'IT_HELP_WAITING','IT_HELP_URGENT'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM help_tickets) OR EXISTS(SELECT 1 FROM help_private_links)
   OR EXISTS(SELECT 1 FROM help_settings WHERE "updatedAt" IS NOT NULL OR ("answerHours", "privateOn", "perHour", "mentionsOn", "claudeSorts", "claudeLimit") <> (4, true, 5, true, true, 300))
   OR EXISTS(SELECT 1 FROM claude_usage WHERE "helpSorted" > 0)
   OR EXISTS(SELECT 1 FROM telegram_groups WHERE NOT "helpOn")
   OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind IN ('IT_HELP_WAITING','IT_HELP_URGENT'))
   OR EXISTS(SELECT 1 FROM telegram_group_deliveries WHERE kind IN ('IT_HELP_WAITING','IT_HELP_URGENT')) AS found`);
  if (found.found) throw new Error('Refusing to roll back while help tickets, private links, changed help settings, a group with help off or help alerts exist.');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`ALTER TABLE claude_usage DROP COLUMN "helpSorted"`);
  await q.query(`DROP TABLE help_private_links, help_files, help_messages, help_tickets`);
  await q.query(`DROP SEQUENCE help_tickets_number_seq`);
  await q.query(`ALTER TABLE telegram_groups DROP COLUMN "helpOn"`);
  await q.query(`DROP TABLE help_settings`);
 }
}
