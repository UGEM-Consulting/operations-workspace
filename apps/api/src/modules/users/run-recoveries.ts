import type { EntityManager } from 'typeorm';
import { SecurityEventType, StaffSecurityEvent } from '../auth/mfa.entity';
import { User } from './user.entity';

/** Someone whose "Can also run load recoveries" was taken away with the page still open (section 102). The web offers Reload with it. */
export const NO_LONGER_RUNS = { reason: 'NO_LONGER_RUNS_RECOVERIES', message: 'You can no longer run load recoveries. Reload the page.' };

/**
 * Turns "Can also run load recoveries" on or off (section 102) and records it. Access is read from PostgreSQL on every request, so
 * it works at once and signs nobody out; someone without two-step verification is asked to sign in again by the guard. `user` is locked by the caller.
 */
export async function setRunsLoadRecoveries(em: EntityManager, user: User, on: boolean, actorId: string, reason?: string) {
 if (user.runsLoadRecoveries === on) return false;
 await em.getRepository(User).update(user.id, { runsLoadRecoveries: on }); user.runsLoadRecoveries = on;
 await em.insert(StaffSecurityEvent, { userId: user.id, actorId, type: SecurityEventType.USER_RECOVERIES_CHANGED, metadata: { on, ...(reason ? { reason } : {}) } });
 return true;
}
