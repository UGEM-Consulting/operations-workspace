import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Transform } from 'class-transformer';
import { IsEmail, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource, EntityManager, In, QueryFailedError } from 'typeorm';
import { DispatchEvent, DispatchMember } from '../dispatch/dispatch.entity';
import { PortalNotification } from '../it/it.entity';
import { NoSsn } from '../safety/pii';
import { NotificationsService } from '../updates/notifications.service';
import { Role, User, UserStatus } from '../users/user.entity';
import { LoadBoardAccount, LoadBoardSeat, LoadBoardSeatRequest, PROVIDER_LABELS, type SeatRequestSource } from './load-boards.entity';
import { refreshRemovalSeats, seatPools, seesSeats, signInUsers } from './seats';

const email = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() : value);
const text = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value);
const SIGN_IN = 'A load board sign-in takes the sign-in email only, never a password.';
export class RequestSeatDto {
 @IsUUID() memberId!: string;
 @IsUUID() accountId!: string;
 @email() @IsEmail({}, { message: SIGN_IN }) @MaxLength(254) signInEmail!: string;
 @IsOptional() @text() @IsString() @MaxLength(500) @NoSsn() note?: string;
}
/** A team lead names the account and why; the dispatch manager picks the sign-in. */
export class LeadSeatAskDto {
 @IsUUID() memberId!: string;
 @IsUUID() accountId!: string;
 @text() @IsString() @MinLength(1, { message: 'Say why they need it.' }) @MaxLength(500) @NoSsn() note!: string;
}
export class SendSeatDto {
 @IsInt() @Min(1) version!: number;
 @email() @IsEmail({}, { message: SIGN_IN }) @MaxLength(254) signInEmail!: string;
}
export class SeatDecisionDto {
 @IsInt() @Min(1) version!: number;
 @text() @IsString() @MinLength(1, { message: 'Add a note they can read.' }) @MaxLength(500) @NoSsn() note!: string;
}
export class SeatVersionDto { @IsInt() @Min(1) version!: number; }

const MANAGERS = [Role.SYSTEM_ADMIN, Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER], KEEPERS = [Role.SYSTEM_ADMIN, Role.IT_SPECIALIST];
const allow = (user: User, roles: Role[]) => { if (user.status !== UserStatus.ACTIVE || !roles.includes(user.role)) throw new ForbiddenException(); };
const OPEN_ADD = 'UQ_seat_requests_open_add', OPEN_SEAT = 'UQ_seat_requests_open_seat';

/** A seat request as pages read it: the account with its MC, the seat it changes, who asked and where it stands. */
export const SEAT_REQUEST_SQL = `SELECT q.id, q."memberId", q.kind, q.source, q.status, q."signInEmail", q.note, q."decisionNote", q.version, q."createdAt", q."sentAt", q."doneAt",
  a.id AS "accountId", a.name AS account, a.provider, coalesce(m.name, a."companyName") AS mc, coalesce(m."accountsOnly", false) AS "accountsOnly",
  s.id AS "seatId", sa.name AS "seatAccount", sa.provider AS "seatProvider", s."signInEmail" AS "seatSignIn",
  ab.role AS "askedByRole", ab."firstName" || ' ' || ab."lastName" AS "askedBy", sb."firstName" || ' ' || sb."lastName" AS "sentBy", db."firstName" || ' ' || db."lastName" AS "doneBy"
 FROM load_board_seat_requests q LEFT JOIN load_board_accounts a ON a.id = q."accountId" LEFT JOIN mcs m ON m.id = a."mcId"
 LEFT JOIN member_load_board_seats s ON s.id = q."seatId" LEFT JOIN load_board_accounts sa ON sa.id = s."accountId"
 JOIN users ab ON ab.id = q."askedBy" LEFT JOIN users sb ON sb.id = q."sentBy" LEFT JOIN users db ON db.id = q."doneBy"`;
