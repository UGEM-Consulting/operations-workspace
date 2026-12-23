import { AsyncLocalStorage } from 'node:async_hooks';
import type { DataSource } from 'typeorm';
import { EMAIL_REFUSED, SIGN_IN_REFUSED } from '../email/failures';

/**
 * Background jobs Admin › System health shows (section 67 part 2), in the order shown. The job names are recorded in
 * job_runs; the words are the web's (features/health).
 */
export const JOBS = ['SENDING_EMAIL', 'TELEGRAM_READ', 'STAFF_ALERTS', 'APPLICANT_UPDATES', 'TELEGRAM_GROUPS', 'ANNOUNCEMENTS', 'LEAVING', 'SAFETY_REMINDERS',
  'INSURANCE_REMINDERS', 'RETENTION', 'SIGNED_COPIES_APPLICANTS', 'SIGNED_COPIES_DRIVERS', 'SCAN_SWEEPER', 'CLAIM_VIDEOS', 'HELP_REQUESTS', 'GOOGLE_READ', 'RC_READ', 'REMOVAL_FOLLOW_UPS', 'GOOGLE_TRANSFERS'] as const;
export type JobName = (typeof JOBS)[number];

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;
/** What a job can't work without: email, the Telegram bot, either of them, file storage, or its own Google key or RingCentral credential. */
export type JobNeed = 'EMAIL' | 'BOT' | 'EMAIL_OR_BOT' | 'STORAGE' | 'GOOGLE_KEY' | 'RC_CREDENTIAL';
export interface JobRule { everyMs: number; needs?: JobNeed; /** Runs only 7 AM to 7 PM Eastern (readingHours). */ dayHours?: true }
/**
 * Section 90: how often each job runs and what it needs, so System health can say Late, Off or Not set up. The jobs' own
 * timers read everyMs from here, and a job can't be added to JOBS without its row.
 */
export const JOB_RULES: Record<JobName, JobRule> = {
  // Section 93: a sign-in check; every real email counts as a run too (EmailService).
  SENDING_EMAIL: { everyMs: 10 * MINUTE, needs: 'EMAIL' },
  TELEGRAM_READ: { everyMs: 30 * SECOND, needs: 'BOT' },
  STAFF_ALERTS: { everyMs: 2 * MINUTE, needs: 'EMAIL_OR_BOT' },
  APPLICANT_UPDATES: { everyMs: 2 * MINUTE, needs: 'EMAIL_OR_BOT' },
  TELEGRAM_GROUPS: { everyMs: MINUTE, needs: 'BOT' },
  ANNOUNCEMENTS: { everyMs: MINUTE, needs: 'BOT' },
  LEAVING: { everyMs: 10 * MINUTE },
  SAFETY_REMINDERS: { everyMs: 10 * MINUTE, needs: 'EMAIL_OR_BOT' },
  INSURANCE_REMINDERS: { everyMs: HOUR },
  RETENTION: { everyMs: HOUR },
  SIGNED_COPIES_APPLICANTS: { everyMs: 2 * MINUTE, needs: 'STORAGE' },
  SIGNED_COPIES_DRIVERS: { everyMs: 2 * MINUTE, needs: 'STORAGE' },
  SCAN_SWEEPER: { everyMs: 6 * HOUR, needs: 'STORAGE' },
  CLAIM_VIDEOS: { everyMs: MINUTE, needs: 'STORAGE' },
  HELP_REQUESTS: { everyMs: 10 * MINUTE },
  GOOGLE_READ: { everyMs: HOUR, needs: 'GOOGLE_KEY', dayHours: true },
  RC_READ: { everyMs: HOUR, needs: 'RC_CREDENTIAL', dayHours: true },
  REMOVAL_FOLLOW_UPS: { everyMs: HOUR },
  GOOGLE_TRANSFERS: { everyMs: 15 * MINUTE, needs: 'GOOGLE_KEY', dayHours: true },
};
/** A job is Late once it hasn't finished a run for 3 of its usual times, and never under 15 minutes. */
export const lateAfter = (rule: JobRule) => Math.max(3 * rule.everyMs, 15 * MINUTE);
/** The hours the Google and RingCentral jobs run, US Eastern: from 7 AM to 7 PM. */
export function readingHours(at: Date) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(at));
  return hour >= 7 && hour < 19;
}

/** A safe code for a failure: a database or system code when there is one, never a message. */
export function failureCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/i.test(code) ? code : 'FAILED';
}

/**
 * Records one run of a job (never throws: recording is best effort and never stops the job). A run that ended with nothing to
 * do (NOTHING) moves lastRunAt and lastFinishedAt, so a failure stays shown until a run that did its work succeeds; one that
 * stopped because another is still going, or because what it needs isn't set up (UNFINISHED), moves only lastRunAt, which is
 * how a hung job becomes Late.
 */
