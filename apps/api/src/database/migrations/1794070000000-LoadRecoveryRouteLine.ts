import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 5b (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md, "Miles from the map").
// - load_recovery_estimates.line: the route the map measured, as points to draw: { driven, left }. An estimate from before this has none, and neither have empty miles.
// Additive: one empty column, so an older API goes on as before.
// The rollback refuses once a line is kept: the map service would have to be asked again for it.
export class LoadRecoveryRouteLine1794070000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE load_recovery_estimates ADD COLUMN line jsonb NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recovery_estimates WHERE line IS NOT NULL) AS found`);
  if (found.found) throw new Error('Refusing to roll back while an estimate has a route line.');
  await q.query(`ALTER TABLE load_recovery_estimates DROP COLUMN line`);
 }
}