/** What a team lead reads of their asks (section 48): the account, its MC and the decision, never a sign-in. */
const LEAD_REQUEST_SQL = `SELECT q.id, q."memberId", q.kind, q.source, q.status, q.note, q."decisionNote", q.version, q."createdAt", q."sentAt", q."doneAt",
  NULL::text AS "signInEmail", NULL::text AS "seatSignIn", NULL::uuid AS "seatId", NULL::text AS "seatAccount", NULL::text AS "seatProvider",
  a.id AS "accountId", a.name AS account, a.provider, coalesce(m.name, a."companyName") AS mc, coalesce(m."accountsOnly", false) AS "accountsOnly",
  d."firstName" || ' ' || d."lastName" AS "forName", ab.role AS "askedByRole", ab."firstName" || ' ' || ab."lastName" AS "askedBy", NULL::text AS "sentBy", NULL::text AS "doneBy"
 FROM load_board_seat_requests q JOIN dispatch_members d ON d.id = q."memberId" LEFT JOIN load_board_accounts a ON a.id = q."accountId" LEFT JOIN mcs m ON m.id = a."mcId" JOIN users ab ON ab.id = q."askedBy"`;
/** Someone's open seat requests, and those closed in the last 14 days (so a decline or "can't add it" is seen). */
export function memberSeatRequests(em: Pick<EntityManager, 'query'>, memberId: string) {
 return em.query(`${SEAT_REQUEST_SQL} WHERE q."memberId" = $1 AND (q.status IN ('ASKED','WAITING') OR q."updatedAt" > now() - interval '14 days') ORDER BY q."createdAt" DESC`, [memberId]);
}

/**
 * Load board seat requests (section 48, approved 2026-11-30). A dispatch manager or administrator asks IT for a seat; a team
 * lead asks their dispatch manager first, who sends it to IT with the sign-in or declines with a note. A move or a rehire asks
 * IT to move, end or add seats. IT records each done (the seat changes then) or that it can't be done, with a note. Events
 * hold actions and flags only, never sign-ins.
 */
@Injectable()
export class SeatRequestsService {
 constructor(private readonly db: DataSource, private readonly alerts: NotificationsService, private readonly config: ConfigService) {}
 private get fictionalOnly() { return !(this.config.get('NODE_ENV') === 'production' || this.config.get('DEPLOYMENT_PURPOSE') === 'production'); }
 private checkEmail(value: string) { if (this.fictionalOnly && !value.endsWith('@example.test')) throw new BadRequestException('Outside production, sign-ins must be example.test addresses.'); }

