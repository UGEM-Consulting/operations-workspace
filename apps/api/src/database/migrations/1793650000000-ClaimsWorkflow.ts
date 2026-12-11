import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 56 (designed Dec 8, 2026, redrawn Dec 10, approved Dec 11): the claims workflow.
// - claims: key dates (formal claim received, insurer notified and how, respond by and what is due, and the next one), the
//   footage asked for ("footageAskedAt", when: at the start, or when an edit made it an accident or our truck; never an import or an older claim) and marked saved, the insurer's reserve, why the driver is charged with when and how they were told and a dispute,
//   the linked Safety incident and the ask to record one, when the Accident alert went, a litigation hold, and
//   "evidenceVersion" (1: the lists before section 56, kept by claims already filed; 2: the fuller lists);
// - the statuses DENIED, IN_SUIT, RECOVERING and REOPENED;
// - claim_reports."accidentAlertedAt", so Safety's Accident alert goes once per report and the claim it becomes;
// - claim_correspondence: letters and emails sent or received outside the workspace, with an optional PDF on the claim;
// - insurance_reminders for claim dates (CLAIM_RESPOND 7, 1 and 0 days before; CLAIM_FOOTAGE at the start and after 12 hours);
// - the alert kinds CLAIM_DUE (to the claims manager), ACCIDENT_REPORTED (Safety) and INCIDENT_ASKED (the driver's Safety
//   Manager), and the Safety notice CLAIM_ACCIDENT_TO_RECORD.
// The rollback refuses once any of these is used.
const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE','LB_SEAT_WAITING','LB_SEAT_ASKED','CLAIM_REPORT','INSURANCE_EXPIRING','IT_SIGN_IN_WAITING','IT_ACCOUNT_WAITING','IT_REMOVAL_OVERDUE','IT_OVERDUE_TO_GM','EMERGENCY_SIGN_IN','IT_HELP_WAITING','IT_HELP_URGENT'`;
const PORTAL_KINDS = `'IT_ONBOARDING_COMPLETED','IT_REMOVAL_COMPLETED','IT_SUSPEND_COMPLETED','IT_RESTORE_COMPLETED','IT_ACCOUNT_COMPLETED','IT_SEAT_DONE','DRIVER_APPLICATION_SENT','DRIVER_RENEWAL_SENT','ACKNOWLEDGEMENT_SIGNED','DRIVER_DISPATCH_CHANGED','DRIVER_LEFT_GROUP'`;
const STATUSES = `'OPEN','FILED','SETTLED','CLOSED','DISMISSED'`;
export class ClaimsWorkflow1793650000000 implements MigrationInterface {
 name = 'ClaimsWorkflow1793650000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claims
   ADD COLUMN "receivedOn" date NULL, ADD COLUMN "insurerNotifiedOn" date NULL, ADD COLUMN "insurerNotifiedHow" varchar(120) NULL,
   ADD COLUMN "respondBy" date NULL, ADD COLUMN "respondWhat" varchar(160) NULL, ADD COLUMN "nextRespondBy" date NULL, ADD COLUMN "nextRespondWhat" varchar(160) NULL,
   ADD COLUMN "footageAskedAt" timestamptz NULL, ADD COLUMN "footageSavedAt" timestamptz NULL, ADD COLUMN "footageSavedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, ADD COLUMN "footageNote" varchar(200) NULL,
   ADD COLUMN "reserveAmount" numeric(12,2) NULL CHECK ("reserveAmount" >= 0), ADD COLUMN "reserveOn" date NULL, ADD COLUMN "reserveSource" varchar(160) NULL,
   ADD COLUMN "chargeBasis" varchar(12) NULL CHECK ("chargeBasis" IN ('PREVENTABLE','LEASE','PAPER','OTHER')), ADD COLUMN "chargeBasisDetail" varchar(200) NULL,
   ADD COLUMN "driverToldOn" date NULL, ADD COLUMN "driverToldHow" varchar(10) NULL CHECK ("driverToldHow" IN ('IN_PERSON','PHONE','WRITING')),
   ADD COLUMN disputed boolean NOT NULL DEFAULT false, ADD COLUMN "disputeNote" varchar(1000) NULL,
   ADD COLUMN "incidentId" uuid NULL REFERENCES driver_incidents(id) ON DELETE SET NULL, ADD COLUMN "incidentAskedAt" timestamptz NULL,
   ADD COLUMN "incidentAskedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, ADD COLUMN "accidentAlertedAt" timestamptz NULL,
   ADD COLUMN "holdAt" timestamptz NULL, ADD COLUMN "holdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, ADD COLUMN "holdReason" varchar(500) NULL,
   ADD COLUMN "evidenceVersion" smallint NOT NULL DEFAULT 1 CHECK ("evidenceVersion" IN (1, 2)),
   ADD CONSTRAINT "CHK_claims_reserve" CHECK (("reserveAmount" IS NULL) = ("reserveOn" IS NULL)),
   ADD CONSTRAINT "CHK_claims_footage" CHECK (("footageSavedAt" IS NULL) = ("footageNote" IS NULL)),
   ADD CONSTRAINT "CHK_claims_hold" CHECK (("holdAt" IS NULL) = ("holdReason" IS NULL)),
   ADD CONSTRAINT "CHK_claims_next_respond" CHECK ("nextRespondBy" IS NULL OR "respondBy" IS NOT NULL)`);
  // Claims not filed yet take the fuller lists; a claim filed, settled, closed or dismissed keeps the list it was filed with.
  await q.query(`UPDATE claims SET "evidenceVersion" = 2 WHERE status = 'OPEN'`);
  // New rows: the fuller lists. An older API writing a claim during an overlapping deploy gets them too, which only asks for more.
  await q.query(`ALTER TABLE claims ALTER COLUMN "evidenceVersion" SET DEFAULT 2`);
  await q.query(`ALTER TABLE claims DROP CONSTRAINT claims_status_check, ADD CONSTRAINT claims_status_check CHECK (status IN (${STATUSES},'DENIED','IN_SUIT','RECOVERING','REOPENED'))`);
  await q.query(`CREATE INDEX "IDX_claims_respond" ON claims ("respondBy") WHERE "respondBy" IS NOT NULL`);
  await q.query(`CREATE INDEX "IDX_claims_incident_driver" ON claims ("driverId") WHERE "incidentAskedAt" IS NOT NULL AND "incidentId" IS NULL`);
  await q.query(`CREATE INDEX "IDX_claims_hold" ON claims ("driverId") WHERE "holdAt" IS NOT NULL`);
  await q.query(`ALTER TABLE claim_reports ADD COLUMN "accidentAlertedAt" timestamptz NULL`);
  await q.query(`CREATE TABLE claim_correspondence (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "claimId" uuid NOT NULL REFERENCES claims(id),
   direction varchar(10) NOT NULL CHECK (direction IN ('RECEIVED','SENT')), "on" date NOT NULL,
   party varchar(20) NOT NULL CHECK (party IN ('SHIPPER','BROKER','OUR_INSURER','OTHER_INSURER','OTHER_PARTY','ATTORNEY','OTHER')),
   what varchar(20) NOT NULL CHECK (what IN ('FORMAL_CLAIM','ACKNOWLEDGEMENT','RESPONSE','DENIAL','DEMAND','COURT','OTHER')),
   amount numeric(12,2) NULL CHECK (amount >= 0), note varchar(1000) NULL, "fileId" uuid NULL REFERENCES claim_files(id),
   "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   "removedAt" timestamptz NULL, "removedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL)`);
  await q.query(`CREATE INDEX "IDX_claim_correspondence_claim" ON claim_correspondence ("claimId", "on")`);
  await q.query(`ALTER TABLE insurance_reminders ALTER COLUMN kind TYPE varchar(20)`);
  await q.query(`ALTER TABLE insurance_reminders DROP CONSTRAINT insurance_reminders_kind_check, ADD CONSTRAINT insurance_reminders_kind_check CHECK (kind IN ('COI','POLICY','CLAIM_RESPOND','CLAIM_FOOTAGE')),
   DROP CONSTRAINT insurance_reminders_step_check, ADD CONSTRAINT insurance_reminders_step_check CHECK (step IN (30, 12, 7, 1, 0))`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'CLAIM_DUE','ACCIDENT_REPORTED','INCIDENT_ASKED'))`);
  await q.query(`ALTER TABLE portal_notifications DROP CONSTRAINT portal_notifications_kind_check, ADD CONSTRAINT portal_notifications_kind_check CHECK (kind IN (${PORTAL_KINDS},'CLAIM_ACCIDENT_TO_RECORD'))`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS(SELECT 1 FROM claims WHERE status IN ('DENIED','IN_SUIT','RECOVERING','REOPENED') OR "receivedOn" IS NOT NULL OR "insurerNotifiedOn" IS NOT NULL
    OR "respondBy" IS NOT NULL OR "footageSavedAt" IS NOT NULL OR "reserveAmount" IS NOT NULL OR "chargeBasis" IS NOT NULL OR "driverToldOn" IS NOT NULL OR disputed
    OR "incidentId" IS NOT NULL OR "incidentAskedAt" IS NOT NULL OR "accidentAlertedAt" IS NOT NULL OR "holdAt" IS NOT NULL
    -- Every other new column it drops, even recorded alone (a "how" without its day, a note without its amount).
    OR "footageAskedAt" IS NOT NULL OR "insurerNotifiedHow" IS NOT NULL OR "respondWhat" IS NOT NULL OR "nextRespondBy" IS NOT NULL OR "nextRespondWhat" IS NOT NULL
    OR "footageNote" IS NOT NULL OR "reserveOn" IS NOT NULL OR "reserveSource" IS NOT NULL OR "chargeBasisDetail" IS NOT NULL OR "driverToldHow" IS NOT NULL
    OR "disputeNote" IS NOT NULL OR "incidentAskedBy" IS NOT NULL OR "holdReason" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_reports WHERE "accidentAlertedAt" IS NOT NULL) OR EXISTS(SELECT 1 FROM claim_correspondence)
   OR EXISTS(SELECT 1 FROM insurance_reminders WHERE kind IN ('CLAIM_RESPOND','CLAIM_FOOTAGE'))
   OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind IN ('CLAIM_DUE','ACCIDENT_REPORTED','INCIDENT_ASKED'))
   OR EXISTS(SELECT 1 FROM portal_notifications WHERE kind = 'CLAIM_ACCIDENT_TO_RECORD')
   OR EXISTS(SELECT 1 FROM telegram_group_deliveries WHERE kind = 'ACCIDENT_REPORTED') AS found`) as { found: boolean }[];
  if (row.found) throw new Error('Refusing to roll back: section 56 claim dates, statuses, reserves, charges, incidents, holds, correspondence or alerts exist.');
  await q.query(`ALTER TABLE portal_notifications DROP CONSTRAINT portal_notifications_kind_check, ADD CONSTRAINT portal_notifications_kind_check CHECK (kind IN (${PORTAL_KINDS}))`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`ALTER TABLE insurance_reminders DROP CONSTRAINT insurance_reminders_kind_check, ADD CONSTRAINT insurance_reminders_kind_check CHECK (kind IN ('COI','POLICY')),
   DROP CONSTRAINT insurance_reminders_step_check, ADD CONSTRAINT insurance_reminders_step_check CHECK (step IN (30, 7, 0))`);
  await q.query(`ALTER TABLE insurance_reminders ALTER COLUMN kind TYPE varchar(10)`);
  await q.query(`DROP TABLE claim_correspondence`);
  await q.query(`ALTER TABLE claim_reports DROP COLUMN "accidentAlertedAt"`);
  await q.query(`DROP INDEX "IDX_claims_hold"`); await q.query(`DROP INDEX "IDX_claims_incident_driver"`); await q.query(`DROP INDEX "IDX_claims_respond"`);
  await q.query(`ALTER TABLE claims DROP CONSTRAINT claims_status_check, ADD CONSTRAINT claims_status_check CHECK (status IN (${STATUSES}))`);
  await q.query(`ALTER TABLE claims DROP CONSTRAINT "CHK_claims_next_respond", DROP CONSTRAINT "CHK_claims_hold", DROP CONSTRAINT "CHK_claims_footage", DROP CONSTRAINT "CHK_claims_reserve",
   DROP COLUMN "evidenceVersion", DROP COLUMN "holdReason", DROP COLUMN "holdBy", DROP COLUMN "holdAt", DROP COLUMN "accidentAlertedAt", DROP COLUMN "incidentAskedBy",
   DROP COLUMN "incidentAskedAt", DROP COLUMN "incidentId", DROP COLUMN "disputeNote", DROP COLUMN disputed, DROP COLUMN "driverToldHow", DROP COLUMN "driverToldOn",
   DROP COLUMN "chargeBasisDetail", DROP COLUMN "chargeBasis", DROP COLUMN "reserveSource", DROP COLUMN "reserveOn", DROP COLUMN "reserveAmount", DROP COLUMN "footageNote",
   DROP COLUMN "footageSavedBy", DROP COLUMN "footageSavedAt", DROP COLUMN "footageAskedAt", DROP COLUMN "nextRespondWhat", DROP COLUMN "nextRespondBy", DROP COLUMN "respondWhat", DROP COLUMN "respondBy",
   DROP COLUMN "insurerNotifiedHow", DROP COLUMN "insurerNotifiedOn", DROP COLUMN "receivedOn"`);
 }
}
