import type { EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { SecurityEventType, StaffSecurityEvent } from '../auth/mfa.entity';
import { SignUpEnd } from './sign-up.entity';
import type { Role } from './user.entity';

// The rows of section 104's sign-up links, for the service and for whatever else ends one (an account change, the hourly clean-up).
type Q = Pick<EntityManager, 'query'>;
export const LINK_DAYS = 7;
/** An undecided sign-up is deleted after this many days, and an ended link's row this many days later. */
export const DECIDE_DAYS = 14, KEEP_ENDED_DAYS = 14;
export type LinkState = 'OPEN' | 'WAITING' | 'APPROVED' | 'ENDED';
/** What a link is now, whether or not the hourly clean-up has been by. */
export const STATE_SQL = `CASE WHEN ended = 'APPROVED' THEN 'APPROVED' WHEN ended IS NOT NULL THEN 'ENDED'
  WHEN "usedAt" IS NOT NULL THEN CASE WHEN "usedAt" > now() - interval '${DECIDE_DAYS} days' THEN 'WAITING' ELSE 'ENDED' END
  WHEN "expiresAt" > now() THEN 'OPEN' ELSE 'ENDED' END`;
/** Everything typed goes the moment a link ends; how it ended stays, so an old link can still say it was approved. */
export const CLEARED = `note = NULL, "firstName" = NULL, "lastName" = NULL, email = NULL, "passwordHash" = NULL, "codeHash" = NULL`;

/** An administrator who is turned off, changes role or is secured: the links they shared that nobody used stop working. Sign-ups already sent wait for another one. */
export async function endUnusedLinks(manager: EntityManager, sharedBy: string, actorId: string): Promise<void> {
  const ended = await updatedRows<{ role: Role }>(manager, `UPDATE staff_sign_ups SET ended = '${SignUpEnd.CANCELLED}', "endedAt" = now(), "endedBy" = $2, ${CLEARED}
    WHERE "createdBy" = $1 AND ended IS NULL AND "usedAt" IS NULL AND "expiresAt" > now() RETURNING role`, [sharedBy, actorId]);
  for (const { role } of ended) await recordLink(manager, SecurityEventType.SIGN_UP_LINK_CANCELLED, actorId, role);
}
/** Kept under the administrator who did it, with the role only. */
export const recordLink = (manager: EntityManager, type: SecurityEventType, actorId: string, role: Role) => manager.insert(StaffSecurityEvent, { userId: actorId, actorId, type, metadata: { role } });

/** Hourly: ends the links past their days, deleting what was typed, then deletes the rows of links that ended 14 days ago. */
export async function clearSignUps(q: Q): Promise<void> {
  await q.query(`UPDATE staff_sign_ups SET ended = '${SignUpEnd.EXPIRED}', "endedAt" = CASE WHEN "usedAt" IS NULL THEN "expiresAt" ELSE "usedAt" + interval '${DECIDE_DAYS} days' END, ${CLEARED}
    WHERE ended IS NULL AND ${STATE_SQL} = 'ENDED'`);
  await q.query(`DELETE FROM staff_sign_ups WHERE "endedAt" < now() - interval '${KEEP_ENDED_DAYS} days'`);
}
