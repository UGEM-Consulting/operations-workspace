import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 87, slice 2 (approved Dec 22, 2026; docs/workflow/sheets/section-87-register-actions.md): account_closures, a leaver's
// email or number that IT checked in Google or RingCentral and recorded as closed on the Accounts register: the kind, the value's
// key, an optional note (staff text), who and when, and a version so taking it back never undoes a newer check. One per value. No
// key to users, so clearing staff never clears it. Its history goes in list_events (list ACCOUNT_CLOSED), never the address or
// the note. Additive. The rollback refuses while a row or an event exists: that is IT's own work.
export class AccountClosures1793920000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE account_closures (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind varchar(6) NOT NULL CHECK (kind IN ('EMAIL','NUMBER')), "valueKey" varchar(254) NOT NULL,
   note varchar(200), "checkedBy" uuid NOT NULL, "checkedAt" timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1, CONSTRAINT "UQ_account_closures_value" UNIQUE (kind, "valueKey"))`);
  await q.query(`ALTER TABLE list_events DROP CONSTRAINT list_events_list_check, ADD CONSTRAINT list_events_list_check CHECK (list IN ('MC','JOB_TITLE','LOAD_BOARD_ACCOUNT','COMPANY_MAILBOX','ACCOUNT_CLOSED'))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [{ found }] = await q.query(`SELECT EXISTS(SELECT 1 FROM account_closures) OR EXISTS(SELECT 1 FROM list_events WHERE list = 'ACCOUNT_CLOSED') AS found`);
  if (found) throw new Error('Refusing to roll back: IT recorded an account as closed on the Accounts register');
  await q.query(`ALTER TABLE list_events DROP CONSTRAINT list_events_list_check, ADD CONSTRAINT list_events_list_check CHECK (list IN ('MC','JOB_TITLE','LOAD_BOARD_ACCOUNT','COMPANY_MAILBOX'))`);
  await q.query(`DROP TABLE account_closures`);
 }
}
