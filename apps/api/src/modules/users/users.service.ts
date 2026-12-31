import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { canAlsoRunRecoveries, Role, User, UserStatus, publicUser } from './user.entity';
import { setRunsLoadRecoveries } from './run-recoveries';
import { endUnusedLinks } from './sign-up-rows';
import { OPEN } from '../load-recovery/rows';
import { CreateUserDto, UpdateUserDto } from './users.dto';
import { generatePassword, hashPassword } from '../auth/password';
import { AdministratorChanges } from '../auth/administrator-changes';
import { NotificationsService } from '../updates/notifications.service';
import { giveNewPassword } from '../auth/admin-password';
import { revokeUserSessions } from '../auth/revoke';
import { SecurityEventType, StaffSecurityEvent } from '../auth/mfa.entity';
import { clearSavedSignature } from '../documents/saved-signature';
import { removeEmailEnrolment } from '../auth/mfa.service';
import { handOver, openRecords, RESPONSIBLE_ROLES } from '../onboarding/hand-over';
import { companyEmailOf, syncSignIns } from '../dispatch/lead-sign-in';
import { checkedGrants, grantCounts, saveGrants, viewGrants, type ViewGrant, VIEW_DEPARTMENTS } from './view-access';
const NOT_WITH_THIS_ROLE = 'This role can’t also run load recoveries. Reload the page and try again, or choose another role.';
type Editable = 'firstName' | 'lastName' | 'email' | 'role' | 'status';
const EDITABLE: Editable[] = ['firstName', 'lastName', 'email', 'role', 'status'];
// Audit event per kind of change. Names change nothing about access; the others end the user's sessions.
const CHANGE_EVENTS: { type: SecurityEventType; fields: string[]; revokes: boolean }[] = [
  { type: SecurityEventType.USER_NAME_CHANGED, fields: ['firstName', 'lastName'], revokes: false },
  { type: SecurityEventType.USER_EMAIL_CHANGED, fields: ['email'], revokes: true },
  // A team lead's dispatcher record decides what they can see, so changing it is a role change.
  { type: SecurityEventType.USER_ROLE_CHANGED, fields: ['role', 'memberId'], revokes: true },
  { type: SecurityEventType.USER_STATUS_CHANGED, fields: ['status'], revokes: true },
  { type: SecurityEventType.USER_PASSWORD_SET, fields: ['password'], revokes: true },
];
@Injectable()
export class UsersService {
  constructor(private readonly db: DataSource, private readonly changes: AdministratorChanges, private readonly notifications: NotificationsService) {}
  /** administratorsTold on each: whether anyone would get the message about a changed administrator (section 92 slice 4); an older API sends none and takes no code. */
  async list() {
    const administratorsTold = await this.notifications.administratorsTold();
    const users = await this.db.getRepository(User).find({ order: { createdAt: 'ASC' }, take: 200 });
    const enrolled: { userId: string; method: string }[] = await this.db.query(`SELECT "userId", method FROM staff_mfa WHERE "confirmedAt" IS NOT NULL`);
    const methods = new Map(enrolled.map(row => [row.userId, row.method]));
    const links: { id: string; accountUserId: string }[] = await this.db.query(`SELECT id, "accountUserId" FROM dispatch_members WHERE "accountUserId" IS NOT NULL`);
    const members = new Map(links.map(row => [row.accountUserId, row.id]));
    const grants: (ViewGrant & { userId: string })[] = await this.db.query(`SELECT "userId", department, "withFiles" FROM staff_view_access ORDER BY department`);
    // Section 71 part 1: who linked Google, the email it has now and their last sign-in through it.
    const google = new Map((await this.db.query(`SELECT "userId", email, "lastSignInAt" FROM staff_google_links`) as { userId: string; email: string; lastSignInAt: Date | null }[]).map(row => [row.userId, row]));
    const viewAccess = (user: User) => grants.filter(row => row.userId === user.id && grantCounts(user.role, row.department)).map(({ department, withFiles }) => ({ department, withFiles }));
    // Section 102: the open load recoveries they are named on, for the window that takes the tick away.
    const named: { userId: string; open: number }[] = await this.db.query(`SELECT "managerId" AS "userId", count(*)::int AS open FROM load_recoveries WHERE status IN ${OPEN} AND "managerId" IS NOT NULL GROUP BY 1`);
    const openRecoveries = new Map(named.map(row => [row.userId, row.open]));
    return users.map(user => ({ ...publicUser(user), mfaEnabled: methods.has(user.id), mfaMethod: methods.get(user.id) ?? null, mustChangePassword: user.mustChangePassword, administratorsTold, memberId: members.get(user.id) ?? null,
      viewAccess: user.role === Role.SYSTEM_ADMIN ? [] : viewAccess(user), /** What this API takes, so a newer web offers no department it would refuse. */ viewDepartments: VIEW_DEPARTMENTS, openRecoveries: openRecoveries.get(user.id) ?? 0,
      google: google.has(user.id) ? { emailDiffers: google.get(user.id)!.email !== user.email.toLowerCase(), lastSignInAt: google.get(user.id)!.lastSignInAt } : null }));
  }
  /**
   * Without a password the API generates one and returns it this once, for the administrator to send them; only its hash is kept.
   * Either way someone else knows it, so the user must replace it at the first sign-in.
   */
  async create(dto: CreateUserDto, actor: User) {
    const { password, memberId, viewAccess, code, runsLoadRecoveries, ...fields } = dto;
    if (runsLoadRecoveries && !canAlsoRunRecoveries(dto.role)) throw new BadRequestException(NOT_WITH_THIS_ROLE);
    const grants = checkedGrants(dto.role, viewAccess ?? []);
    const generatedPassword = password === undefined ? generatePassword() : undefined;
    const passwordHash = await hashPassword(password ?? generatedPassword!);
    try {
      return await this.changes.run(actor, code, async manager => {
        const repo = manager.getRepository(User);
        const user = await repo.save(repo.create({ ...fields, passwordHash, mustChangePassword: true }));
        const link = await this.linkMember(manager, user, memberId);
        await this.companyEmailOnly(manager, user, link.after);
        // A request waiting for IT to create this sign-in is no longer needed.
        await syncSignIns(manager, [link.after], actor.id, false);
        const viewed = await saveGrants(manager, user.id, actor.id, grants);
        const provided = [...Object.entries(fields).filter(([, value]) => value !== undefined).map(([key]) => key), ...(link.changed ? ['memberId'] : []), ...(viewed ? ['viewAccess'] : [])];
        await this.audit(manager, user.id, actor.id, SecurityEventType.USER_CREATED, { fields: [...provided, 'password'], role: user.role });
        if (viewed) await this.audit(manager, user.id, actor.id, SecurityEventType.USER_VIEW_ACCESS_CHANGED, viewed);
        if (runsLoadRecoveries) await setRunsLoadRecoveries(manager, user, true, actor.id);
        return { result: { ...publicUser(user), viewAccess: grants, ...(generatedPassword ? { generatedPassword } : {}) }, administrator: user.role === Role.SYSTEM_ADMIN ? user.id : null };
      });
    } catch (error) { return this.handleError(error); }
  }
  /**
   * A team lead's account points at exactly one current dispatcher record; other roles point at none. Returns the record
   * before and after, and whether the link changed. The unique index keeps one account per dispatcher.
   */
  private async linkMember(manager: EntityManager, user: User, requested: string | null | undefined) {
    const [current] = await manager.query(`SELECT id FROM dispatch_members WHERE "accountUserId" = $1 FOR UPDATE`, [user.id]);
    const target = user.role === Role.TEAM_LEAD ? (requested === undefined ? current?.id ?? null : requested) : null;
    if (user.role === Role.TEAM_LEAD && !target) throw new BadRequestException('Choose the dispatcher record for this team lead.');
    const result = { before: (current?.id ?? null) as string | null, after: target as string | null, changed: (current?.id ?? null) !== target };
    if (!result.changed) return result;
    if (target) {
      const [member] = await manager.query(`SELECT position, status, "accountUserId" FROM dispatch_members WHERE id = $1 FOR UPDATE`, [target]);
      if (!member || member.position !== 'DISPATCHER' || member.status === 'LEFT') throw new BadRequestException('A team lead account links to a current dispatcher.');
      if (member.accountUserId) throw new ConflictException('This dispatcher already has a team lead account.');
    }
    if (current) await manager.query(`UPDATE dispatch_members SET "accountUserId" = NULL WHERE id = $1`, [current.id]);
    if (target) await manager.query(`UPDATE dispatch_members SET "accountUserId" = $1 WHERE id = $2`, [user.id, target]);
    return result;
  }
  /** A team lead signs in with their dispatcher record's company email, never a personal or made-up one. */
  private async companyEmailOnly(manager: EntityManager, user: User, memberId: string | null) {
    if (user.role !== Role.TEAM_LEAD || !memberId) return;
    const { email } = await companyEmailOf(manager, memberId);
    if (!email) throw new BadRequestException('Record their company email on their dispatcher record first. A team lead signs in with it.');
    if (email !== user.email.toLowerCase()) throw new BadRequestException(`A team lead signs in with their company email, ${email}.`);
  }
  /** What a manager is responsible for now, asked before their account is deactivated or their role changes. */
  async openRecords(id: string) {
    if (!await this.db.getRepository(User).existsBy({ id })) throw new NotFoundException();
    return (await openRecords(this.db.manager, id)).counts;
  }
  async update(id: string, dto: UpdateUserDto, actor: User) {
    if (dto.generatePassword && dto.password) throw new BadRequestException('Choose a password or generate one, not both');
    // Your own password, typed or generated, changes only in Account security, which asks for the current one: an open browser
    // is never enough to lock its owner out.
    if ((dto.generatePassword || dto.password) && id === actor.id) throw new BadRequestException('Change your own password in Account security');
    const generatedPassword = dto.generatePassword ? generatePassword() : undefined;
    const newPassword = generatedPassword ?? dto.password;
    const passwordHash = newPassword ? await hashPassword(newPassword) : undefined;
    try {
      return await this.changes.run(actor, dto.code, async manager => {
        const repo = manager.getRepository(User);
        const user = await repo.createQueryBuilder('user').addSelect('user.authVersion').setLock('pessimistic_write').where('user.id = :id', { id }).getOne();
        if (!user) throw new NotFoundException();
        if (id === actor.id && ((dto.role && dto.role !== Role.SYSTEM_ADMIN) || dto.status === UserStatus.INACTIVE)) throw new BadRequestException('You cannot remove your own administrator access');
        if (user.role === Role.SYSTEM_ADMIN && user.status === UserStatus.ACTIVE && ((dto.role && dto.role !== Role.SYSTEM_ADMIN) || dto.status === UserStatus.INACTIVE)) {
          if (await repo.countBy({ role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE }) <= 1) throw new BadRequestException('At least one active administrator is required');
          // Section 67: the emergency account never counts as the everyday administrator IT alerts and emergency sign-in alerts need.
          if (!user.emergency && !(await manager.query(`SELECT 1 FROM users WHERE role = 'SYSTEM_ADMIN' AND status = 'ACTIVE' AND NOT emergency AND id <> $1 LIMIT 1`, [id])).length)
            throw new BadRequestException('At least one active everyday administrator is required. The emergency account doesn’t count.');
        }
        // A manager losing access hands their open records to someone first, in this same transaction.
        const wasResponsible = user.status === UserStatus.ACTIVE && RESPONSIBLE_ROLES.includes(user.role);
        const losesAccess = dto.status === UserStatus.INACTIVE || (dto.role !== undefined && !RESPONSIBLE_ROLES.includes(dto.role));
        const handedOver = wasResponsible && losesAccess ? await this.handOverFor(manager, id, dto.handOverTo, actor) : 0;
        // The editor submits every field; only real differences count as changes.
        const changed: string[] = EDITABLE.filter(key => dto[key] !== undefined && dto[key] !== user[key]);
        const roleBefore = user.role, emergencyBefore = user.emergency;
        for (const key of changed) Object.assign(user, { [key]: dto[key as Editable] });
        const link = await this.linkMember(manager, user, dto.memberId);
        if (link.changed) changed.push('memberId');
        // Turning an account back on counts too: it comes back only under the company email they sign in with now.
        if (['email', 'role', 'memberId'].some(field => changed.includes(field)) || (changed.includes('status') && user.status === UserStatus.ACTIVE)) await this.companyEmailOnly(manager, user, link.after);
        if (passwordHash) {
          changed.push('password');
          await giveNewPassword(manager, user, actor.id, passwordHash, dto.again === true);
        }
        const events = CHANGE_EVENTS.filter(event => event.fields.some(field => changed.includes(field)));
        const sessionsRevoked = events.some(event => event.revokes);
        if (changed.length) await repo.save(user);
        // View-only departments (section 39): as asked, or theirs kept, less any the role now includes. Taking one away
        // works at once (the grants are read on every request), so it needs no sign-out. Stored grants are rewritten only when
        // the administrator sent them or changed the role, so an unrelated edit never records a change nobody chose.
        const grants = checkedGrants(user.role, dto.viewAccess ?? (user.role === Role.SYSTEM_ADMIN ? [] : await viewGrants(manager, user)));
        const viewed = dto.viewAccess !== undefined || changed.includes('role') ? await saveGrants(manager, id, actor.id, grants) : null;
        if (viewed) await this.audit(manager, id, actor.id, SecurityEventType.USER_VIEW_ACCESS_CHANGED, viewed);
        // Section 102: as asked, or theirs kept, unless the role changed to one that can't have it. Taking it away works at once, like a grant.
        if (dto.runsLoadRecoveries && !canAlsoRunRecoveries(user.role)) throw new BadRequestException(NOT_WITH_THIS_ROLE);
        const runs = (dto.runsLoadRecoveries ?? user.runsLoadRecoveries) && canAlsoRunRecoveries(user.role);
        await setRunsLoadRecoveries(manager, user, runs, actor.id, dto.runsLoadRecoveries === undefined || changed.includes('role') && !canAlsoRunRecoveries(user.role) ? 'role-changed' : undefined);
        // Section 67: the emergency administrator. Another administrator marks it; it must stay an active administrator with no
        // open records, since it is never responsible for anything. Recorded with the field name only.
        if (dto.emergency !== undefined && dto.emergency !== user.emergency) {
          if (id === actor.id) throw new BadRequestException('Another administrator marks the emergency account.');
          if (dto.emergency && (user.role !== Role.SYSTEM_ADMIN || user.status !== UserStatus.ACTIVE)) throw new BadRequestException('Only an active administrator can be the emergency account.');
          if (dto.emergency && (await openRecords(manager, id)).counts.total) throw new ConflictException('Hand over their open records first: the emergency account is never responsible for anything.');
          // At least one active administrator stays an everyday one, or IT alerts and emergency sign-in alerts reach nobody.
          if (dto.emergency && !(await manager.query(`SELECT 1 FROM users WHERE role = 'SYSTEM_ADMIN' AND status = 'ACTIVE' AND NOT emergency AND id <> $1 LIMIT 1`, [id])).length)
            throw new ConflictException('At least one other active administrator must stay an everyday account.');
          await manager.getRepository(User).update(id, { emergency: dto.emergency }); user.emergency = dto.emergency;
          await this.audit(manager, id, actor.id, SecurityEventType.USER_EMERGENCY_CHANGED, { fields: ['emergency'], emergency: dto.emergency });
        }
        // Section 104: nor do the sign-up links they shared go on working.
        if (roleBefore === Role.SYSTEM_ADMIN && (user.role !== Role.SYSTEM_ADMIN || user.status !== UserStatus.ACTIVE)) await endUnusedLinks(manager, id, actor.id);
        // An account that stops being an active administrator is no longer the emergency account.
        if (user.emergency && (user.role !== Role.SYSTEM_ADMIN || user.status !== UserStatus.ACTIVE)) {
          await manager.getRepository(User).update(id, { emergency: false }); user.emergency = false;
          await this.audit(manager, id, actor.id, SecurityEventType.USER_EMERGENCY_CHANGED, { fields: ['emergency'], emergency: false });
        }
        // Waiting sign-in requests this change answered (an account turned on or off, a new link) are cancelled, once the account
        // is saved so they're checked against what it is now. None are asked for here: the administrator changed it on purpose.
        await syncSignIns(manager, [link.before, link.after], actor.id, false);
        // Section 71 part 1: a new email is a different person's account (an account being reused), so the Google account
        // linked under the old email no longer signs in to it. They link again from Account security if it is still theirs.
        if (changed.includes('email')) {
          const [[unlinked]] = await manager.query(`DELETE FROM staff_google_links WHERE "userId" = $1 RETURNING "userId"`, [id]) as [unknown[], number];
          if (unlinked) await this.audit(manager, id, actor.id, SecurityEventType.GOOGLE_UNLINKED, { reason: 'email-changed' });
        }
        if (sessionsRevoked) {
          await revokeUserSessions(manager, user);
          // Another administrator changed this account (identity, role, status or a password they chose): the owner
          // saves their signature again. An administrator editing their own account keeps theirs.
          if (id !== actor.id) await clearSavedSignature(manager, id, actor.id, 'account-change');
        }
        // Administrators must use an authenticator app; a new administrator with email codes sets one up at the next sign-in.
        if (changed.includes('role') && user.role === Role.SYSTEM_ADMIN) await removeEmailEnrolment(manager, id, actor.id);
        for (const event of events) {
          await this.audit(manager, id, actor.id, event.type, { fields: event.fields.filter(field => changed.includes(field)), sessionsRevoked,
            // Section 92: which roles, and on or off. Never another value.
            ...(event.type === SecurityEventType.USER_ROLE_CHANGED && changed.includes('role') ? { from: roleBefore, to: user.role } : {}),
            ...(event.type === SecurityEventType.USER_STATUS_CHANGED ? { status: user.status } : {}) });
        }
        // Section 92 slice 4: anything but the name, of someone who is an administrator before or after.
        // The web decides the same to show the code field (administratorChange in features/users/administrator-words.ts): keep both in step.
        const access = events.some(event => event.type !== SecurityEventType.USER_NAME_CHANGED) || user.emergency !== emergencyBefore;
        return { result: { ...publicUser(user), viewAccess: grants, sessionsRevoked, handedOver, ...(generatedPassword ? { generatedPassword } : {}) },
          administrator: access && [roleBefore, user.role].includes(Role.SYSTEM_ADMIN) ? id : null };
      });
    } catch (error) { return this.handleError(error); }
  }
  private async handOverFor(manager: EntityManager, id: string, to: string | undefined, actor: User) {
    const { counts } = await openRecords(manager, id);
    if (!counts.total) return 0;
    if (!to) throw new ConflictException({ message: 'Choose who takes over their open records.', openRecords: counts });
    return handOver(manager, id, to, actor.id);
  }
  // Metadata only: field names, never values.
  private async audit(manager: EntityManager, userId: string, actorId: string, type: SecurityEventType, metadata: StaffSecurityEvent['metadata']) {
    await manager.insert(StaffSecurityEvent, { userId, actorId, type, metadata });
  }
  private handleError(error: unknown): never {
    if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') throw new ConflictException('Email is already in use');
    throw error;
  }
}
