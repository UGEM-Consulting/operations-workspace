import { MigrationInterface, QueryRunner } from 'typeorm';
// Can also run load recoveries (section 102, approved Dec 31, 2026; docs/workflow/sheets/section-102-run-recoveries.md).
// - users."runsLoadRecoveries": the tick on a staff account. It counts only for the roles it is offered to (LOAD_RECOVERY_READERS).
// Additive: a yes or no that is no for everyone, so an older API goes on as before and ignores it. The new kind of security event
// (USER_RECOVERIES_CHANGED) needs nothing here: that column takes any kind.
// The rollback refuses while any account has the tick, accounts turned off included: who was trusted with it would be lost.
export class RunLoadRecoveries1794090000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE users ADD COLUMN "runsLoadRecoveries" boolean NOT NULL DEFAULT false`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM users WHERE "runsLoadRecoveries") AS found`);
  if (found.found) throw new Error('Refusing to roll back while a staff account can also run load recoveries. Take the tick off in Staff accounts first.');
  await q.query(`ALTER TABLE users DROP COLUMN "runsLoadRecoveries"`);
 }
}
