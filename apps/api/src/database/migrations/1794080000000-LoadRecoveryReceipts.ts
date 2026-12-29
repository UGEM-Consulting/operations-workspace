import { MigrationInterface, QueryRunner } from 'typeorm';
// Load recovery, slice 6 (section 98, approved Dec 28, 2026; docs/workflow/sheets/section-98-load-recovery.md, "Kept, removed, and never sent").
// - load_recovery_receipts: the PDFs of a cost's receipts, numbered for each kind of cost of a recovery, so "Tow receipt 2" names one.
//   It keeps the kind the cost had: Edit amounts can change that later, and a receipt's name stays. Clear deletes the file and empties what is known of it; the row
//   stays, so its number isn't used again and the file sweeper knows the file may go.
// - load_recovery_receipt_opens: who opened or downloaded one, and when.
// Additive: two new tables, so an older API goes on as before.
// The rollback refuses once a receipt was ever added: its files would stay in storage with nothing naming them.
export class LoadRecoveryReceipts1794080000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE load_recovery_receipts (id uuid PRIMARY KEY, "recoveryId" uuid NOT NULL REFERENCES load_recoveries(id), "costId" uuid NOT NULL REFERENCES load_recovery_costs(id), cost varchar(20) NOT NULL, number integer NOT NULL CHECK (number > 0),
   "pageCount" integer NULL, "byteSize" integer NULL, sha256 varchar(64) NULL, "addedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
   "clearedAt" timestamptz NULL, "clearedBy" uuid NULL REFERENCES users(id) ON DELETE SET NULL, CONSTRAINT "UQ_load_recovery_receipts_number" UNIQUE ("recoveryId", cost, number),
   CONSTRAINT "CHK_load_recovery_receipts_cleared" CHECK (num_nonnulls("pageCount", "byteSize", sha256) = CASE WHEN "clearedAt" IS NULL THEN 3 ELSE 0 END))`);
  await q.query(`CREATE INDEX "IDX_load_recovery_receipts_cost" ON load_recovery_receipts ("costId")`);
  await q.query(`CREATE TABLE load_recovery_receipt_opens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "receiptId" uuid NOT NULL REFERENCES load_recovery_receipts(id), "actorId" uuid NULL REFERENCES users(id) ON DELETE SET NULL,
   how varchar(10) NOT NULL CHECK (how IN ('VIEWED','DOWNLOADED')), "createdAt" timestamptz NOT NULL DEFAULT now())`);
  await q.query(`CREATE INDEX "IDX_load_recovery_receipt_opens_receipt" ON load_recovery_receipt_opens ("receiptId")`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_recovery_receipts) OR EXISTS(SELECT 1 FROM load_recovery_events WHERE kind IN ('RECEIPT_ADDED','RECEIPT_CLEARED')) AS found`);
  if (found.found) throw new Error('Refusing to roll back while a load recovery has, or had, a receipt.');
  await q.query(`DROP TABLE load_recovery_receipt_opens, load_recovery_receipts`);
 }
}
