import { type JobRule, lateAfter, readingHours } from './job-runs';

/** Section 90: the states System health (and Needs you) show for a background job. The first that fits wins, in this order. */
export const JOB_STATES = ['OFF', 'LOST_SETUP', 'NOT_SET_UP', 'FAILING', 'LATE', 'NOTHING_YET', 'WORKING'] as const;
export type JobState = (typeof JOB_STATES)[number];
/** The states a person should look at. */
export const NEEDS_LOOK: readonly JobState[] = ['LOST_SETUP', 'FAILING', 'LATE'];

/** Where a job was turned off: SERVER is a setting on the API's host, the others are pages here. */
export const OFF_IN = ['GOOGLE_CHECKS', 'GOOGLE_ACTIONS', 'RC_CHECKS', 'RETENTION', 'SERVER'] as const;
/** Why reads are paused, a Monday run counts as failed or staff get no sign-in codes, when no failure code says it. */
export const JOB_REASONS = ['KEY_REFUSED', 'KEY_UNREADABLE', 'KEY_NOT_TESTED', 'RC_REFUSED', 'RC_UNREADABLE', 'RC_NOT_TESTED', 'DIDNT_FINISH', 'NO_STAFF_SENDER'] as const;
export type OffIn = (typeof OFF_IN)[number];
export type JobReason = (typeof JOB_REASONS)[number];

/** A job that lost its setup counts as a problem this long after its last good run; later it is only Not set up. */
const LOST_FOR_MS = 30 * 86_400_000;
const HOUR_MS = 3600_000;

export interface JobFacts {
  rule: JobRule;
  lastFinishedAt: Date | null; lastOkAt: Date | null; lastFailedAt: Date | null; failureCode: string | null;
  /** Its switch is off: where. */
  off?: OffIn | null;
  /** What it needs isn't set up on this server. */
  missing?: boolean;
  /** Its reads are paused, or its Monday run failed, for a reason we know: waiting or restarting can't help. */
  reason?: JobReason | null;
  /** When its settings last changed, or its key or credential last passed a test. */
  changedAt?: Date | null;
}
export interface JobVerdict {
  state: JobState; needsLook: boolean;
  /** The latest of its last finished, good and failed runs (an older API records only the last two). */
  lastFinishedAt: Date | null;
  off: OffIn | null; reason: JobReason | null;
  /** Late: when it should have finished by, and when the server restarted since its last run. */
  dueAt: Date | null; restartedAt: Date | null;
}

const latest = (...times: (Date | null | undefined)[]) => times.reduce<Date | null>((last, time) => time && (!last || time > last) ? time : last, null);

/** When a job that counts from `from` is Late. A job that runs 7 AM to 7 PM Eastern counts only those hours. */
export function dueAt(from: Date, rule: JobRule): Date {
  if (!rule.dayHours) return new Date(from.getTime() + lateAfter(rule));
  // Hour by hour: Eastern is always whole hours from UTC, so an hour is all inside the day or all outside it.
  let at = from.getTime();
  for (let left = lateAfter(rule); left > 0;) {
    const next = (Math.floor(at / HOUR_MS) + 1) * HOUR_MS;
    if (!readingHours(new Date(at))) { at = next; continue; }
    const step = Math.min(left, next - at);
    left -= step; at += step;
  }
  return new Date(at);
}

/**
 * Whether a job reaches the administrators' Needs you: Late or No longer set up at once, Failing once it hasn't worked for its
 * own Late time (from its last good run, settings change or passed test, or the server's start when there is none), so one bad
 * read doesn't flash there and a restart doesn't hide it. Staff codes with no sender (section 93) are there at once: only a
 * changed setting and a restart end that.
 */
export function needsYou(state: JobState, facts: JobFacts, startedAt: Date, now = new Date()): boolean {
  return state === 'FAILING' ? facts.reason === 'NO_STAFF_SENDER' || now >= dueAt(latest(facts.lastOkAt, facts.changedAt) ?? startedAt, facts.rule) : NEEDS_LOOK.includes(state);
}

/** The one rule for a job's state (rules sheet section 90, States). startedAt: when this server started. */
export function jobState(facts: JobFacts, startedAt: Date, now = new Date()): JobVerdict {
  const { lastOkAt, lastFailedAt, changedAt = null } = facts;
  const lastFinishedAt = latest(facts.lastFinishedAt, lastOkAt, lastFailedAt);
  const verdict = (state: JobState, more: Partial<JobVerdict> = {}): JobVerdict => ({ state, needsLook: NEEDS_LOOK.includes(state), lastFinishedAt, off: null, reason: null, dueAt: null, restartedAt: null, ...more });
  if (facts.off) return verdict('OFF', { off: facts.off });
  if (facts.missing) return verdict(lastOkAt && now.getTime() - lastOkAt.getTime() < LOST_FOR_MS ? 'LOST_SETUP' : 'NOT_SET_UP');
  if (facts.reason) return verdict('FAILING', { reason: facts.reason });
  // A failure from before its settings changed, or before a new key passed its test, says nothing about it now.
  if (lastFailedAt && (!lastOkAt || lastFailedAt > lastOkAt) && (!changedAt || lastFailedAt > changedAt)) return verdict('FAILING');
  const due = dueAt(latest(lastFinishedAt ?? startedAt, changedAt)!, facts.rule);
  if (now >= due) return verdict('LATE', { dueAt: due, restartedAt: lastFinishedAt && startedAt > lastFinishedAt ? startedAt : null });
  return verdict(!lastOkAt && !lastFailedAt ? 'NOTHING_YET' : 'WORKING');
}
