import { JOB_RULES, JOBS, lateAfter, readingHours } from '../src/modules/health/job-runs';
import { dueAt, type JobFacts, jobState } from '../src/modules/health/job-states';

// Section 90 (rules sheet, States and Each job): the one rule for what System health says about a background job.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const now = new Date('2026-12-22T15:21:00Z'); // Tuesday 10:21 AM Eastern
const ago = (ms: number) => new Date(now.getTime() - ms);
const started = ago(5 * DAY);
const facts = (over: Partial<JobFacts> = {}): JobFacts => ({ rule: JOB_RULES.SAFETY_REMINDERS, lastFinishedAt: ago(5 * MIN), lastOkAt: ago(5 * MIN), lastFailedAt: null, failureCode: null, ...over });
const state = (over: Partial<JobFacts> = {}, since = started, at = now) => jobState(facts(over), since, at);

describe('a background job’s state (section 90)', () => {
  it('is Late after 3 of its usual times, never under 15 minutes, for every job', () => {
    const minutes = Object.fromEntries(JOBS.map(job => [job, lateAfter(JOB_RULES[job]) / MIN]));
    expect(minutes).toEqual({ TELEGRAM_READ: 15, STAFF_ALERTS: 15, APPLICANT_UPDATES: 15, TELEGRAM_GROUPS: 15, ANNOUNCEMENTS: 15, LEAVING: 30, SAFETY_REMINDERS: 30, INSURANCE_REMINDERS: 180, RETENTION: 180,
      SIGNED_COPIES_APPLICANTS: 15, SIGNED_COPIES_DRIVERS: 15, SCAN_SWEEPER: 1080, CLAIM_VIDEOS: 15, HELP_REQUESTS: 30, GOOGLE_READ: 180, RC_READ: 180, REMOVAL_FOLLOW_UPS: 180, GOOGLE_TRANSFERS: 45 });
  });
  it('turns Late exactly at its time and says when it should have finished', () => {
    const last = ago(30 * MIN);
    expect(state({ lastFinishedAt: last, lastOkAt: last }, started, new Date(now.getTime() - 1)).state).toBe('WORKING');
    expect(state({ lastFinishedAt: last, lastOkAt: last })).toMatchObject({ state: 'LATE', needsLook: true, dueAt: now, restartedAt: null });
  });
  it('counts a run that found nothing to do, or failed, as finished', () => {
    expect(state({ lastOkAt: ago(9 * HOUR) }).state).toBe('WORKING');
    // An older API records only the good and failed runs.
    expect(state({ lastFinishedAt: null, lastOkAt: ago(5 * MIN) })).toMatchObject({ state: 'WORKING', lastFinishedAt: ago(5 * MIN) });
    expect(state({ lastFinishedAt: ago(9 * HOUR), lastOkAt: null, lastFailedAt: ago(2 * MIN) })).toMatchObject({ state: 'FAILING', lastFinishedAt: ago(2 * MIN) });
  });
  it('stays Late after a restart until a run finishes, and names the restart', () => {
    const last = ago(4 * HOUR);
    expect(state({ lastFinishedAt: last, lastOkAt: last }, ago(2 * MIN))).toMatchObject({ state: 'LATE', restartedAt: ago(2 * MIN) });
  });
  it('counts a job that never finished from when the server started', () => {
    const never = { lastFinishedAt: null, lastOkAt: null };
    expect(state(never, ago(29 * MIN))).toMatchObject({ state: 'NOTHING_YET', needsLook: false, lastFinishedAt: null });
    expect(state(never, ago(31 * MIN))).toMatchObject({ state: 'LATE', dueAt: ago(MIN), restartedAt: null });
  });
  it('counts only 7 AM to 7 PM Eastern for Google and RingCentral', () => {
    const rule = JOB_RULES.GOOGLE_READ;
    // Dec 21, 6:58 PM: 2 minutes that evening, the rest from 7 AM.
    expect(dueAt(new Date('2026-12-21T23:58:00Z'), rule)).toEqual(new Date('2026-12-22T14:58:00Z'));
    // The clocks change on Nov 1, 2026: still 3 hours of the day.
    expect(dueAt(new Date('2026-10-31T22:30:00Z'), rule)).toEqual(new Date('2026-11-01T14:30:00Z'));
    // Read at 6:30 PM: never Late overnight, Late from 9:30 AM.
    const last = new Date('2026-12-21T23:30:00Z'), at = (iso: string) => state({ rule, lastFinishedAt: last, lastOkAt: last }, started, new Date(iso)).state;
    expect([at('2026-12-22T04:00:00Z'), at('2026-12-22T14:29:00Z'), at('2026-12-22T14:30:00Z')]).toEqual(['WORKING', 'WORKING', 'LATE']);
    expect(readingHours(new Date('2026-12-22T00:00:00Z'))).toBe(false);
  });
  it('gives a job whose settings just changed, or whose key just passed its test, its time again', () => {
    const last = ago(3 * DAY), changedAt = ago(10 * MIN);
    expect(state({ lastFinishedAt: last, lastOkAt: last, changedAt }).state).toBe('WORKING');
    expect(state({ lastFinishedAt: last, lastOkAt: last, changedAt: ago(40 * MIN) })).toMatchObject({ state: 'LATE', dueAt: ago(10 * MIN) });
    // A failure from before the change no longer counts; one after it does.
    expect(state({ lastOkAt: ago(2 * HOUR), lastFailedAt: ago(20 * MIN), changedAt }).state).toBe('WORKING');
    expect(state({ lastOkAt: ago(2 * HOUR), lastFailedAt: ago(5 * MIN), changedAt }).state).toBe('FAILING');
  });
  it('says Off before anything else, then the missing setup, then a known reason, then a failure, then Late', () => {
    const bad: Partial<JobFacts> = { off: 'SERVER', missing: true, reason: 'KEY_REFUSED', lastOkAt: ago(2 * DAY), lastFailedAt: ago(DAY), lastFinishedAt: ago(DAY) };
    expect(state(bad)).toMatchObject({ state: 'OFF', off: 'SERVER', needsLook: false, reason: null });
    expect(state({ ...bad, off: null })).toMatchObject({ state: 'LOST_SETUP', needsLook: true });
    expect(state({ ...bad, off: null, missing: false })).toMatchObject({ state: 'FAILING', reason: 'KEY_REFUSED' });
    expect(state({ ...bad, off: null, missing: false, reason: null })).toMatchObject({ state: 'FAILING', reason: null });
    expect(state({ ...bad, off: null, missing: false, reason: null, lastFailedAt: null })).toMatchObject({ state: 'LATE' });
  });
  it('calls a lost setup a problem for 30 days after its last good run, then only Not set up', () => {
    expect(state({ missing: true, lastOkAt: ago(30 * DAY - MIN) }).state).toBe('LOST_SETUP');
    expect(state({ missing: true, lastOkAt: ago(30 * DAY) })).toMatchObject({ state: 'NOT_SET_UP', needsLook: false });
    expect(state({ missing: true, lastOkAt: null }).state).toBe('NOT_SET_UP');
  });
});
