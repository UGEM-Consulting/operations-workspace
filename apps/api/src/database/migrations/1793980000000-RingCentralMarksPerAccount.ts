import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 89, slice 2b (option D, approved Dec 23, 2026; docs/workflow/sheets/section-89-ringcentral-mcs.md): a difference can be
// marked as known in an MC's account too, so the constraint from before accounts, one mark per number in all, goes. UQ_rc_known_account
// (slice 1a) keeps one per number and account, and every API since then names it. An API from before slice 1a can't mark meanwhile:
// it needs the main company's checks on, which production never had.
// The rollback refuses while an MC's account has a mark, which the old constraint may not hold beside another account's.
export class RingCentralMarksPerAccount1793980000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE rc_known DROP CONSTRAINT "UQ_rc_known"`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [{ held }] = await q.query(`SELECT EXISTS(SELECT 1 FROM rc_known WHERE "connectionId" IS NOT NULL) AS held`);
  if (held) throw new Error('Refusing to roll back: a difference is marked as known in an MC’s RingCentral account. Turn every MC’s RingCentral checks off first, which clears the marks');
  await q.query(`ALTER TABLE rc_known ADD CONSTRAINT "UQ_rc_known" UNIQUE (kind, "valueKey")`);
 }
}
