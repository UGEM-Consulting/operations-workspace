import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Role, User, UserStatus } from '../users/user.entity';

export type SignedIn = Pick<User, 'id' | 'authVersion'>;
/** Someone was signed out everywhere after this request passed the guard (section 92): what it asked for is refused. */
export function assertSameSignIn(current: { authVersion: number } | null | undefined, user: SignedIn) {
  if (current?.authVersion !== user.authVersion) throw new UnauthorizedException('Your sign-in expired. Sign in again.');
}
/** The same check for a change to their own account, holding their row so an administrator can't sign them out until it is saved. */
export async function holdOwnSignIn(manager: EntityManager, user: SignedIn) {
  const [current] = await manager.query('SELECT "authVersion" FROM users WHERE id = $1 FOR SHARE', [user.id]) as { authVersion: number }[];
  assertSameSignIn(current, user);
}

/** Nobody can sign in to an account that is off, so there is nothing to secure, reset or unlock (section 92). */
export function refuseIfOff(user: Pick<User, 'status'>) {
  if (user.status !== UserStatus.ACTIVE) throw new ConflictException({ reason: 'ACCOUNT_OFF', title: 'This account is off, so nobody can sign in to it', message: 'Reload to see it as it is now.' });
}

/**
 * Serializes administrator changes (preserving the final active administrator) and rechecks the actor in the transaction: still an
 * active administrator, and not signed out while this request waited, or a thief's request could outlive securing the account.
 */
export async function lockAdministration(manager: EntityManager, actor: SignedIn) {
  await manager.query('SELECT pg_advisory_xact_lock(42002026)');
  const current = await manager.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id: actor.id }).getOne();
  if (!current || current.role !== Role.SYSTEM_ADMIN || current.status !== UserStatus.ACTIVE) throw new BadRequestException('Administrator access changed');
  assertSameSignIn(current, actor);
}
