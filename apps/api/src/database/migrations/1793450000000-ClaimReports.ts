import { MigrationInterface, QueryRunner } from 'typeorm';
// Claims from Telegram (Design System section 50 part 5, approved 2026-12-03).
// - claim_chats: every group the bot is in, whether it takes claim reports, and whose group it is (one driver, read from a
//   name like "Truck 112 · Sam Rivera" and confirmed by the manager, or something else). A new driver group turns on by itself.
// - claim_settings (one row): the keyword list, whether keywords count, and the driver-group name pattern.
// - claim_reports (R-0001…) with their messages and the Telegram file ids of their photos: only messages with /claim,
//   #claim, a report number or a keyword (and photos sent with them) are ever written; everything else is dropped at once.
// - the alert kind CLAIM_REPORT for the insurance and claims manager.
// The rollback refuses while any group, report or claim report alert exists.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED'`;
export class ClaimReports1793450000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE claim_settings (id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
   keywords varchar(40)[] NOT NULL DEFAULT ARRAY['damage','damaged','accident','crash','wet load','shortage','missing','hit','dent']::varchar(40)[],
   "keywordsOn" boolean NOT NULL DEFAULT true, "autoDriverGroups" boolean NOT NULL DEFAULT true, "driverPattern" varchar(80) NOT NULL DEFAULT 'Truck <number> · <driver>',
   version integer NOT NULL DEFAULT 1, "updatedBy" uuid NULL, "updatedAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`INSERT INTO claim_settings (id) VALUES (1)`);
  await q.query(`CREATE TABLE claim_chats (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "chatId" varchar(32) NOT NULL UNIQUE, title varchar(255) NULL,
   enabled boolean NOT NULL DEFAULT false, purpose varchar(10) NULL CHECK (purpose IN ('DRIVER','OTHER')),
   "driverName" varchar(120) NULL, "truckNumber" varchar(40) NULL, "mcId" uuid NULL REFERENCES mcs(id), "driverId" uuid NULL REFERENCES drivers(id),
   "autoEnabled" boolean NOT NULL DEFAULT false, "confirmedAt" timestamptz NULL, "confirmedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   "addedAt" timestamptz NOT NULL DEFAULT now(), "leftAt" timestamptz NULL, version integer NOT NULL DEFAULT 1, "updatedAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_claim_chats_driver" CHECK (purpose = 'DRIVER' OR ("driverName" IS NULL AND "truckNumber" IS NULL AND "driverId" IS NULL)))`);
  await q.query(`CREATE SEQUENCE claim_reports_number_seq`);
  await q.query(`CREATE TABLE claim_reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number integer NOT NULL UNIQUE DEFAULT nextval('claim_reports_number_seq'),
   "chatId" uuid NOT NULL REFERENCES claim_chats(id), how varchar(10) NOT NULL CHECK (how IN ('COMMAND','REPLY','HASHTAG','KEYWORD')), possible boolean NOT NULL DEFAULT false,
   status varchar(12) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','CLAIMED','ADDED','NOT_A_CLAIM')), "claimId" uuid NULL REFERENCES claims(id),
   reason varchar(500) NULL, "senderName" varchar(160) NULL, "senderUsername" varchar(40) NULL, "senderUserId" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   "driverName" varchar(120) NULL, "truckNumber" varchar(40) NULL, "mcId" uuid NULL REFERENCES mcs(id),
   "createdAt" timestamptz NOT NULL DEFAULT now(), "lastMessageAt" timestamptz NOT NULL DEFAULT now(), "decidedAt" timestamptz NULL, "decidedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   version integer NOT NULL DEFAULT 1,
   CONSTRAINT "CHK_claim_reports_claim" CHECK ((status IN ('CLAIMED','ADDED')) = ("claimId" IS NOT NULL)),
   CONSTRAINT "CHK_claim_reports_reason" CHECK (status <> 'NOT_A_CLAIM' OR reason IS NOT NULL))`);
  await q.query(`CREATE INDEX "IDX_claim_reports_status" ON claim_reports (status, possible, "lastMessageAt")`);
  await q.query(`CREATE TABLE claim_report_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "reportId" uuid NOT NULL REFERENCES claim_reports(id) ON DELETE CASCADE,
   "telegramMessageId" bigint NOT NULL, "mediaGroupId" varchar(64) NULL, text varchar(4096) NULL, "senderName" varchar(160) NULL, "sentAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   UNIQUE ("reportId", "telegramMessageId"))`);
  await q.query(`CREATE INDEX "IDX_claim_report_messages_album" ON claim_report_messages ("mediaGroupId") WHERE "mediaGroupId" IS NOT NULL`);
  await q.query(`CREATE TABLE claim_report_photos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "reportId" uuid NOT NULL REFERENCES claim_reports(id) ON DELETE CASCADE,
   "messageId" uuid NOT NULL REFERENCES claim_report_messages(id) ON DELETE CASCADE, "fileId" varchar(200) NOT NULL, "fileUniqueId" varchar(100) NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   UNIQUE ("reportId", "fileUniqueId"))`);
  await q.query(`ALTER TABLE claim_files ADD CONSTRAINT "FK_claim_files_report" FOREIGN KEY ("reportId") REFERENCES claim_reports(id)`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'CLAIM_REPORT'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM claim_chats) OR EXISTS(SELECT 1 FROM claim_reports)
   OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind = 'CLAIM_REPORT') OR EXISTS(SELECT 1 FROM claim_settings WHERE version > 1) AS found`);
  if (found.found) throw new Error('Refusing to roll back while claim groups, reports, their alerts or changed settings exist.');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`ALTER TABLE claim_files DROP CONSTRAINT "FK_claim_files_report"`);
  await q.query(`DROP TABLE claim_report_photos, claim_report_messages, claim_reports, claim_chats, claim_settings`);
  await q.query(`DROP SEQUENCE claim_reports_number_seq`);
 }
}
