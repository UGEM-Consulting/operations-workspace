import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Section 81 slice 2 (approved Dec 17, 2026): IT guides for each kind of help request, kept in it_guides as checklist HELP with the
 * kind (EMAIL, RINGCENTRAL…) as its step. Additive; the rollback refuses once a help request guide exists.
 */
export class HelpGuides1793810000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE it_guides DROP CONSTRAINT it_guides_checklist_check`);
    await q.query(`ALTER TABLE it_guides ADD CONSTRAINT it_guides_checklist_check CHECK (checklist IN ('SETUP','REMOVAL','HELP'))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM it_guides WHERE checklist = 'HELP')
      THEN RAISE EXCEPTION 'A guide for a kind of help request was written; rollback requires a reviewed recovery plan'; END IF; END $$`);
    await q.query(`ALTER TABLE it_guides DROP CONSTRAINT it_guides_checklist_check`);
    await q.query(`ALTER TABLE it_guides ADD CONSTRAINT it_guides_checklist_check CHECK (checklist IN ('SETUP','REMOVAL'))`);
  }
}
