import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 95, slice 1 (approved Dec 24, 2026; docs/workflow/sheets/section-95-it-task-window.md): a request to close an account at
// another company, or a move's old number, records the four things IT turned off in RingCentral, as a removal does since section 40.
// Requests from before have none recorded, and stay as they are.
const OFF = `ARRAY['USER','SMS','INBOUND_RECORDING','OUTBOUND_RECORDING']::text[]`;
export class AccountRequestRingCentralOff1793990000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE it_account_requests ADD COLUMN "ringCentralOff" text[] NOT NULL DEFAULT '{}' CHECK ("ringCentralOff" <@ ${OFF})`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [{ held }] = await q.query(`SELECT EXISTS(SELECT 1 FROM it_account_requests WHERE cardinality("ringCentralOff") > 0) AS held`);
  if (held) throw new Error('Refusing to roll back: a company account request records what IT turned off in RingCentral');
  await q.query(`ALTER TABLE it_account_requests DROP COLUMN "ringCentralOff"`);
 }
}
