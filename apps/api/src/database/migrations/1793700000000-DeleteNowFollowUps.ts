import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 71 part B, slice 3 (approved Dec 14, 2026): Delete with the Drive files moved to the manager first. The account
// is suspended now and Google's Data Transfer moves the files in the background; a DELETE_NOW follow-up waits for it
// (transferStatus RUNNING), becomes due when Google reports it DONE (or FAILED: nothing is deleted), and is cancelled when
// the person comes back. transferTo is the manager who receives the files (no key to users, as forwardTo).
// Additive: a new kind and new columns. The rollback refuses once a DELETE_NOW follow-up exists.
export class DeleteNowFollowUps1793700000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE removal_follow_ups DROP CONSTRAINT removal_follow_ups_kind_check`);
  await q.query(`ALTER TABLE removal_follow_ups ADD CONSTRAINT removal_follow_ups_kind_check CHECK (kind IN ('REMOVE_FORWARDING','DELETE_NOW')),
   ADD "transferId" varchar(100), ADD "transferStatus" varchar(12) CHECK ("transferStatus" IN ('RUNNING','DONE','FAILED')),
   ADD "transferTo" uuid, ADD "transferCheckedAt" timestamptz, ADD "transferDoneAt" timestamptz`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM removal_follow_ups WHERE kind = 'DELETE_NOW') AS used`);
  if (row?.used) throw new Error('Refusing to roll back: a Delete now follow-up (a Drive transfer) was recorded');
  await q.query(`ALTER TABLE removal_follow_ups DROP COLUMN "transferId", DROP COLUMN "transferStatus", DROP COLUMN "transferTo", DROP COLUMN "transferCheckedAt", DROP COLUMN "transferDoneAt"`);
  await q.query(`ALTER TABLE removal_follow_ups DROP CONSTRAINT removal_follow_ups_kind_check`);
  await q.query(`ALTER TABLE removal_follow_ups ADD CONSTRAINT removal_follow_ups_kind_check CHECK (kind IN ('REMOVE_FORWARDING'))`);
 }
}
