import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 72 (approved 2026-12-10): the claims roles add a video to a claim from a computer or phone. The browser sends it
// straight to the private bucket through an upload the API opens; claim_video_uploads records each upload the API opened (never
// its address), until it is added, cancelled, refused or runs out (24 hours); "aliveAt" is when the page last said it is still
// sending, so an upload a closed tab left behind stops counting toward the limits after a few minutes. A video added this way is recorded before its
// fingerprint is worked out (a background job reads up to 250 MB once), so claim_files.sha256 may be empty, but only for such a
// video. Additive: an older API never reads the table and writes every fingerprint. Its rollback refuses while any upload is
// recorded or any fingerprint is still empty.
export class ClaimVideoUploads1793620000000 implements MigrationInterface {
 name = 'ClaimVideoUploads1793620000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE claim_video_uploads (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "claimId" uuid NOT NULL REFERENCES claims(id),
   "fileId" uuid NOT NULL UNIQUE, "contentType" varchar(20) NOT NULL CHECK ("contentType" IN ('video/mp4','video/quicktime')),
   "byteSize" bigint NOT NULL CHECK ("byteSize" > 0 AND "byteSize" <= 262144000), item varchar(30) NULL, name varchar(160) NULL,
   "durationSeconds" integer NULL CHECK ("durationSeconds" BETWEEN 0 AND 86400), "createdBy" uuid NOT NULL REFERENCES users(id),
   status varchar(10) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','ADDED','CANCELLED','REFUSED')),
   "createdAt" timestamptz NOT NULL DEFAULT now(), "aliveAt" timestamptz NOT NULL DEFAULT now(), "expiresAt" timestamptz NOT NULL, "endedAt" timestamptz NULL)`);
  // The counts at start read only uploads still waiting: per claim, and per person (at most 3 at once).
  await q.query(`CREATE INDEX "IDX_claim_video_uploads_waiting" ON claim_video_uploads ("claimId", "createdBy") WHERE status = 'WAITING'`);
  await q.query(`CREATE INDEX "IDX_claim_video_uploads_mine" ON claim_video_uploads ("createdBy") WHERE status = 'WAITING'`);
  await q.query(`ALTER TABLE claim_files ALTER COLUMN sha256 DROP NOT NULL`);
  // The fingerprint job's lease: one instance reads each file, and a failed one waits for the lease to run out.
  await q.query(`ALTER TABLE claim_files ADD COLUMN "fingerprintAt" timestamptz NULL`);
  await q.query(`ALTER TABLE claim_files ADD CONSTRAINT "CHK_claim_files_sha256" CHECK (sha256 IS NOT NULL OR (source = 'UPLOAD' AND "contentType" IN ('video/mp4','video/quicktime')))`);
  // The fingerprint job reads only these (a handful at a time).
  await q.query(`CREATE INDEX "IDX_claim_files_no_fingerprint" ON claim_files ("createdAt") WHERE sha256 IS NULL`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [{ found }] = await q.query(`SELECT EXISTS(SELECT 1 FROM claim_video_uploads) OR EXISTS(SELECT 1 FROM claim_files WHERE sha256 IS NULL) AS found`);
  if (found) throw new Error('Refusing to roll back ClaimVideoUploads: videos were uploaded to claims, or a fingerprint is still being worked out.');
  await q.query(`DROP INDEX "IDX_claim_files_no_fingerprint"`);
  await q.query(`ALTER TABLE claim_files DROP CONSTRAINT "CHK_claim_files_sha256"`);
  await q.query(`ALTER TABLE claim_files ALTER COLUMN sha256 SET NOT NULL`);
  await q.query(`ALTER TABLE claim_files DROP COLUMN "fingerprintAt"`);
  await q.query(`DROP TABLE claim_video_uploads`);
 }
}
