import { MigrationInterface, QueryRunner } from 'typeorm';
// The claims review (Dec 7, 2026): claim_reports."botReplyTo" is the group message the bot's report message answers (the /claim,
// #claim or keyword message), kept with the topic ("botThreadId") from the first try, so a message Telegram rate-limited is sent
// again later in the same place. "botSendFailedAt" is when that send failed in a way that posted nothing (a rate limit or Telegram's
// server error), kept from the first failure: only such a report is sent again, within that hour, from "botRetryAt" (a minute
// later, or what Telegram asked for). Videos already counted as not kept when a claim took their report before this version
// (past 5, or too large by the size Telegram gave when it arrived) are marked done (fetchTries 10), so the claim video job never
// notes them twice; one found not kept only later (played after the claim took it) is left for the job, which notes it once.
// Additive: an older API ignores them. Its rollback drops them, since they only place a retry.
export class ClaimMessageRetry1793500000000 implements MigrationInterface {
 name = 'ClaimMessageRetry1793500000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claim_reports ADD COLUMN "botReplyTo" bigint NULL, ADD COLUMN "botSendFailedAt" timestamptz NULL, ADD COLUMN "botRetryAt" timestamptz NULL`);
  await q.query(`UPDATE claim_report_photos p SET "fetchTries" = 10 FROM claim_reports r WHERE r.id = p."reportId" AND r."claimId" IS NOT NULL AND p."contentType" LIKE 'video/%'
   AND (p."notKept" = 'TOO_MANY' OR (p."notKept" = 'TOO_LARGE' AND p."byteSize" > 20971520))`);
 }

 async down(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE claim_reports DROP COLUMN "botRetryAt", DROP COLUMN "botSendFailedAt", DROP COLUMN "botReplyTo"`);
 }
}