 /** A dispatch manager or administrator asks IT directly. */
 async request(user: User, dto: RequestSeatDto) {
  allow(user, MANAGERS); this.checkEmail(dto.signInEmail);
  const { id, ids } = await this.write(async em => {
   await this.member(em, dto.memberId);
   await this.newSeatAccount(em, dto.memberId, dto.accountId);
   const request = await em.getRepository(LoadBoardSeatRequest).save({ memberId: dto.memberId, kind: 'ADD', accountId: dto.accountId, signInEmail: dto.signInEmail, note: dto.note || null,
    source: 'MANAGER', status: 'WAITING', askedBy: user.id, sentBy: user.id, sentAt: new Date() });
   await this.event(em, user, dto.memberId, 'SEAT_REQUESTED', { kind: 'ADD', source: 'MANAGER', requestId: request.id });
   return { id: request.id, ids: await this.alerts.queueSeatWaiting(em, request) };
  });
  this.alerts.dispatch(ids); return this.get(id);
 }
 /** A team lead asks for someone in the teams they lead; their dispatch manager decides. */
 async leadAsk(user: User, dto: LeadSeatAskDto) {
  allow(user, [Role.TEAM_LEAD]);
  const { id, ids } = await this.write(async em => {
   const member = await this.member(em, dto.memberId);
   if (!await this.inLeadScope(em, user.id, member.id)) throw new NotFoundException('This person isn’t in a team you lead.');
   await this.newSeatAccount(em, member.id, dto.accountId);
   const request = await em.getRepository(LoadBoardSeatRequest).save({ memberId: member.id, kind: 'ADD', accountId: dto.accountId, signInEmail: null, note: dto.note, source: 'LEAD', status: 'ASKED', askedBy: user.id });
   await this.event(em, user, member.id, 'SEAT_REQUESTED', { kind: 'ADD', source: 'LEAD', requestId: request.id });
   return { id: request.id, ids: await this.alerts.queueSeatAsked(em, request, await this.managersOf(em, member)) };
  });
  this.alerts.dispatch(ids);
  const [row] = await this.db.query(`${LEAD_REQUEST_SQL} WHERE q.id = $1`, [id]);
  return row;
 }
 /** The manager agrees: IT gets it with the sign-in they chose. */
 async send(user: User, id: string, dto: SendSeatDto) {
  allow(user, MANAGERS); this.checkEmail(dto.signInEmail);
  const ids = await this.write(async em => {
   const request = await this.lock(em, id, dto.version, ['ASKED'], 'pessimistic_read');
   await this.member(em, request.memberId);
   await this.newSeatAccount(em, request.memberId, request.accountId!);
   Object.assign(request, { status: 'WAITING', signInEmail: dto.signInEmail, sentBy: user.id, sentAt: new Date(), version: request.version + 1 }); await em.save(request);
   await this.event(em, user, request.memberId, 'SEAT_REQUEST_SENT', { requestId: request.id });
   return this.alerts.queueSeatWaiting(em, request);
  });
  this.alerts.dispatch(ids); return this.get(id);
 }
 /** The manager says no, with a note the team lead reads. */
 async decline(user: User, id: string, dto: SeatDecisionDto) {
  allow(user, MANAGERS);
  await this.write(async em => {
   const request = await this.lock(em, id, dto.version, ['ASKED'], 'pessimistic_read');
   Object.assign(request, { status: 'DECLINED', decisionNote: dto.note, doneBy: user.id, doneAt: new Date(), version: request.version + 1 }); await em.save(request);
   await this.event(em, user, request.memberId, 'SEAT_REQUEST_DECLINED', { requestId: request.id });
  });
  return this.get(id);
 }
 /** A dispatch manager or administrator takes a request back while it waits (a team lead's too). */
 async cancel(user: User, id: string, dto: SeatVersionDto) {
  allow(user, MANAGERS);
  await this.write(async em => {
   const request = await this.lock(em, id, dto.version, ['ASKED', 'WAITING'], 'pessimistic_read');
   Object.assign(request, { status: 'CANCELLED', doneBy: user.id, doneAt: new Date(), version: request.version + 1 }); await em.save(request);
   await this.event(em, user, request.memberId, 'SEAT_REQUEST_CANCELLED', { requestId: request.id });
  });
  return this.get(id);
 }
 /** IT did it: the seat is added, moved or ended now, and whoever sent it gets a notice. */
 async done(user: User, id: string, dto: SeatVersionDto) {
  allow(user, KEEPERS);
  await this.write(async em => {
   const request = await this.lock(em, id, dto.version, ['WAITING'], 'pessimistic_write');
   const member = (await em.getRepository(DispatchMember).findOneBy({ id: request.memberId }))!;
   const repo = em.getRepository(LoadBoardSeat), now = new Date();
   let result: string | null = null, provider: string | null = null;
   await em.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1 AND "completedAt" IS NULL AND "cancelledAt" IS NULL FOR UPDATE`, [member.id]);
   if (request.kind !== 'ADD') {
    const seat = await repo.findOne({ where: { id: request.seatId! }, lock: { mode: 'pessimistic_write' } });
    if (!seat || seat.status === 'ENDED') throw new ConflictException('That seat has already ended. Record that you can’t do this, with a note.');
    Object.assign(seat, { status: 'ENDED', suspendedAt: null, endedAt: now, endedHow: request.kind === 'MOVE' ? 'MOVED' : member.status === 'LEFT' ? 'LEFT' : 'ENDED', endedBy: user.id, version: seat.version + 1 });
    await repo.save(seat);
    if (request.kind === 'END') result = seat.id;
   }
   if (request.kind !== 'END') {
    if (member.status === 'LEFT') throw new ConflictException('They have left, so they can’t get a seat. Record that you can’t add it.');
    const account = await this.usable(em, request.accountId!);
    if ((await em.query(`SELECT 1 FROM member_load_board_seats WHERE "memberId" = $1 AND "accountId" = $2 AND status <> 'ENDED'`, [member.id, account.id])).length)
     throw new ConflictException('They already have a seat on this account. Record that you can’t add it, with a note.');
    provider = account.provider;
    const seat = await repo.save({ memberId: member.id, accountId: account.id, signInEmail: request.signInEmail!, startedAt: now, createdBy: user.id });
    result = seat.id;
   }
   Object.assign(request, { status: 'DONE', doneBy: user.id, doneAt: now, resultSeatId: result, version: request.version + 1 }); await em.save(request);
   await this.event(em, user, member.id, request.kind === 'ADD' ? 'SEAT_ADDED' : 'SEAT_CHANGED', request.kind === 'ADD' ? { provider, shared: await this.shared(em, member.id, request.signInEmail!), request: true }
    : { action: request.kind, ...(provider ? { provider, to: provider } : {}), seatId: request.seatId, request: true });
   await this.notify(em, request);
   await refreshRemovalSeats(em, member.id, user.id);
  });
  return this.get(id);
 }
 /** IT can't do it: a note says why, and whoever sent it gets a notice. */
 async cant(user: User, id: string, dto: SeatDecisionDto) {
  allow(user, KEEPERS);
  await this.write(async em => {
   const request = await this.lock(em, id, dto.version, ['WAITING'], 'pessimistic_read');
   Object.assign(request, { status: 'CANT', decisionNote: dto.note, doneBy: user.id, doneAt: new Date(), version: request.version + 1 }); await em.save(request);
   await this.event(em, user, request.memberId, 'SEAT_REQUEST_CANT', { requestId: request.id });
   await this.notify(em, request);
  });
  return this.get(id);
 }
 /** IT's task page: the request, the person and who else uses the sign-in. */
 async detail(user: User, id: string) {
  allow(user, [...KEEPERS, Role.GENERAL_MANAGER]);
  const request = await this.get(id);
  const [person] = await this.db.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, d.position, d."supportType", d.status, m.name AS mc
   FROM dispatch_members d LEFT JOIN member_assignments a ON a."memberId" = d.id AND a."endedAt" IS NULL LEFT JOIN mcs m ON m.id = a."mcId" WHERE d.id = $1`, [request.memberId]);
  const email = request.signInEmail ?? request.seatSignIn;
  const sharedWith = email ? (await signInUsers(this.db.manager, [email])).filter(other => other.memberId !== request.memberId).map(other => other.name) : [];
  // Section 86: what doing it does to each account's seats, while it waits and for those who do it (the GM only reads).
  if (request.status !== 'WAITING' || !seesSeats(user)) return { request, person, sharedWith };
  const [seat]: { accountId: string }[] = request.seatId ? await this.db.query(`SELECT "accountId" FROM member_load_board_seats WHERE id = $1 AND status <> 'ENDED'`, [request.seatId]) : [];
  const pools = await seatPools(this.db.manager, [seat?.accountId, request.accountId].filter((value): value is string => !!value), [request.signInEmail, request.seatSignIn].filter((value): value is string => !!value));
  return { request, person, sharedWith, pools: { from: (seat && pools.get(seat.accountId)) ?? null, to: (request.accountId && pools.get(request.accountId)) || null } };
 }
 /** A team lead's asks for the people they lead, newest first. */
 async leadAsks(user: User) {
  allow(user, [Role.TEAM_LEAD]);
  return this.db.query(`${LEAD_REQUEST_SQL} WHERE q."askedBy" = $1 AND q.source = 'LEAD' ORDER BY q."createdAt" DESC LIMIT 50`, [user.id]);
 }
 /** The accounts a team lead may ask for: usable ones with their MC (no sign-ins). */
 async leadAccounts(user: User) {
  allow(user, [Role.TEAM_LEAD]);
  return this.db.query(`SELECT a.id, a.name, a.provider, coalesce(m.name, a."companyName") AS mc, coalesce(m."accountsOnly", false) AS "accountsOnly"
   FROM load_board_accounts a LEFT JOIN mcs m ON m.id = a."mcId" WHERE NOT a.placeholder AND a."archivedAt" IS NULL ORDER BY a."nameKey", a.provider`);
 }

 async get(id: string) {
  const [row] = await this.db.query(`${SEAT_REQUEST_SQL} WHERE q.id = $1`, [id]);
  if (!row) throw new NotFoundException('This request no longer exists.');
  return row;
 }
 private async member(em: EntityManager, id: string) {
  const member = await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_read' } });
  if (!member) throw new NotFoundException('This dispatcher record no longer exists.');
  if (member.status === 'LEFT') throw new ConflictException('They have left, so they can’t get a seat.');
  return member;
 }
 private async usable(em: EntityManager, id: string) {
  const account = await em.getRepository(LoadBoardAccount).findOneBy({ id });
  if (!account) throw new NotFoundException('This load board account no longer exists.');
  if (account.placeholder) throw new BadRequestException(`Choose the ${PROVIDER_LABELS[account.provider]} account they use.`);
  if (account.archivedAt) throw new BadRequestException('This account is archived. Choose another.');
  return account;
 }
 private async newSeatAccount(em: EntityManager, memberId: string, accountId: string) {
  await this.usable(em, accountId);
  if ((await em.query(`SELECT 1 FROM member_load_board_seats WHERE "memberId" = $1 AND "accountId" = $2 AND status <> 'ENDED'`, [memberId, accountId])).length)
   throw new ConflictException('They already have a seat on this account.');
 }
 /** Locks the person's record (FOR SHARE, or FOR UPDATE when the seats change) before the request, the order leaving and moves use. */
 private async lock(em: EntityManager, id: string, version: number, states: string[], memberLock: 'pessimistic_read' | 'pessimistic_write') {
  const [found]: { memberId: string }[] = await em.query(`SELECT "memberId" FROM load_board_seat_requests WHERE id = $1`, [id]);
  if (!found) throw new NotFoundException('This request no longer exists.');
  if (!await em.getRepository(DispatchMember).findOne({ where: { id: found.memberId }, lock: { mode: memberLock } })) throw new NotFoundException('This dispatcher record no longer exists.');
  const request = await em.getRepository(LoadBoardSeatRequest).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!request) throw new NotFoundException('This request no longer exists.');
  if (request.version !== version) throw new ConflictException({ message: 'This request changed. Reload and try again.', reason: 'RELOAD' });
  if (!states.includes(request.status)) throw new ConflictException({ message: 'This request was already dealt with.', reason: 'RELOAD' });
  return request;
 }
 /** The dispatchers in the teams they lead, and supports and updaters assisting one of them or a whole team of theirs. */
 private async inLeadScope(em: EntityManager, userId: string, memberId: string) {
  const rows = await em.query(`WITH led AS (SELECT t.id FROM teams t JOIN dispatch_members l ON l.id = t."leadMemberId" WHERE l."accountUserId" = $1 AND l.status <> 'LEFT' AND t."archivedAt" IS NULL)
   SELECT 1 FROM member_assignments a WHERE a."memberId" = $2 AND a."endedAt" IS NULL AND a."teamId" IN (SELECT id FROM led)
   UNION ALL SELECT 1 FROM member_support_links s LEFT JOIN member_assignments a ON a."memberId" = s."dispatcherId" AND a."endedAt" IS NULL
    WHERE s."supportId" = $2 AND s."endedAt" IS NULL AND (s."teamId" IN (SELECT id FROM led) OR a."teamId" IN (SELECT id FROM led))`, [userId, memberId]);
  return rows.length > 0;
 }
 /** Their responsible manager when they came through onboarding and that manager is active, else every active dispatch manager, else every active administrator. */
 private async managersOf(em: EntityManager, member: DispatchMember): Promise<string[]> {
  const [own]: { id: string }[] = member.applicationId ? await em.query(`SELECT u.id FROM dispatcher_applications a JOIN users u ON u.id = a."assignedManagerId" WHERE a.id = $1 AND u.status = 'ACTIVE' AND u.role IN ('DISPATCHER_MANAGER','SYSTEM_ADMIN','GENERAL_MANAGER')`, [member.applicationId]) : [];
  if (own) return [own.id];
  // Dispatch managers and GMs (section 51), else administrators.
  const managers = await em.getRepository(User).findBy({ role: In([Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER]), status: UserStatus.ACTIVE });
  return (managers.length ? managers : await em.getRepository(User).findBy({ role: Role.SYSTEM_ADMIN, status: UserStatus.ACTIVE, emergency: false })).map(user => user.id);
 }
 /** The manager who sent it to IT learns how it went; a team lead sees it on My team. */
 private async notify(em: EntityManager, request: LoadBoardSeatRequest) {
  const recipient = request.sentBy ?? request.askedBy;
  const [user] = await em.query(`SELECT role FROM users WHERE id = $1`, [recipient]);
  if (user && [Role.DISPATCHER_MANAGER, Role.SYSTEM_ADMIN, Role.GENERAL_MANAGER].includes(user.role)) await em.getRepository(PortalNotification).save({ recipientId: recipient, requestId: null, removalId: null, leaveRequestId: null, accountRequestId: null, seatRequestId: request.id, kind: 'IT_SEAT_DONE' });
 }
 private async shared(em: EntityManager, memberId: string, signIn: string) { return (await signInUsers(em, [signIn])).some(other => other.memberId !== memberId); }
 private event(em: EntityManager, user: User, memberId: string, event: string, metadata: Record<string, unknown>) {
  return em.getRepository(DispatchEvent).save({ memberId, teamId: null, event: event as DispatchEvent['event'], actorId: user.id, metadata });
 }
 private async write<T>(work: (em: EntityManager) => Promise<T>): Promise<T> {
  try { return await this.db.transaction(work); }
  catch (error) {
   const driver = error instanceof QueryFailedError ? error.driverError as { code?: string; constraint?: string } : null;
   if (driver?.code === '23505' && driver.constraint === OPEN_ADD) throw new ConflictException('A request for this account is already waiting.');
   if (driver?.code === '23505' && driver.constraint === OPEN_SEAT) throw new ConflictException('A change to this seat is already waiting for IT.');
   if (driver?.code === '23505' && driver.constraint === 'UQ_member_load_board_seats_open') throw new ConflictException('They already have a seat on this account.');
   throw error;
  }
 }
}