export async function recordRun(db: Pick<DataSource, 'query'>, job: JobName, error?: unknown, without?: 'NOTHING' | 'UNFINISHED') {
  if (without && error === undefined) {
    await db.query(`INSERT INTO job_runs (job, "lastRunAt", "lastFinishedAt", runs) VALUES ($1, now(), CASE WHEN $2 THEN now() END, 1)
      ON CONFLICT (job) DO UPDATE SET "lastRunAt" = now(), "lastFinishedAt" = CASE WHEN $2 THEN now() ELSE job_runs."lastFinishedAt" END, runs = job_runs.runs + 1`, [job, without === 'NOTHING']).catch(() => undefined);
    return;
  }
  const ok = error === undefined;
  await db.query(`INSERT INTO job_runs (job, "lastRunAt", "lastFinishedAt", "lastOkAt", "lastFailedAt", "failureCode", runs) VALUES ($1, now(), now(), CASE WHEN $2 THEN now() END, CASE WHEN $2 THEN NULL ELSE now() END, $3, 1)
    ON CONFLICT (job) DO UPDATE SET "lastRunAt" = now(), "lastFinishedAt" = now(), "lastOkAt" = CASE WHEN $2 THEN now() ELSE job_runs."lastOkAt" END,
     "lastFailedAt" = CASE WHEN $2 THEN job_runs."lastFailedAt" ELSE now() END, "failureCode" = CASE WHEN $2 THEN job_runs."failureCode" ELSE $3 END, runs = job_runs.runs + 1`,
  [job, ok, ok ? null : failureCode(error)]).catch(() => undefined);
}

// Whether the stored failure is the last thing that happened: an email accepted since then leaves its code in place.
const STILL_FAILING = `job_runs."lastFailedAt" IS NOT NULL AND (job_runs."lastOkAt" IS NULL OR job_runs."lastFailedAt" > job_runs."lastOkAt")`;
/**
 * Section 93: a passing sign-in check. While the email server's last refusal of a message is under 24 hours old it records only
 * that it finished: the sign-in never stopped working then, so only an accepted email, or time, ends that failure. Decided in
 * the upsert itself, so a refusal recorded at the same moment isn't lost. Never throws.
 */
export async function recordEmailCheck(db: Pick<DataSource, 'query'>) {
  await db.query(`INSERT INTO job_runs (job, "lastRunAt", "lastFinishedAt", "lastOkAt", runs) VALUES ('SENDING_EMAIL', now(), now(), now(), 1)
    ON CONFLICT (job) DO UPDATE SET "lastRunAt" = now(), "lastFinishedAt" = now(), runs = job_runs.runs + 1,
     "lastOkAt" = CASE WHEN job_runs."failureCode" = $1 AND ${STILL_FAILING} AND job_runs."lastFailedAt" > now() - interval '24 hours' THEN job_runs."lastOkAt" ELSE now() END`, [EMAIL_REFUSED]).catch(() => undefined);
}
/**
 * Whether the last word from the email server is a sign-in refused under an hour ago. 55 minutes, because the refusal is
 * recorded just after its 10-minute check began, and a full hour would wait for the seventh check instead of the sixth.
 */
export async function emailSignInRefusedLately(db: Pick<DataSource, 'query'>): Promise<boolean> {
  const rows: unknown[] = await db.query(`SELECT 1 FROM job_runs WHERE job = 'SENDING_EMAIL' AND "failureCode" = $1 AND ${STILL_FAILING} AND "lastFailedAt" > now() - interval '55 minutes'`, [SIGN_IN_REFUSED]).catch(() => []);
  return rows.length > 0;
}

interface Run { error?: unknown; skipped?: boolean; unfinished?: boolean }
// The run in progress, per async call chain: overlapping runs of one job (a claim's video run beside its timer's) each keep
// their own failures, and work done outside a tracked run (an announcement sent during a request) touches none.
const current = new AsyncLocalStorage<Run>();
/** For a job that catches its own errors and carries on: the run it belongs to is recorded as failed (the first error's code). */
export function noteJobFailure(error: unknown = { code: 'FAILED' }) { const run = current.getStore(); if (run && run.error === undefined) run.error = error ?? { code: 'FAILED' }; }
/** A run that ended with nothing to do (not its day, switched off): it finished, and counts as neither success nor failure. */
export function skipJobRun() { const run = current.getStore(); if (run) run.skipped = true; }
/** A run that stopped because another is still going, or because what it needs isn't set up: it hasn't finished (section 90). */
export function unfinishedJobRun() { const run = current.getStore(); if (run) run.unfinished = true; }

/**
 * Runs a job's work and records the run; the work's own error handling is unchanged (an error is passed on). A run counts
 * as failed when the work throws, noted a failure, or failed says so of its result; as unfinished when it called
 * unfinishedJobRun; as skipped when it called skipJobRun or skipped says so of its result.
 */
export async function trackJob<T>(db: Pick<DataSource, 'query'>, job: JobName, work: () => Promise<T>,
  check: { failed?: (result: T) => boolean; skipped?: (result: T) => boolean } = {}): Promise<T> {
  const run: Run = {};
  return current.run(run, async () => {
    try {
      const result = await work();
      const error = run.error ?? (check.failed?.(result) ? { code: 'FAILED' } : undefined);
      await recordRun(db, job, error, run.unfinished ? 'UNFINISHED' : run.skipped || check.skipped?.(result) ? 'NOTHING' : undefined);
      return result;
    } catch (error) { await recordRun(db, job, error); throw error; }
  });
}
