import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 82 slice 2 (approved Dec 18, 2026): a stop at Submit on the personal phone of someone here now keeps only a keyed hash of
 * the number (HMAC-SHA256 with PHONE_HASH_KEY), to tell a new number from one already stopped; and a manager may let a different
 * person through for that one phone and person, kept on the invitation with who and when. Additive; the rollback refuses once a
 * phone stop or a let-through is recorded.
 */
export class PhoneStops1793840000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE invitation_stops ADD "phoneHash" varchar(64) NULL`);
    await q.query(`ALTER TABLE invitation_stops ADD CONSTRAINT invitation_stops_phone_hash CHECK (("on" = 'PHONE') = ("phoneHash" IS NOT NULL))`);
    await q.query(`CREATE UNIQUE INDEX "UQ_invitation_stops_phone" ON invitation_stops ("invitationId", "memberId", "phoneHash") WHERE "on" = 'PHONE' AND "memberId" IS NOT NULL`);
    await q.query(`ALTER TABLE invitations ADD "letThroughBy" uuid NULL REFERENCES users(id), ADD "letThroughMemberId" uuid NULL REFERENCES dispatch_members(id) ON DELETE SET NULL,
      ADD "letThroughPhone" varchar(40) NULL, ADD "letThroughHash" varchar(64) NULL, ADD "letThroughAt" timestamptz NULL`);
    await q.query(`ALTER TABLE invitations ADD CONSTRAINT invitations_let_through CHECK (("letThroughAt" IS NULL) = ("letThroughHash" IS NULL) AND ("letThroughHash" IS NULL) = ("letThroughPhone" IS NULL))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM invitation_stops WHERE "on" = 'PHONE') OR EXISTS (SELECT 1 FROM invitations WHERE "letThroughAt" IS NOT NULL OR "letThroughBy" IS NOT NULL)
      THEN RAISE EXCEPTION 'A phone stop or a let-through was recorded; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE invitations DROP CONSTRAINT invitations_let_through, DROP COLUMN "letThroughBy", DROP COLUMN "letThroughMemberId", DROP COLUMN "letThroughPhone", DROP COLUMN "letThroughHash", DROP COLUMN "letThroughAt"`);
    await q.query(`DROP INDEX "UQ_invitation_stops_phone"`);
    await q.query(`ALTER TABLE invitation_stops DROP CONSTRAINT invitation_stops_phone_hash, DROP COLUMN "phoneHash"`);
  }
}
