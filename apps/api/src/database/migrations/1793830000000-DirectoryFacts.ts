import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 81 slice 4 (part 7, approved Dec 17, 2026): two more account facts kept with each Google directory read, 2-step enrolled
 * and the last sign-in time, both from the listing the workspace already reads. Empty until the next read. The read is only a copy
 * of Google, so the rollback drops them.
 */
export class DirectoryFacts1793830000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE google_directory_users ADD COLUMN "twoStepOn" boolean, ADD COLUMN "lastLoginAt" timestamptz`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE google_directory_users DROP COLUMN "lastLoginAt", DROP COLUMN "twoStepOn"`);
  }
}
