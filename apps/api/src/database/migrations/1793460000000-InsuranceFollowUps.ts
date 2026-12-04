import { MigrationInterface, QueryRunner } from 'typeorm';
// The rest of section 50 (Design System, approved 2026-12-03):
// - insurance_reminders (recordId: a COI's MC, so a re-scan with the same date isn't reminded again; or the policy): each COI or policy reminder step reached (30 and 7 days before, and the day), once per expiration
//   date, so a renewed document with a new date is reminded about again; the alert kind INSURANCE_EXPIRING.
// - claim_reports."senderMemberId": a dispatcher recognised by the Telegram username on their record.
// - claim_report_photos holds PDFs sent in Telegram too ("contentType", "fileName").
// The rollback refuses while any reminder, recognised sender, PDF or reminder alert exists.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT'`;
export class InsuranceFollowUps1793460000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE insurance_reminders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind varchar(10) NOT NULL CHECK (kind IN ('COI','POLICY')),
   "recordId" uuid NOT NULL, "expiresOn" date NOT NULL, step integer NOT NULL CHECK (step IN (30, 7, 0)), "createdAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "UQ_insurance_reminders_step" UNIQUE (kind, "recordId", "expiresOn", step))`);
  await q.query(`ALTER TABLE claim_reports ADD COLUMN "senderMemberId" uuid NULL REFERENCES dispatch_members(id)`);
  await q.query(`ALTER TABLE claim_report_photos ADD COLUMN "contentType" varchar(30) NOT NULL DEFAULT 'image/jpeg' CHECK ("contentType" IN ('image/jpeg','application/pdf')),
   ADD COLUMN "fileName" varchar(160) NULL`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'INSURANCE_EXPIRING'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM insurance_reminders) OR EXISTS(SELECT 1 FROM claim_reports WHERE "senderMemberId" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_report_photos WHERE "contentType" <> 'image/jpeg') OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind = 'INSURANCE_EXPIRING') AS found`);
  if (found.found) throw new Error('Refusing to roll back while insurance reminders, recognised senders, PDFs from Telegram or reminder alerts exist.');
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`ALTER TABLE claim_report_photos DROP COLUMN "fileName", DROP COLUMN "contentType"`);
  await q.query(`ALTER TABLE claim_reports DROP COLUMN "senderMemberId"`);
  await q.query(`DROP TABLE insurance_reminders`);
 }
}
