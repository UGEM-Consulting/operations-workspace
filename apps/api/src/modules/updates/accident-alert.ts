import type { EntityManager } from 'typeorm';
import { SAFETY_LEADERS_SQL } from '../users/user.entity';
import { updatedRows } from '../../common/changed-rows';
import { alertTargets, queueGroupAlert } from './groups';

type Q = Pick<EntityManager, 'query'>;

/**
 * Who Safety's claim alerts go to (section 56): the driver's Safety Manager now, or for a driver who left their last one, else every
 * active Safety Director and GM, as Safety's notices go (notices.ts). With no driver known, the Safety Director and the GM.
 */
export async function safetyPeople(q: Q, driverId: string | null): Promise<{ id: string; linked: boolean }[]> {
 return q.query(`WITH contact AS (
   SELECT u.id FROM users u WHERE u.status = 'ACTIVE' AND u.role = 'SAFETY_STAFF' AND u.id = (
    SELECT o."ownerId" FROM driver_owners o WHERE o."driverId" = $1 AND (o."endedAt" IS NULL OR EXISTS(SELECT 1 FROM drivers d WHERE d.id = $1 AND d.status = 'LEFT'))
    ORDER BY o."endedAt" DESC NULLS FIRST, o."startedAt" DESC LIMIT 1))
  SELECT u.id, EXISTS(SELECT 1 FROM staff_telegram_links l WHERE l."userId" = u.id) AS linked FROM users u
  WHERE u.id IN (SELECT id FROM contact) OR (NOT EXISTS(SELECT 1 FROM contact) AND u.role::text IN ${SAFETY_LEADERS_SQL} AND u.status = 'ACTIVE')
  ORDER BY u."createdAt", u.id`, [driverId]);
}

/** Queues one alert per person; returns the ids to send after the caller's transaction commits (the sweeper sends any left). */
async function queuePeople(q: Q, kind: 'ACCIDENT_REPORTED' | 'INCIDENT_ASKED', people: { id: string; linked: boolean }[], referenceId: string, botOn: boolean): Promise<string[]> {
 const ids: string[] = [];
 for (const person of people) {
  // Without the bot set up nothing can go: recorded as DISABLED, as the other staff alerts are (NotificationsService.forStaff), never retried.
  const skipped = !botOn ? 'DISABLED' : person.linked ? null : 'NOT_CONNECTED';
  const [row]: { id: string }[] = await q.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status, "failureCode") VALUES ($1, $2, $3, 'TELEGRAM', $4, $5) RETURNING id`,
   [kind, person.id, referenceId, skipped ? 'SKIPPED' : 'PENDING', skipped]);
  if (!skipped) ids.push(row.id);
 }
 return ids;
}

/** The Safety driver a report or claim is about: the claim's link (a report taken into a claim: that claim's), else the report's driver group. */
export async function accidentDriver(q: Q, referenceId: string): Promise<string | null> {
 const [row]: { driverId: string | null }[] = await q.query(`SELECT COALESCE((SELECT "driverId" FROM claims WHERE id = $1),
   (SELECT c."driverId" FROM claim_reports r JOIN claims c ON c.id = r."claimId" WHERE r.id = $1),
   (SELECT ch."driverId" FROM claim_reports r JOIN claim_chats ch ON ch.id = r."chatId" WHERE r.id = $1)) AS "driverId"`, [referenceId]);
 return row?.driverId ?? null;
}

/**
 * Section 56, B4: one ACCIDENT_REPORTED alert the first time a report or a claim is an accident (the group's Accident button, the
 * claims manager setting the kind, or a new accident claim); never again for that report or the claim it becomes. Safety's group by
 * default (Admin › Telegram), else the people in safetyPeople. It names nobody; the outboxes' sweepers send it, since this runs inside
 * other services' transactions. Returns the people's alerts to send once that transaction commits (none when already told).
 */
export async function alertAccident(q: Q, ref: { reportId?: string; claimId?: string }, botOn: boolean): Promise<string[]> {
 let referenceId: string;
 if (ref.reportId) {
  const [report]: { id: string; claimId: string | null }[] = await updatedRows(q, `UPDATE claim_reports SET "accidentAlertedAt" = now() WHERE id = $1 AND "accidentAlertedAt" IS NULL RETURNING id, "claimId"`, [ref.reportId]);
  if (!report) return [];
  // A report already taken into a claim that was alerted counts as alerted.
  if (report.claimId && (await q.query(`SELECT 1 FROM claims WHERE id = $1 AND "accidentAlertedAt" IS NOT NULL`, [report.claimId])).length) return [];
  if (report.claimId) await q.query(`UPDATE claims SET "accidentAlertedAt" = now() WHERE id = $1 AND "accidentAlertedAt" IS NULL`, [report.claimId]);
  referenceId = report.id;
 } else if (ref.claimId) {
  const [claim]: { id: string; already: boolean }[] = await updatedRows(q, `UPDATE claims c SET "accidentAlertedAt" = now() WHERE c.id = $1 AND c."accidentAlertedAt" IS NULL
   RETURNING c.id, EXISTS(SELECT 1 FROM claim_reports r WHERE r."claimId" = c.id AND r."accidentAlertedAt" IS NOT NULL) AS already`, [ref.claimId]);
  if (!claim || claim.already) return [];
  referenceId = claim.id;
 } else return [];
 const targets = await alertTargets(q, 'ACCIDENT_REPORTED');
 if (targets.groupId) await queueGroupAlert(q, targets.groupId, 'ACCIDENT_REPORTED', referenceId);
 return targets.people ? queuePeople(q, 'ACCIDENT_REPORTED', await safetyPeople(q, await accidentDriver(q, referenceId)), referenceId, botOn) : [];
}

/**
 * Section 56, B1: the claims team asks Safety to record an accident for the claim's driver: the people in safetyPeople get a Telegram
 * alert (INCIDENT_ASKED, naming nobody) and a notice in the bell (CLAIM_ACCIDENT_TO_RECORD, opening the driver).
 */
export async function askIncident(q: Q, claimId: string, driverId: string, botOn: boolean): Promise<string[]> {
 const people = await safetyPeople(q, driverId);
 const ids = await queuePeople(q, 'INCIDENT_ASKED', people, claimId, botOn);
 for (const person of people) await q.query(`INSERT INTO portal_notifications ("recipientId", "driverId", kind) VALUES ($1, $2, 'CLAIM_ACCIDENT_TO_RECORD')`, [person.id, driverId]);
 return ids;
}
/** Whether someone is still one of safetyPeople for this report or claim (checked when the alert is sent: the driver may have a new Safety Manager). */
export async function stillSafetyRecipient(q: Q, referenceId: string, userId: string) {
 return (await safetyPeople(q, await accidentDriver(q, referenceId))).some(person => person.id === userId);
}
