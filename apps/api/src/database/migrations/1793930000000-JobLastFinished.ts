import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 90, slice 1 (approved Dec 22, 2026; docs/workflow/sheets/section-90-late-and-off-jobs.md): job_runs."lastFinishedAt",
// when a run of each background job last ended (it worked, failed or found nothing to do), so System health can say Late.
// Filled once from the last run, so a job that only ever had nothing to do isn't Late on release day. Additive: an older API
// ignores it. The rollback drops it; nothing else is lost.
export class JobLastFinished1793930000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE job_runs ADD COLUMN "lastFinishedAt" timestamptz`);
  await q.query(`UPDATE job_runs SET "lastFinishedAt" = "lastRunAt"`);
 }
 async down(q: QueryRunner): Promise<void> {
  // migration-check: only when each job's run last ended, which the next run records again; no staff work is in it.
  await q.query(`ALTER TABLE job_runs DROP COLUMN "lastFinishedAt"`);
 }
}
