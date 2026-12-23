import type { JobName } from './job-runs';

/** The five outboxes System health and the home page count, and the job that sends each. */
export const OUTBOX_JOB = { STAFF: 'STAFF_ALERTS', APPLICANT: 'APPLICANT_UPDATES', GROUPS: 'TELEGRAM_GROUPS', SAFETY: 'SAFETY_REMINDERS', ANNOUNCEMENTS: 'ANNOUNCEMENTS' } as const satisfies Record<string, JobName>;
export type Outbox = keyof typeof OUTBOX_JOB;
const TABLE: Record<Outbox, string> = { STAFF: 'notification_deliveries', APPLICANT: 'applicant_update_deliveries', GROUPS: 'telegram_group_deliveries', SAFETY: 'safety_reminder_deliveries', ANNOUNCEMENTS: 'team_announcement_deliveries' };
/** Only these two can be put back by hand, which clears when they were last tried. */
const PUT_BACK: readonly Outbox[] = ['STAFF', 'APPLICANT'];

/** A claim nobody finished for this long. */
export const STUCK = `(status = 'SENDING' AND "claimedAt" < now() - interval '10 minutes')`;
/** Section 93: nothing has happened to it for over an hour, since its last try, or since it was put back or made. */
export const waitingSql = (retriedAt = '"retriedAt"') => `(status = 'PENDING' AND greatest("claimedAt", ${retriedAt}, "createdAt") < now() - interval '1 hour')`;

export interface OutboxCount {
  outbox: Outbox;
  /** Not delivered in the last 7 days, without the ones to accounts that are turned off: nothing can be done about those. */
  failed: number;
  turnedOff: number; stuck: number; waiting: number;
}
/**
 * Section 93: the one count for each outbox, for System health and for the home page, so the two can't disagree. Counts only,
 * never who a message is for.
 */
export function outboxCounts(db: { query(sql: string): Promise<OutboxCount[]> }): Promise<OutboxCount[]> {
  const recent = `status = 'FAILED' AND "createdAt" > now() - interval '7 days'`;
  return db.query((Object.keys(TABLE) as Outbox[]).map(outbox => `SELECT '${outbox}' AS outbox,
    count(*) FILTER (WHERE ${recent} AND "failureCode" IS DISTINCT FROM 'INACTIVE')::integer AS failed,
    count(*) FILTER (WHERE ${recent} AND "failureCode" = 'INACTIVE')::integer AS "turnedOff",
    count(*) FILTER (WHERE ${STUCK})::integer AS stuck,
    count(*) FILTER (WHERE ${waitingSql(PUT_BACK.includes(outbox) ? undefined : 'NULL')})::integer AS waiting
    FROM ${TABLE[outbox]} WHERE status IN ('FAILED', 'SENDING', 'PENDING')`).join(' UNION ALL '));
}
