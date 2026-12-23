import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Role, User, UserStatus } from '../users/user.entity';

/** Serializes administrator changes (preserving the final active administrator) and rechecks the actor in the transaction. */
export async function lockAdministration(manager: EntityManager, actor: Pick<User, 'id'>) {
  await manager.query('SELECT pg_advisory_xact_lock(42002026)');
  const current = await manager.getRepository(User).findOneBy({ id: actor.id });
  if (!current || current.role !== Role.SYSTEM_ADMIN || current.status !== UserStatus.ACTIVE) throw new BadRequestException('Administrator access changed');
}