/** In a move's or rehire's transaction (section 48): seats for IT to move, end or add again. Returns the alert ids to send. */
export async function askSeatChanges(em: EntityManager, alerts: NotificationsService, user: User, memberId: string, changes: { kind: 'ADD' | 'MOVE' | 'END'; seatId?: string; accountId?: string; signInEmail?: string }[], source: SeatRequestSource) {
 const ids: string[] = [];
 for (const change of changes) {
  const request = await em.getRepository(LoadBoardSeatRequest).save({ memberId, kind: change.kind, accountId: change.accountId ?? null, seatId: change.seatId ?? null, signInEmail: change.signInEmail ?? null,
   note: null, source, status: 'WAITING', askedBy: user.id, sentBy: user.id, sentAt: new Date() });
  await em.getRepository(DispatchEvent).save({ memberId, teamId: null, event: 'SEAT_REQUESTED' as DispatchEvent['event'], actorId: user.id, metadata: { kind: change.kind, source, requestId: request.id } });
  ids.push(...await alerts.queueSeatWaiting(em, request));
 }
 return ids;
}

/**
 * IT setup's Approved business software (section 48): the load board accounts IT set them up on, picked from the list with
 * the sign-in each uses. Adds the seats a person doesn't hold yet; one they already hold with that sign-in is left as it is, and
 * one they hold with another sign-in is refused.
 * Returns how many were added.
 */
