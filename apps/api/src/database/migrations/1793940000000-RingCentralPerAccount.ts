import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 89, slice 1a (option D, approved Dec 23, 2026; docs/workflow/sheets/section-89-ringcentral-mcs.md): RingCentral's copy
// and IT's marks are kept per account, so two accounts may hold the same number or user id. "connectionId" NULL is the main
// company's account (every row today); an MC's rows come with slice 2a. NULLS NOT DISTINCT keeps the main account's rows unique
// too (PostgreSQL 15 or newer; production and staging run 16.16).
// - rc_directory_users and rc_numbers: the primary key on the id or number becomes a unique constraint with the account. An
//   older API's writes name no conflict target, so they keep working during the deploy.
// - rc_known: a second unique constraint with the account, beside UQ_rc_known, which an older API still names. Slice 2b drops it.
// The rollback refuses while a row belongs to an MC's account: the old keys can't hold it.
export class RingCentralPerAccount1793940000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE rc_directory_users DROP CONSTRAINT rc_directory_users_pkey, ADD CONSTRAINT "UQ_rc_directory_users_account" UNIQUE NULLS NOT DISTINCT ("connectionId", id)`);
  await q.query(`ALTER TABLE rc_numbers DROP CONSTRAINT rc_numbers_pkey, ADD CONSTRAINT "UQ_rc_numbers_account" UNIQUE NULLS NOT DISTINCT ("connectionId", "numberKey")`);
  await q.query(`ALTER TABLE rc_known ADD CONSTRAINT "UQ_rc_known_account" UNIQUE NULLS NOT DISTINCT (kind, "valueKey", "connectionId")`);
  for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) await q.query(`CREATE INDEX "IDX_${table}_connection" ON ${table} ("connectionId") WHERE "connectionId" IS NOT NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [{ held }] = await q.query(`SELECT EXISTS(SELECT 1 FROM rc_directory_users WHERE "connectionId" IS NOT NULL) OR EXISTS(SELECT 1 FROM rc_numbers WHERE "connectionId" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM rc_known WHERE "connectionId" IS NOT NULL) AS held`);
  if (held) throw new Error('Refusing to roll back: an MC’s RingCentral account has rows here. Turn every MC’s RingCentral checks off first');
  for (const table of ['rc_known', 'rc_numbers', 'rc_directory_users']) await q.query(`DROP INDEX "IDX_${table}_connection"`);
  await q.query(`ALTER TABLE rc_known DROP CONSTRAINT "UQ_rc_known_account"`);
  await q.query(`ALTER TABLE rc_numbers DROP CONSTRAINT "UQ_rc_numbers_account", ADD CONSTRAINT rc_numbers_pkey PRIMARY KEY ("numberKey")`);
  await q.query(`ALTER TABLE rc_directory_users DROP CONSTRAINT "UQ_rc_directory_users_account", ADD CONSTRAINT rc_directory_users_pkey PRIMARY KEY (id)`);
 }
}
