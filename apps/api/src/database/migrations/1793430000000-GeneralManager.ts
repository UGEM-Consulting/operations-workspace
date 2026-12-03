import { MigrationInterface, QueryRunner } from 'typeorm';
// The GM role (Design System section 51, approved 2026-12-03): GENERAL_MANAGER does what a dispatch manager, the Safety
// Director and the claims manager do, for every record, sees drug and alcohol test results as the designated employer
// representative and SSNs, and reads IT tasks. Role rules live in the services: PostgreSQL cannot use an enum value added in
// the same transaction. The rollback refuses while any GM account exists; the enum value stays.
export class GeneralManager1793430000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'GENERAL_MANAGER'`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM users WHERE role::text = 'GENERAL_MANAGER') AS found`);
  if (found.found) throw new Error('Refusing to roll back while a GM account exists.');
 }
}
