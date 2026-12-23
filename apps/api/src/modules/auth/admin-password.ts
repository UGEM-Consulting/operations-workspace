import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { User } from '../users/user.entity';
import { attemptKey, clearAttempts } from './attempts';
import { endPasswordLimits } from './login-limits';
import { SecurityEventType } from './mfa.entity';

/** How long a password an administrator made counts as just made. */
export const JUST_MADE = '10 minutes';
export const passwordChangeKey = (userId: string) => attemptKey('password-change', userId);

/**
 * Every password an administrator makes for someone else (section 92): Secure account, Reset two-step
 * verification and Staff accounts' Reset password. The caller holds the administration lock and the user's row, ends their sessions and records it. Refuses, unless told to go on, when
 * another person made one in the last 10 minutes that isn't replaced yet: theirs would stop working while it is being read out.
 * Ends the limits from wrong passwords, or the new one would be refused where the old one was mistyped.
 */
export async function giveNewPassword(manager: EntityManager, user: User, actorId: string, passwordHash: string, again: boolean) {
  if (user.mustChangePassword && !again) {
    const [made] = await manager.query(`SELECT e."actorId", e."createdAt", a."firstName", a."lastName" FROM staff_security_events e LEFT JOIN users a ON a.id = e."actorId"
      WHERE e."userId" = $1 AND (e.type = ANY($2) OR (e.type = $4 AND e.metadata->>'password' = 'true')) AND e."createdAt" > now() - $3::interval ORDER BY e."createdAt" DESC LIMIT 1`,
      [user.id, [SecurityEventType.USER_PASSWORD_SET, SecurityEventType.ACCOUNT_SECURED, SecurityEventType.USER_CREATED], JUST_MADE, SecurityEventType.MFA_RESET_BY_ADMIN]) as { actorId: string | null; createdAt: Date; firstName: string | null; lastName: string | null }[];
    if (made && made.actorId !== actorId) throw new ConflictException({ reason: 'PASSWORD_JUST_MADE', since: made.createdAt.toISOString(),
      title: made.firstName ? `${made.firstName} ${made.lastName} made a new password` : 'Someone else made a new password',
      message: `Ask ${made.firstName ?? 'them'} for it. If you go on, that password stops working.` });
  }
  // Someone else chose it, so it is replaced at the next sign-in.
  Object.assign(user, { passwordHash, mustChangePassword: true });
  await manager.getRepository(User).update(user.id, { passwordHash, mustChangePassword: true });
  await clearAttempts(manager, passwordChangeKey(user.id));
  await endPasswordLimits(manager, user.email);
}
