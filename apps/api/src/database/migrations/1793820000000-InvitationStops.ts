import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 82 slice 1 (approved Dec 18, 2026): an invitation link stopped because the applicant already works here. Each stop
 * keeps who matched (set to empty if that record is deleted), on what and when; never the email they tried. The same person
 * matched again on the same link moves the one stop's time on. Additive; the rollback refuses once a stop is recorded.
 */
export class InvitationStops1793820000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE invitation_stops (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "invitationId" uuid NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
      "memberId" uuid REFERENCES dispatch_members(id) ON DELETE SET NULL,
      "on" varchar(5) NOT NULL CHECK ("on" IN ('EMAIL','PHONE')),
      "createdAt" timestamptz NOT NULL DEFAULT now(), "at" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE INDEX "IDX_invitation_stops_invitation" ON invitation_stops ("invitationId")`);
    await q.query(`CREATE INDEX "IDX_invitation_stops_member" ON invitation_stops ("memberId")`);
    // One email stop per person per link (slice 2's phone stops are told apart by their number's keyed hash instead).
    await q.query(`CREATE UNIQUE INDEX "UQ_invitation_stops_email" ON invitation_stops ("invitationId", "memberId") WHERE "on" = 'EMAIL' AND "memberId" IS NOT NULL`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM invitation_stops)
      THEN RAISE EXCEPTION 'An invitation was stopped because the applicant already works here; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`DROP TABLE invitation_stops`);
  }
}