export async function addSetupSeats(em: EntityManager, user: User, memberId: string, seats: { accountId: string; signInEmail: string }[]) {
 const member = await em.getRepository(DispatchMember).findOne({ where: { id: memberId }, lock: { mode: 'pessimistic_write' } });
 if (!member) throw new NotFoundException('This dispatcher record no longer exists.');
 if (member.status === 'LEFT') throw new ConflictException('They have left, so they can’t get a seat.');
 let added = 0;
 for (const item of seats) {
  const account = await em.getRepository(LoadBoardAccount).findOneBy({ id: item.accountId });
  if (!account || account.placeholder || account.archivedAt) throw new BadRequestException('Choose each load board account from the list.');
  const [held]: { signInEmail: string }[] = await em.query(`SELECT "signInEmail" FROM member_load_board_seats WHERE "memberId" = $1 AND "accountId" = $2 AND status <> 'ENDED'`, [memberId, account.id]);
  if (held && held.signInEmail.toLowerCase() !== item.signInEmail.toLowerCase()) throw new ConflictException(`They already have a seat on ${account.name} with another sign-in. Change it on their Load boards card.`);
  if (held) continue;
  await em.getRepository(LoadBoardSeat).save({ memberId, accountId: account.id, signInEmail: item.signInEmail, startedAt: new Date(), createdBy: user.id });
  const shared = (await signInUsers(em, [item.signInEmail])).some(other => other.memberId !== memberId);
  await em.getRepository(DispatchEvent).save({ memberId, teamId: null, event: 'SEAT_ADDED', actorId: user.id, metadata: { provider: account.provider, shared, setup: true } });
  added += 1;
 }
 if (added) await refreshRemovalSeats(em, memberId, user.id);
 return added;
}

