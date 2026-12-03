import { MigrationInterface, QueryRunner } from 'typeorm';
// Insurance, claims and company documents (Design System section 50, approved 2026-12-03).
// - The role INSURANCE_CLAIMS_MANAGER (Insurance and claims manager), and a view-only grant COMPANY_DOCS for the broker setup
//   employee: the company documents, read only.
// - mc_documents: each MC's MC certificate, W-9, COI and NOA as PDFs, one current of each (a new one replaces it, the earlier
//   kept); mc_document_events records every upload, view and download (kinds only).
// - insurance_policies per MC, with an optional declarations PDF.
// - claims (C-0001…): cargo, auto liability or our truck or trailer, the driver and truck typed until Safety adds them, who
//   paid what (claim_payments), the driver charge decision, files (claim_files) and a timeline (claim_events, staff notes).
// Role rules live in the services: PostgreSQL cannot use an enum value added in the same transaction. The rollback refuses
// once anything was recorded or a claims manager exists; the enum value stays.
export class InsuranceClaims1793440000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'INSURANCE_CLAIMS_MANAGER'`);
  await q.query(`ALTER TABLE staff_view_access DROP CONSTRAINT staff_view_access_department_check, ADD CONSTRAINT staff_view_access_department_check CHECK (department IN ('DISPATCH','SAFETY','COMPANY_DOCS'))`);
  await q.query(`CREATE TABLE mc_documents (id uuid PRIMARY KEY, "mcId" uuid NOT NULL REFERENCES mcs(id),
   kind varchar(20) NOT NULL CHECK (kind IN ('MC_CERTIFICATE','W9','COI','NOA')),
   "expiresOn" date NULL, insurer varchar(120) NULL, "factoringCompany" varchar(120) NULL,
   "pageCount" integer NOT NULL, sha256 char(64) NOT NULL, "byteSize" integer NOT NULL,
   "uploadedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "replacedAt" timestamptz NULL,
   CONSTRAINT "CHK_mc_documents_coi" CHECK (kind = 'COI' OR ("expiresOn" IS NULL AND insurer IS NULL)),
   CONSTRAINT "CHK_mc_documents_noa" CHECK (kind = 'NOA' OR "factoringCompany" IS NULL))`);
  await q.query(`CREATE UNIQUE INDEX "UQ_mc_documents_current" ON mc_documents ("mcId", kind) WHERE "replacedAt" IS NULL`);
  await q.query(`CREATE TABLE mc_document_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mcId" uuid NULL REFERENCES mcs(id),
   "documentId" uuid NULL REFERENCES mc_documents(id), event varchar(30) NOT NULL CHECK (event IN ('UPLOADED','VIEWED','DOWNLOADED','PACKET_DOWNLOADED')),
   "actorId" uuid NULL REFERENCES users(id) ON DELETE SET NULL, metadata jsonb NOT NULL DEFAULT '{}', "createdAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`CREATE INDEX "IDX_mc_document_events_mc" ON mc_document_events ("mcId", "createdAt")`);
  await q.query(`CREATE TABLE insurance_policies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "mcId" uuid NOT NULL REFERENCES mcs(id),
   kind varchar(30) NOT NULL CHECK (kind IN ('AUTO_LIABILITY','CARGO','PHYSICAL_DAMAGE','GENERAL_LIABILITY','OCCUPATIONAL_ACCIDENT','OTHER')),
   "otherKind" varchar(80) NULL, insurer varchar(120) NOT NULL, "policyNumber" varchar(60) NOT NULL, "effectiveOn" date NOT NULL, "expiresOn" date NOT NULL,
   "limitAmount" numeric(12,2) NULL, deductible numeric(12,2) NULL,
   "fileId" uuid NULL, "filePages" integer NULL, "fileSha256" char(64) NULL,
   "archivedAt" timestamptz NULL, version integer NOT NULL DEFAULT 1, "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_insurance_policies_dates" CHECK ("expiresOn" >= "effectiveOn"),
   CONSTRAINT "CHK_insurance_policies_other" CHECK (kind = 'OTHER' OR "otherKind" IS NULL))`);
  await q.query(`CREATE SEQUENCE claims_number_seq`);
  await q.query(`CREATE TABLE claims (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number integer NOT NULL UNIQUE DEFAULT nextval('claims_number_seq'),
   kind varchar(20) NOT NULL CHECK (kind IN ('CARGO','AUTO_LIABILITY','OWN_EQUIPMENT')), "mcId" uuid NULL REFERENCES mcs(id),
   "occurredOn" date NULL, location varchar(160) NULL, description varchar(2000) NOT NULL,
   "driverName" varchar(120) NULL, "truckNumber" varchar(40) NULL, "driverId" uuid NULL REFERENCES drivers(id), "unitId" uuid NULL REFERENCES driver_trucks(id),
   "dispatcherName" varchar(120) NULL, "loadNumber" varchar(60) NULL, broker varchar(160) NULL, "brokerContact" varchar(200) NULL,
   "amountClaimed" numeric(12,2) NULL, "policyId" uuid NULL REFERENCES insurance_policies(id), "insurerClaimNumber" varchar(60) NULL, adjuster varchar(160) NULL,
   status varchar(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','FILED','SETTLED','CLOSED','DISMISSED')),
   "chargeDecision" varchar(20) NOT NULL DEFAULT 'UNDECIDED' CHECK ("chargeDecision" IN ('UNDECIDED','CHARGE','NO_CHARGE','CANT_CHARGE')),
   "chargeAmount" numeric(12,2) NULL, "chargeReason" varchar(500) NULL, "chargeDecidedAt" timestamptz NULL, "chargeDecidedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   "evidenceNotNeeded" varchar(30)[] NOT NULL DEFAULT '{}', source varchar(20) NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL','IMPORT','TELEGRAM')),
   "lastChangeAt" timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
   "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_claims_charge" CHECK (("chargeDecision" = 'CHARGE') = ("chargeAmount" IS NOT NULL)),
   CONSTRAINT "CHK_claims_charge_reason" CHECK ("chargeDecision" NOT IN ('NO_CHARGE','CANT_CHARGE') OR "chargeReason" IS NOT NULL))`);
  await q.query(`CREATE INDEX "IDX_claims_status" ON claims (status, "lastChangeAt")`);
  await q.query(`CREATE TABLE claim_payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "claimId" uuid NOT NULL REFERENCES claims(id),
   payer varchar(20) NOT NULL CHECK (payer IN ('INSURANCE','DRIVER','BROKER','COMPANY')), amount numeric(12,2) NOT NULL CHECK (amount > 0), "paidOn" date NULL,
   note varchar(300) NULL, "createdBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   "removedAt" timestamptz NULL, "removedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL)`);
  await q.query(`CREATE TABLE claim_files (id uuid PRIMARY KEY, "claimId" uuid NOT NULL REFERENCES claims(id),
   item varchar(30) NULL, "contentType" varchar(30) NOT NULL CHECK ("contentType" IN ('image/jpeg','application/pdf')), name varchar(160) NULL,
   "pageCount" integer NULL, sha256 char(64) NOT NULL, "byteSize" integer NOT NULL, source varchar(20) NOT NULL DEFAULT 'UPLOAD' CHECK (source IN ('UPLOAD','TELEGRAM')),
   "reportId" uuid NULL, "uploadedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "removedAt" timestamptz NULL)`);
  await q.query(`CREATE TABLE claim_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "claimId" uuid NOT NULL REFERENCES claims(id),
   event varchar(30) NOT NULL, note varchar(2000) NULL, metadata jsonb NOT NULL DEFAULT '{}', "actorId" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   "createdAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`CREATE INDEX "IDX_claim_events_claim" ON claim_events ("claimId", "createdAt")`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM mc_documents) OR EXISTS(SELECT 1 FROM insurance_policies) OR EXISTS(SELECT 1 FROM claims)
   OR EXISTS(SELECT 1 FROM mc_document_events) OR EXISTS(SELECT 1 FROM staff_view_access WHERE department = 'COMPANY_DOCS')
   OR EXISTS(SELECT 1 FROM users WHERE role::text = 'INSURANCE_CLAIMS_MANAGER') AS found`);
  if (found.found) throw new Error('Refusing to roll back while company documents, policies, claims, a Company documents grant or a claims manager exist.');
  await q.query(`DROP TABLE claim_events, claim_files, claim_payments, claims, insurance_policies, mc_document_events, mc_documents`);
  await q.query(`DROP SEQUENCE claims_number_seq`);
  await q.query(`ALTER TABLE staff_view_access DROP CONSTRAINT staff_view_access_department_check, ADD CONSTRAINT staff_view_access_department_check CHECK (department IN ('DISPATCH','SAFETY'))`);
 }
}
