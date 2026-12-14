import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 71 part B, slice 1 (approved Dec 14, 2026): follow-ups after an IT removal. A follow-up has its own date and is
// ticked by IT or an administrator; it never holds the removal open. Slice 1 has one kind, REMOVE_FORWARDING: the routing
// rule IT set by hand to send a leaver's new mail to the manager, due 30 days after the last day, at once if they come back
// (returnedAt), and moved to the new person in a manager hand-over (handedOverAt). DELETE_NOW comes with slice 3.
// No key to users (forwardTo, doneBy): a TRUNCATE users CASCADE must never empty it. Retention deletes it with the removal.
// The rollback refuses once a follow-up exists.
export class RemovalFollowUps1793690000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE removal_follow_ups (
   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   "removalId" uuid NOT NULL REFERENCES it_removal_requests(id) ON DELETE CASCADE,
   kind varchar(24) NOT NULL CHECK (kind IN ('REMOVE_FORWARDING')),
   email varchar(320) NOT NULL,
   "forwardTo" uuid,
   "dueOn" date NOT NULL,
   "returnedAt" timestamptz,
   "handedOverAt" timestamptz,
   "doneAt" timestamptz,
   "doneBy" uuid,
   "cancelledAt" timestamptz,
   version integer NOT NULL DEFAULT 1,
   "createdAt" timestamptz NOT NULL DEFAULT now(),
   UNIQUE ("removalId", kind))`);
  await q.query(`CREATE INDEX removal_follow_ups_open ON removal_follow_ups ("dueOn") WHERE "doneAt" IS NULL AND "cancelledAt" IS NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS (SELECT 1 FROM removal_follow_ups) AS used`);
  if (row?.used) throw new Error('Refusing to roll back: removal follow-ups were recorded');
  await q.query(`DROP TABLE removal_follow_ups`);
 }
}
