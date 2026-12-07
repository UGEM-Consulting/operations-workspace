import { MigrationInterface, QueryRunner } from 'typeorm';
// Videos in claim reports (Design System section 54, approved 2026-12-07).
// - claim_report_photos also holds videos (video/mp4, video/quicktime) with their length and size; "notKept" says why one
//   isn't kept (TOO_LARGE: over Telegram's 20 MB limit for bots; TOO_MANY: past 5 in a report), and "keptAt" when the video
//   was fetched from Telegram into private storage (the first time someone played it, or when it was taken into a claim).
//   "fetchingAt" is the lease of the one fetch under way (held by no connection, it runs out if the API stops); "claimFileId" the
//   claim file a video became, so the claim video job knows what a claim doesn't have yet; "fetchTries" its failed runs, after
//   which a video is FAILED (Telegram wouldn't send it).
// - claim_files also holds videos, with their length.
// Additive, but an older API takes any row that isn't a PDF for a photo: during an overlapping deploy it lists a video as a photo
// that won't open (after trying to fetch it) and counts it as a photo on the bot's status line; deploy at a quiet time. The
// rollback refuses while any video, or note of one not kept, exists.
const OLD = `'image/jpeg','application/pdf'`, NEW = `'image/jpeg','application/pdf','video/mp4','video/quicktime'`;
async function replaceTypeCheck(q: QueryRunner, table: string, types: string) {
 const checks: { conname: string }[] = await q.query(`SELECT conname FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%contentType%'`, [table]);
 for (const { conname } of checks) await q.query(`ALTER TABLE ${table} DROP CONSTRAINT "${conname}"`);
 await q.query(`ALTER TABLE ${table} ADD CONSTRAINT "CHK_${table}_content_type" CHECK ("contentType" IN (${types}))`);
}
export class ClaimVideos1793490000000 implements MigrationInterface {
 name = 'ClaimVideos1793490000000';

 async up(q: QueryRunner): Promise<void> {
  await replaceTypeCheck(q, 'claim_report_photos', NEW);
  await q.query(`ALTER TABLE claim_report_photos ADD COLUMN "durationSeconds" integer NULL, ADD COLUMN "byteSize" bigint NULL,
   ADD COLUMN "notKept" varchar(10) NULL CHECK ("notKept" IN ('TOO_LARGE','TOO_MANY','FAILED')), ADD COLUMN "keptAt" timestamptz NULL,
   ADD COLUMN "fetchingAt" timestamptz NULL, ADD COLUMN "fetchTries" integer NOT NULL DEFAULT 0, ADD COLUMN "claimFileId" uuid NULL`);
  await replaceTypeCheck(q, 'claim_files', NEW);
  await q.query(`ALTER TABLE claim_files ADD COLUMN "durationSeconds" integer NULL`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM claim_report_photos WHERE "contentType" LIKE 'video/%' OR "notKept" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM claim_files WHERE "contentType" LIKE 'video/%') AS found`);
  if (found.found) throw new Error('Refusing to roll back claim videos: videos from claim reports are recorded.');
  await q.query(`ALTER TABLE claim_files DROP COLUMN "durationSeconds"`);
  await replaceTypeCheck(q, 'claim_files', OLD);
  await q.query(`ALTER TABLE claim_report_photos DROP COLUMN "claimFileId", DROP COLUMN "fetchTries", DROP COLUMN "fetchingAt", DROP COLUMN "keptAt", DROP COLUMN "notKept", DROP COLUMN "byteSize", DROP COLUMN "durationSeconds"`);
  await replaceTypeCheck(q, 'claim_report_photos', OLD);
 }
}