/**
 * The seat changes chosen with a move (MOVE, END) or a rehire (ADD again), checked: each seat is theirs; one to move or end
 * is open, one to add again ended when they last left; the account to move to, or to add again, is usable and isn't one they
 * hold or another choice already names. The sign-in stays the one the seat used.
 */
export async function seatChangesFor(em: EntityManager, memberId: string, choices: { seatId: string; action: string; accountId?: string }[], toMcId: string | null = null, fromMcId: string | null = null) {
 const changes: { kind: 'ADD' | 'MOVE' | 'END'; seatId?: string; accountId?: string; signInEmail?: string }[] = [];
 const [{ since }]: { since: Date | null }[] = await em.query(`SELECT max("createdAt") AS since FROM member_returns WHERE "memberId" = $1 AND "createdAt" < now()`, [memberId]);
 const held = new Set((await em.query(`SELECT "accountId" FROM member_load_board_seats WHERE "memberId" = $1 AND status <> 'ENDED'`, [memberId]) as { accountId: string }[]).map(row => row.accountId));
 for (const choice of choices) {
  const seat = await em.getRepository(LoadBoardSeat).findOneBy({ id: choice.seatId, memberId });
  if (!seat) throw new BadRequestException('Choose from their own load board seats.');
  if (choice.action === 'ADD') {
   if (seat.status !== 'ENDED' || seat.endedHow !== 'LEFT' || (since && seat.endedAt! <= since)) throw new BadRequestException('Only a seat that ended when they last left can be added again.');
   const account = await em.getRepository(LoadBoardAccount).findOneBy({ id: seat.accountId });
   if (!account || account.placeholder || account.archivedAt) throw new BadRequestException('That account can’t be added again. Ask for a seat on another one.');
   if (held.has(account.id)) throw new ConflictException('They already have a seat on one of those accounts.');
   held.add(account.id);
   changes.push({ kind: 'ADD', accountId: account.id, signInEmail: seat.signInEmail });
   continue;
  }
  if (seat.status === 'ENDED') throw new ConflictException('One of those seats has already ended. Reload and choose again.');
  // A move changes only seats on the accounts of the MC they leave (not accounts-only), and only when the MC changes.
  const [from]: { mcId: string | null; accountsOnly: boolean | null }[] = await em.query(`SELECT a."mcId", m."accountsOnly" FROM load_board_accounts a LEFT JOIN mcs m ON m.id = a."mcId" WHERE a.id = $1`, [seat.accountId]);
  if (!from?.mcId || from.mcId !== fromMcId || fromMcId === toMcId || from.accountsOnly) throw new BadRequestException('Only seats on the accounts of the MC they leave change with a move.');
  if (choice.action === 'END') { changes.push({ kind: 'END', seatId: seat.id }); continue; }
  const account = await em.getRepository(LoadBoardAccount).findOneBy({ id: choice.accountId! });
  if (!account || account.placeholder || account.archivedAt) throw new BadRequestException('Choose the account to move the seat to from the list.');
  if (account.id === seat.accountId) throw new BadRequestException('Choose another account to move the seat to.');
  if (toMcId && account.mcId !== toMcId) throw new BadRequestException('Choose an account at the MC they move to.');
  if (held.has(account.id)) throw new ConflictException('They already have a seat on one of those accounts.');
  held.add(account.id);
  changes.push({ kind: 'MOVE', seatId: seat.id, accountId: account.id, signInEmail: seat.signInEmail });
 }
 return changes;
}
