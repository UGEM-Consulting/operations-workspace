import type { DataSource } from 'typeorm';

/**
 * Background jobs Admin › System health shows (section 67 part 2), in the order shown. The job names are recorded in
 * job_runs; the words are the web's (features/health).
 */
export const JOBS = ['TELEGRAM_READ', 'STAFF_ALERTS', 'APPLICANT_UPDATES', 'TELEGRAM_GROUPS', 'ANNOUNCEMENTS', 'LEAVING', 'SAFETY_REMINDERS',
  'INSURANCE_REMINDERS', 'RETENTION', 'SIGNED_COPIES', 'SCAN_SWEEPER', 'CLAIM_VIDEOS'] as const;
export type JobName = (typeof JOBS)[number];

/** A safe code for a failure: a database or system code when there is one, never a message. */
export function failureCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/i.test(code) ? code : 'FAILED';
}

/** Records one run of a job (never throws: recording is best effort and never stops the job). */
export async function recordRun(db: Pick<DataSource, 'query'>, job: JobName, error?: unknown) {
  const ok = error === undefined;
  await db.query(`INSERT INTO job_runs (job, "lastRunAt", "lastOkAt", "lastFailedAt", "failureCode", runs) VALUES ($1, now(), CASE WHEN $2 THEN now() END, CASE WHEN $2 THEN NULL ELSE now() END, $3, 1)
    ON CONFLICT (job) DO UPDATE SET "lastRunAt" = now(), "lastOkAt" = CASE WHEN $2 THEN now() ELSE job_runs."lastOkAt" END,
     "lastFailedAt" = CASE WHEN $2 THEN job_runs."lastFailedAt" ELSE now() END, "failureCode" = CASE WHEN $2 THEN job_runs."failureCode" ELSE $3 END, runs = job_runs.runs + 1`,
  [job, ok, ok ? null : failureCode(error)]).catch(() => undefined);
}

// Failures a job caught itself and carried on from (its run then still counts as failed), per job in this process.
const noted = new Map<JobName, unknown>();
/** For a job that catches its own errors and carries on: its current run is recorded as failed (the first error's code). */
export function noteJobFailure(job: JobName, error: unknown = { code: 'FAILED' }) { if (!noted.has(job)) noted.set(job, error ?? { code: 'FAILED' }); }

/**
 * Runs a job's work and records the run; the work's own error handling is unchanged (an error is passed on). A run counts
 * as failed when the work throws, when it noted a failure (noteJobFailure), or when failed says so of its result.
 */
export async function trackJob<T>(db: Pick<DataSource, 'query'>, job: JobName, work: () => Promise<T>, failed?: (result: T) => boolean): Promise<T> {
  noted.delete(job);
  try {
    const result = await work();
    const error = noted.get(job) ?? (failed?.(result) ? { code: 'FAILED' } : undefined);
    await recordRun(db, job, error);
    return result;
  } catch (error) { await recordRun(db, job, error); throw error; }
  finally { noted.delete(job); }
}
