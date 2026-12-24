import type { MessageReason } from '../../common/delivery-reasons';

/**
 * Section 93 slice 4: why a copy was skipped, when that means somebody missed something, as System health names it. Any other
 * reason to skip (no longer needed or true, not for them any more, taken back…) isn't here: nobody missed anything.
 */
export const LOST_REASONS = ['NO_BOT', 'NO_EMAIL', 'NOT_CONNECTED', 'NO_ADDRESS', 'UNLINKED'] as const;
export type LostReason = (typeof LOST_REASONS)[number];
const LOST = { DISABLED: `CASE WHEN channel = 'EMAIL' THEN 'NO_EMAIL' ELSE 'NO_BOT' END`, NOT_CONNECTED: `'NOT_CONNECTED'`, NO_ADDRESS: `'NO_ADDRESS'`, UNLINKED: `'UNLINKED'` } as const satisfies Partial<Record<MessageReason, string>>;
const REASON = `CASE "failureCode" ${Object.entries(LOST).map(([code, reason]) => `WHEN '${code}' THEN ${reason}`).join(' ')} END`;

const RECENT = `d."createdAt" > now() - interval '7 days'`;
/**
 * Every copy of every alert of the last 7 days: what (kind), about which record (about), to whom (a role, an applicant, a driver
 * or a group's purpose, never a name) and what happened to it. Copies of one alert share kind, about and createdAt, the moment
 * of the transaction that queued them. INSURANCE_EXPIRING is sent for a policy and for an MC's COI, which are on two pages, so a COI
 * has a kind of its own here. A Safety reminder is its own row; the weekly summary goes with its group's copy.
 * Not here: announcements (they wait for a group, and are only skipped when taken back), and the two help alerts that join one
 * already waiting (a possible request, a password in a group): they would be listed though someone was told.
 */
const COPIES = `
 SELECT CASE WHEN i.kind = 'COI' THEN 'INSURANCE_EXPIRING_COI' ELSE d.kind END AS kind, d."referenceId"::text AS about, coalesce(u.role::text, 'APPLICANT') AS "to", d.channel, d.status, d."failureCode", d."createdAt"
  FROM notification_deliveries d LEFT JOIN users u ON u.id = d."recipientId" LEFT JOIN insurance_reminders i ON d.kind = 'INSURANCE_EXPIRING' AND i.id = d."referenceId"
  WHERE ${RECENT} AND d.kind NOT IN ('IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD')
 UNION ALL SELECT d.kind, d."referenceId"::text, 'GROUP_' || g.purpose, 'TELEGRAM', d.status, d."failureCode", d."createdAt"
  FROM telegram_group_deliveries d JOIN telegram_groups g ON g.id = d."groupId" WHERE ${RECENT} AND d.kind <> 'IT_HELP_POSSIBLE'
 UNION ALL SELECT r."newStatus"::text, d."reviewId"::text, 'APPLICANT', d.channel, d.status, d."failureCode", d."createdAt"
  FROM applicant_update_deliveries d JOIN application_reviews r ON r.id = d."reviewId" WHERE ${RECENT}
 UNION ALL SELECT CASE WHEN b.id IS NULL THEN 'DRIVER_REMINDER' WHEN b.kind = 'WEEKLY' THEN 'SAFETY_WEEKLY' ELSE 'SAFETY_DAILY' END, CASE WHEN b.kind = 'WEEKLY' THEN NULL ELSE d.id::text END,
  coalesce(u.role::text, 'DRIVER'), d.channel, d.status, d."failureCode", d."createdAt"
  FROM safety_reminder_deliveries d LEFT JOIN safety_reminder_batches b ON b.id = d."batchId" LEFT JOIN users u ON u.id = b."recipientId" WHERE ${RECENT}`;
/**
 * A notice in someone's bell made with the alert, for the four alerts that have one: Dispatch changed a driver's truck group,
 * Insurance asked for an incident, IT finished a setup, and IT finished a removal. By its kind too, because one save can also write
 * a notice about something else.
 */
const IN_BELL = `EXISTS (SELECT 1 FROM portal_notifications n WHERE n."createdAt" = a."createdAt" AND CASE a.kind
  WHEN 'TRUCK_GROUP_CHANGE' THEN n.kind IN ('DRIVER_DISPATCH_CHANGED', 'DRIVER_LEFT_GROUP') AND n."driverId"::text = a.about
  WHEN 'INCIDENT_ASKED' THEN n.kind = 'CLAIM_ACCIDENT_TO_RECORD'
  WHEN 'ONB_SETUP_DONE' THEN n.kind = 'IT_ONBOARDING_COMPLETED' WHEN 'ONB_REMOVED' THEN n.kind = 'IT_REMOVAL_COMPLETED' ELSE false END)`;

/** Alerts that reached nobody: one line for each kind, who they were for and why, with how many and the latest. */
export interface LostLine { kind: string; to: string[]; reasons: LostReason[]; count: number; latest: Date }
/**
 * An alert reached nobody when every copy of it was skipped, at least one for a reason in LOST_REASONS, and it left no notice in a
 * bell. One copy sent, waiting or failed is enough to leave it out: that one is, or was, on the page by itself. So is one dropped
 * because the matter was already done: nobody missed anything.
 * First the ones lost because Telegram or email wasn't set up, which the banner counts, then the newest.
 */
export function reachedNobody(db: { query(sql: string): Promise<LostLine[]> }): Promise<LostLine[]> {
  return db.query(`WITH alerts AS (SELECT kind, about, "createdAt", array_agg(DISTINCT "to" COLLATE "C" ORDER BY "to" COLLATE "C") AS "to", array_remove(array_agg(DISTINCT (${REASON}) COLLATE "C" ORDER BY (${REASON}) COLLATE "C"), NULL) AS reasons
     FROM (${COPIES}) c GROUP BY kind, about, "createdAt" HAVING bool_and(status = 'SKIPPED')
      AND NOT coalesce(bool_or("failureCode" IN ('NO_LONGER_DUE', 'NO_LONGER_TRUE')), false))
    SELECT kind, "to", reasons, count(*)::integer AS count, max("createdAt") AS latest FROM alerts a WHERE cardinality(reasons) > 0 AND NOT ${IN_BELL}
    GROUP BY kind, "to", reasons ORDER BY reasons && ARRAY['NO_BOT', 'NO_EMAIL'] DESC, latest DESC, kind, "to"`);
}
