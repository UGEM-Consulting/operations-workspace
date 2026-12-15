import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 76 slice 2 (approved Dec 15, 2026): the Co-driver chat. co_driver_uses keeps one row per question: who and when, the page
// it read (a ticket, or none), the outcome, Useful or Not useful and the cost. Never the question, what was sent or Claude's answer;
// rows go after 13 months. claude_usage counts this month's Co-driver questions and failures apart from the other uses.
// help_messages marks an internal note saved from a Co-driver answer ("From the Co-driver, checked by …").
// Additive. The rollback refuses once a question was recorded or a note saved from an answer.
export class CoDriverUses1793720000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE co_driver_uses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "userId" uuid REFERENCES users(id) ON DELETE SET NULL,
   "createdAt" timestamptz NOT NULL DEFAULT now(), page varchar(10) NOT NULL CHECK (page IN ('TICKET','STEP','HELP_LIST','NONE')),
   "ticketId" uuid REFERENCES help_tickets(id) ON DELETE SET NULL, "screenshotsTicked" integer NOT NULL DEFAULT 0, "screenshotsPasted" integer NOT NULL DEFAULT 0,
   outcome varchar(10) CHECK (outcome IN ('ANSWERED','TIMEOUT','ERROR','REFUSED','CUT_OFF','LIMIT','STOPPED')), useful boolean,
   cost numeric(6,3) NOT NULL DEFAULT 0)`);
  // The daily limit counts a person's questions since midnight US Eastern; the clean-up deletes by age.
  await q.query(`CREATE INDEX "IDX_co_driver_uses_user" ON co_driver_uses ("userId", "createdAt")`);
  await q.query(`CREATE INDEX "IDX_co_driver_uses_created" ON co_driver_uses ("createdAt")`);
  await q.query(`ALTER TABLE claude_usage ADD "coDriver" integer NOT NULL DEFAULT 0, ADD "coDriverFailed" integer NOT NULL DEFAULT 0`);
  await q.query(`ALTER TABLE help_messages ADD "fromCoDriver" boolean NOT NULL DEFAULT false`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM co_driver_uses) OR EXISTS (SELECT 1 FROM claude_usage WHERE "coDriver" > 0 OR "coDriverFailed" > 0) AS asked,
   EXISTS (SELECT 1 FROM help_messages WHERE "fromCoDriver") AS noted`);
  if (row?.asked) throw new Error('Refusing to roll back: a Co-driver question was recorded');
  if (row?.noted) throw new Error('Refusing to roll back: a note was saved from a Co-driver answer');
  await q.query(`ALTER TABLE help_messages DROP COLUMN "fromCoDriver"`);
  await q.query(`ALTER TABLE claude_usage DROP COLUMN "coDriver", DROP COLUMN "coDriverFailed"`);
  await q.query(`DROP TABLE co_driver_uses`);
 }
}
