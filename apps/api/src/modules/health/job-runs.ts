import { AsyncLocalStorage } from 'node:async_hooks';
import type { DataSource } from 'typeorm';

/**
 * Background jobs Admin › System health shows (section 67 part 2), in the order shown. The job names are recorded in
 * job_runs; the words are the web's (features/health).
 */
export const JOBS = ['TELEGRAM_READ', 'STAFF_ALERTS', 'APPLICANT_UPDATES', 'TELEGRAM_GROUPS', 'ANNOUNCEMENTS', 'LEAVING', 'SAFETY_REMINDERS',
  'INSURANCE_REMINDERS', 'RETENTION', 'SIGNED_COPIES_APPLICANTS', 'SIGNED_COPIES_DRIVERS', 'SCAN_SWEEPER', 'CLAIM_VIDEOS', 'HELP_REQUESTS', 'GOOGLE_READ', 'RC_READ', 'REMOVAL_FOLLOW_UPS', 'GOOGLE_TRANSFERS'] as const;
export type JobName = (typeof JOBS)[number];

/** A safe code for a failure: a database or system code when there is one, never a message. */
export function failureCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/i.test(code) ? code : 'FAILED';
}

/**
 * Records one run of a job (never throws: recording is best effort and never stops the job). A skipped run (nothing to do,
 * or another instance has it) moves only lastRunAt, so a failure stays shown until a run that did its work succeeds.
 */
export async function recordRun(db: Pick<DataSource, 'query'>, job: JobName, error?: unknown, skipped = false) {
  if (skipped && error === undefined) {
    await db.query(`INSERT INTO job_runs (job, "lastRunAt", runs) VALUES ($1, now(), 1) ON CONFLICT (job) DO UPDATE SET "lastRunAt" = now(), runs = job_runs.runs + 1`, [job]).catch(() => undefined);
    return;
  }
  const ok = error === undefined;
  await db.query(`INSERT INTO job_runs (job, "lastRunAt", "lastOkAt", "lastFailedAt", "failureCode", runs) VALUES ($1, now(), CASE WHEN $2 THEN now() END, CASE WHEN $2 THEN NULL ELSE now() END, $3, 1)
    ON CONFLICT (job) DO UPDATE SET "lastRunAt" = now(), "lastOkAt" = CASE WHEN $2 THEN now() ELSE job_runs."lastOkAt" END,
     "lastFailedAt" = CASE WHEN $2 THEN job_runs."lastFailedAt" ELSE now() END, "failureCode" = CASE WHEN $2 THEN job_runs."failureCode" ELSE $3 END, runs = job_runs.runs + 1`,
  [job, ok, ok ? null : failureCode(error)]).catch(() => undefined);
}

// The run in progress, per async call chain: overlapping runs of one job (a claim's video run beside its timer's) each keep
// their own failures, and work done outside a tracked run (an announcement sent during a request) touches none.
const current = new AsyncLocalStorage<{ error?: unknown; skipped?: boolean }>();
/** For a job that catches its own errors and carries on: the run it belongs to is recorded as failed (the first error's code). */
export function noteJobFailure(error: unknown = { code: 'FAILED' }) { const run = current.getStore(); if (run && run.error === undefined) run.error = error ?? { code: 'FAILED' }; }
/** A run with nothing to do (not its day, switched off, another instance has it): it counts as neither success nor failure. */
export function skipJobRun() { const run = current.getStore(); if (run) run.skipped = true; }

/**
 * Runs a job's work and records the run; the work's own error handling is unchanged (an error is passed on). A run counts
 * as failed when the work throws, noted a failure, or failed says so of its result; as skipped when it called skipJobRun
 * or skipped says so of its result.
 */
export async function trackJob<T>(db: Pick<DataSource, 'query'>, job: JobName, work: () => Promise<T>,
  check: { failed?: (result: T) => boolean; skipped?: (result: T) => boolean } = {}): Promise<T> {
  const run: { error?: unknown; skipped?: boolean } = {};
  return current.run(run, async () => {
    try {
      const result = await work();
      const error = run.error ?? (check.failed?.(result) ? { code: 'FAILED' } : undefined);
      await recordRun(db, job, error, !!run.skipped || !!check.skipped?.(result));
      return result;
    } catch (error) { await recordRun(db, job, error); throw error; }
  });
}
