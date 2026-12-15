import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 76 slice 1 (approved Dec 15, 2026, with section 68 part 3): Settings › Claude gains the IT guides drafts switch and the IT
// and admin limit (section 68), and Co-driver's switches and limits (section 76), all off to start. claude_usage counts guide
// drafts apart from the claims and help uses. it_guides holds one guide per checklist step and manager's choice ('' when the step
// has none): what a person wrote or kept from Claude's draft, shown on checklists only once someone marked it checked.
// Additive. The rollback refuses once a guide was written, a draft made, or any of these settings changed.
export class CoDriverGuides1793710000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claude_settings ADD "guidesOn" boolean NOT NULL DEFAULT false, ADD "itAdminLimit" integer NOT NULL DEFAULT 200 CHECK ("itAdminLimit" BETWEEN 0 AND 100000),
   ADD "itAdminVersion" integer NOT NULL DEFAULT 1, ADD "coDriverOn" boolean NOT NULL DEFAULT false, ADD "coDriverImages" boolean NOT NULL DEFAULT false,
   ADD "coDriverLimit" integer NOT NULL DEFAULT 300 CHECK ("coDriverLimit" BETWEEN 0 AND 100000), ADD "coDriverDaily" integer NOT NULL DEFAULT 40 CHECK ("coDriverDaily" BETWEEN 0 AND 1000),
   ADD "coDriverVersion" integer NOT NULL DEFAULT 1`);
  await q.query(`ALTER TABLE claude_usage ADD "guidesDrafted" integer NOT NULL DEFAULT 0`);
  await q.query(`CREATE TABLE it_guides (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), checklist varchar(10) NOT NULL CHECK (checklist IN ('SETUP','REMOVAL')),
   "stepKey" varchar(40) NOT NULL, choice varchar(20) NOT NULL DEFAULT '', body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000), "fromClaude" boolean NOT NULL DEFAULT false,
   "checkedBy" uuid REFERENCES users(id) ON DELETE SET NULL, "checkedAt" timestamptz, "updatedBy" uuid REFERENCES users(id) ON DELETE SET NULL,
   "updatedAt" timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1, CONSTRAINT "UQ_it_guides_step" UNIQUE (checklist, "stepKey", choice))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM it_guides) AS guides, EXISTS (SELECT 1 FROM claude_usage WHERE "guidesDrafted" > 0) AS drafted,
   EXISTS (SELECT 1 FROM claude_settings WHERE "itAdminVersion" > 1 OR "coDriverVersion" > 1 OR "guidesOn" OR "coDriverOn") AS changed`);
  if (row?.guides) throw new Error('Refusing to roll back: an IT guide was written');
  if (row?.drafted) throw new Error('Refusing to roll back: Claude drafted an IT guide');
  if (row?.changed) throw new Error('Refusing to roll back: the IT guides or Co-driver settings were changed');
  await q.query(`DROP TABLE it_guides`);
  await q.query(`ALTER TABLE claude_usage DROP COLUMN "guidesDrafted"`);
  await q.query(`ALTER TABLE claude_settings DROP COLUMN "guidesOn", DROP COLUMN "itAdminLimit", DROP COLUMN "itAdminVersion", DROP COLUMN "coDriverOn", DROP COLUMN "coDriverImages",
   DROP COLUMN "coDriverLimit", DROP COLUMN "coDriverDaily", DROP COLUMN "coDriverVersion"`);
 }
}
