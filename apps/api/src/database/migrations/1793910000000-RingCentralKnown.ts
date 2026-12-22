import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 85, slice 3 (option A with C, approved Dec 21, 2026; docs/workflow/sheets/section-85-ringcentral.md): rc_known, a
// difference on Compared with RingCentral that IT marked as known: the kind, the number's key, why (staff text), who and when,
// and a fingerprint of RingCentral and the record, so the mark ends when either changes. No key to users, so clearing staff
// never clears it. A nullable "connectionId", as the copy's tables, for other MCs' accounts (option D). Additive.
// The rollback refuses while a difference is marked: that is IT's own work.
export class RingCentralKnown1793910000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE rc_known (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind varchar(30) NOT NULL, "valueKey" varchar(20) NOT NULL, fingerprint varchar(400) NOT NULL,
   note varchar(500) NOT NULL, "markedBy" uuid NOT NULL, "markedAt" timestamptz NOT NULL DEFAULT now(), "connectionId" uuid, CONSTRAINT "UQ_rc_known" UNIQUE (kind, "valueKey"))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [known] = await q.query(`SELECT count(*)::integer AS n FROM rc_known`);
  if (known.n > 0) throw new Error('Refusing to roll back: a RingCentral difference was marked as known');
  await q.query(`DROP TABLE rc_known`);
 }
}
