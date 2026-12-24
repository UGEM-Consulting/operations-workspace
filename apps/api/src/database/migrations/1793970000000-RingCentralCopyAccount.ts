import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 89, slice 2a (docs/workflow/sheets/section-89-ringcentral-mcs.md): which RingCentral account an MC's stored read came
// from. Replace credentials clears the connection's accountId (a new app may be in another account), so without this a test
// couldn't tell an ordinary new JWT, which keeps the read and its marks, from another account, which empties them.
// The rollback only forgets it: the next good read writes it again.
export class RingCentralCopyAccount1793970000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE rc_connections ADD "copyAccountId" varchar(20) NULL`);
 }
 async down(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE rc_connections DROP COLUMN "copyAccountId"`); // migration-check: RingCentral's own id for the account; the next good read writes it again
 }
}
