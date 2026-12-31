import { MigrationInterface, QueryRunner } from 'typeorm';
// View Load recovery (section 102 slice 2, approved Dec 31, 2026; docs/workflow/sheets/section-102-run-recoveries.md).
// - staff_view_access.department takes one more: LOAD_RECOVERY, every load recovery read only and without its amounts.
// Additive: the check only accepts more, so an older API goes on as before. One with slice 1 ignores a grant it doesn't know.
// The rollback refuses while anyone has it, accounts turned off included.
export class ViewLoadRecovery1794100000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE staff_view_access DROP CONSTRAINT staff_view_access_department_check, ADD CONSTRAINT staff_view_access_department_check CHECK (department IN ('DISPATCH','SAFETY','COMPANY_DOCS','LOAD_RECOVERY'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM staff_view_access WHERE department = 'LOAD_RECOVERY') AS found`);
  if (found.found) throw new Error('Refusing to roll back while someone can view Load recovery. Take it off in Staff accounts first.');
  await q.query(`ALTER TABLE staff_view_access DROP CONSTRAINT staff_view_access_department_check, ADD CONSTRAINT staff_view_access_department_check CHECK (department IN ('DISPATCH','SAFETY','COMPANY_DOCS'))`);
 }
}
