import { BadRequestException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { attemptKey, countAttempt } from '../auth/attempts';
import { ledTeams } from '../dispatch/create-member';
import { NotificationsService } from '../updates/notifications.service';
import { NO_LONGER_RUNS } from '../users/run-recoveries';
import { isRecoveryManager, LOAD_RECOVERY_READERS, Role, SAFETY_READERS, type User, UserStatus } from '../users/user.entity';
import type { LoadRecoveryCheckDto, LoadRecoveryListQuery, LoadRecoveryNoteDto, ReportLoadDto } from './load-recovery.dto';
import { loadRecoveryNumber } from './number';
import { addRecovery, checkedDetails, dispatchersSql, FROM, likeOf, MCS, NUMBER_SQL, orderOf, PAGE_SIZE, sameLoadSql, tabCounts, TAB_SQL } from './rows';
import { addEvent, NAME, type Q, same } from './store';

/** Who gets the pages without amounts: these roles, unless they can also run load recoveries (section 102). */
export const isReader = (user: User) => LOAD_RECOVERY_READERS.includes(user.role) && !isRecoveryManager(user);
/** By role alone, so a report is still taken from someone given the tick while its window was open. */
function requireReader(user: User) { if (user.status !== UserStatus.ACTIVE || !LOAD_RECOVERY_READERS.includes(user.role)) throw new ForbiddenException(); }
const isSafety = (user: User) => SAFETY_READERS.includes(user.role);
/** One person's reports in an hour: past it, something is wrong and they should call. */
const REPORTS_AN_HOUR = 20;

/** Every field a reader gets, named here one by one: never an amount, an offer, a phone, the exact place, the claim, or who was only asked. */
const COLUMNS = `r.id, r.number, r.status, r.problem, r.note, r."stoppedAt", r.origin, r."deliversTo", r."loadNumber", r.broker, to_char(r."deliveryDue", 'YYYY-MM-DD"T"HH24:MI') AS "deliveryDue", m.name AS mc,
 ${NAME('x')} AS dispatcher, r."dispatcherRemoved", ${NAME('u')} AS manager, ${NAME('c')} AS "createdBy", r."createdAt", d.name AS "driverName", d."truckNumber", d."truckType", d."trailerNumber", d."stoppedAt" AS "firstStoppedAt", d."stopProblem" AS "firstStopProblem",
 to_char(r."deliveredAt", 'YYYY-MM-DD"T"HH24:MI') AS "deliveredAt", coalesce(r."deliveredAt" > r."deliveryDue", false) AS late, g.name AS "givenTo", g.kind AS "givenKind", g."truckNumber" AS "givenTruck", (g.kind IS NULL AND d."expectedAt" IS NOT NULL) AS "firstDrives",
 to_char(coalesce(g."expectedAt", d."expectedAt"), 'YYYY-MM-DD"T"HH24:MI') AS "expectedAt",
 (SELECT count(*)::int FROM load_recovery_drivers a WHERE a."recoveryId" = r.id AND a.kind = 'ASKED' AND a."removedAt" IS NULL) AS asked`;
/** Why the driver can't go on can be about their health: only Safety reads it. */
const REASONS = `, r."problemReason", d."stopReason" AS "firstStopReason"`;

/** The steps a reader sees, each with the only metadata passed on. A kind that isn't here is never answered, so a new one stays private until it is added. */
const SHOWN: Record<string, readonly string[]> = { REPORTED: [], STARTED: [], STARTED_DIRECT: [], MANAGER_CHANGED: [], DETAILS_CHANGED: [], LOAD_GIVEN: [], DRIVER_CHANGED: ['first'], DRIVER_STOPPED: ['problem'], DRIVER_DID_NOT_GO: [],
 FIRST_CONTINUES: [], FIRST_STOPPED_AGAIN: ['problem'], CARRIER_GIVEN: [], CARRIER_CHANGED: [], DELIVERED: [], NOT_DELIVERED: [], PUT_BACK: ['to'], NOT_NEEDED: [], NOTE: [], NOTE_CLEARED: [] };
/** A change of only the pay, the miles or a phone would say there was one. */
const TOLD_CHANGES = ['truckNumber', 'truckType', 'expectedAt', 'carrier'];
/** The fields of Edit details a viewer sees: a change of only the others (a phone, the exact place, the claim, the note, why the driver can't go on) isn't a step for them. */
const VIEWED_DETAILS = ['driverName', 'truckNumber', 'truckType', 'trailerNumber', 'mcId', 'dispatcherId', 'problem', 'loadNumber', 'broker', 'deliveryDue'];
/** Whose page it is: Dispatch and team leads, Safety (with why a driver can't go on), or someone with view-only access (section 102 slice 2), who gets the least. */
export type Sees = 'DISPATCH' | 'SAFETY' | 'VIEWER';
interface Event { id: string; kind: string; body: string | null; shared: boolean; metadata: Record<string, unknown>; driver: string | null; stopReason: string | null; by: string | null; own: boolean; createdAt: Date; clearedAt: Date | null; clearedBy: string | null }

/** `reason`: whether the driver's row still holds this step's reason. */
function eventFor(event: Event, sees: Sees, reason: boolean) {
 const keep = SHOWN[event.kind], { metadata } = event;
 if (!keep || event.kind === 'NOTE' && !event.shared || event.kind === 'NOTE_CLEARED' && metadata.what) return [];
 if (sees === 'VIEWER' && (['NOTE', 'NOTE_CLEARED'].includes(event.kind) || event.kind === 'DETAILS_CHANGED' && !(Array.isArray(metadata.fields) && metadata.fields.some(field => VIEWED_DETAILS.includes(String(field)))))) return [];
 if (['DRIVER_CHANGED', 'CARRIER_CHANGED'].includes(event.kind) && !(Array.isArray(metadata.fields) && metadata.fields.some(field => TOLD_CHANGES.includes(String(field))))) return [];
 return [{ id: event.id, kind: event.kind, createdAt: event.createdAt, by: event.by, own: event.own, driver: event.driver, shared: event.shared, clearedAt: event.kind === 'NOTE' ? event.clearedAt : null, clearedBy: event.kind === 'NOTE' ? event.clearedBy : null,
  // Only a note's own words: every other typed text is a reason.
  body: event.kind === 'NOTE' ? event.body : null,
  metadata: { ...Object.fromEntries(keep.filter(key => metadata[key] !== undefined).map(key => [key, metadata[key]])), ...(sees === 'SAFETY' && reason && metadata.problem === 'DRIVER' && event.stopReason ? { reason: event.stopReason } : {}) } }];
}

/**
 * Load recovery for those who report and read it (section 98, slice 4): dispatch managers and Safety see every recovery, a team lead
 * those whose dispatcher is now in a team they lead now. One rule for the picker, the report, the check, the list, the page and notes.
 */
@Injectable()
export class LoadRecoveryReadersService {
 constructor(private readonly db: DataSource, private readonly notifications: NotificationsService) {}

 /** The teams whose dispatchers' recoveries this person may see; null when they see every one. */
 private async teams(em: Q, user: User): Promise<string[] | null> {
  requireReader(user);
  return user.role === Role.TEAM_LEAD ? (await ledTeams(em as Parameters<typeof ledTeams>[0], user.id)).map(team => team.id) : null;
 }
 /** Whether `member` (a dispatcher's id in SQL) is in one of those teams now; the teams are always $1. No dispatcher, no team lead. */
 private static scope = (member: string) => `($1::uuid[] IS NULL OR EXISTS(SELECT 1 FROM member_assignments a WHERE a."memberId" = ${member} AND a."endedAt" IS NULL AND a."teamId" = ANY($1)))`;
 private async leads(em: Q, teams: string[] | null, dispatcherId: string) {
  if (!(await em.query(`SELECT 1 WHERE ${LoadRecoveryReadersService.scope('$2::uuid')}`, [teams, dispatcherId])).length) throw new NotFoundException('This dispatcher isn’t in your team now. Choose another.');
 }

 async list(user: User, query: LoadRecoveryListQuery) {
  // noTeam: a team lead who leads no team now can neither see nor report any.
  const teams = await this.teams(this.db, user);
  return { noTeam: teams?.length === 0, ...await this.listFor(teams, query) };
 }
 /** The list for these teams, or every one: whoever calls it has checked that the person may read them (view/load-recovery-view.ts does too). */
 async listFor(teams: string[] | null, query: LoadRecoveryListQuery) {
  const tab = query.status ?? 'OPEN', search = query.search?.trim(), scope = LoadRecoveryReadersService.scope('r."dispatcherId"'), params: unknown[] = [teams, ...(search ? [likeOf(search)] : [])];
  // Only what the list shows them is searched, so a search never tells who was asked or who had the load before.
  const found = search ? `(concat_ws(' ', ${NUMBER_SQL}, r."loadNumber", r.broker) ILIKE $2 OR concat_ws(' ', d.name, d."truckNumber") ILIKE $2 OR concat_ws(' ', g.name, g."truckNumber") ILIKE $2)` : 'true';
  const [counts]: Record<keyof typeof TAB_SQL, number>[] = await this.db.query(`SELECT ${tabCounts} FROM ${FROM} WHERE ${scope} AND ${found}`, params);
  const total = counts[tab], pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE)), page = Math.min(query.page ?? 1, pageCount);
  const rows: { number: number }[] = await this.db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE ${scope} AND ${TAB_SQL[tab]} AND ${found} ORDER BY ${orderOf(tab)} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params);
  return { reader: true, items: rows.map(row => ({ ...row, numberLabel: loadRecoveryNumber(row.number) })), counts, page, pageCount, pageSize: PAGE_SIZE, total };
 }

 async options(user: User) {
  const teams = await this.teams(this.db, user);
  const [mcs, dispatchers] = await Promise.all([this.db.query(MCS), this.db.query(dispatchersSql(LoadRecoveryReadersService.scope('x.id')), [teams])]);
  return { reader: true, needsDispatcher: !!teams, mcs, dispatchers };
 }

 /** The same load on an open recovery. Who is busy is only for those who work on it, and a team lead isn't told another team's number. */
 async check(user: User, dto: LoadRecoveryCheckDto) {
  const teams = await this.teams(this.db, user), load = same(dto.loadNumber);
  if (teams && dto.dispatcherId) await this.leads(this.db, teams, dto.dispatcherId);
  if (!load || !dto.mcId || teams && !dto.dispatcherId) return { reported: [], busy: [], elsewhere: false };
  const rows: { id: string; number: number; theirs: boolean }[] = await this.db.query(`SELECT r.id, r.number, ${LoadRecoveryReadersService.scope('r."dispatcherId"')} AS theirs FROM load_recoveries r
   WHERE ${sameLoadSql('$2', '$3')} ORDER BY theirs DESC, r.number LIMIT 5`, [teams, dto.mcId, load]);
  const seen = rows.filter(row => row.theirs);
  return { reported: seen.map(row => ({ id: row.id, numberLabel: loadRecoveryNumber(row.number) })), busy: [], elsewhere: rows.length > seen.length };
 }

 async detail(user: User, id: string) {
  return this.detailFor(await this.teams(this.db, user), user, id, isSafety(user) ? 'SAFETY' : 'DISPATCH');
 }
 /** One recovery for these teams, or any: whoever calls it has checked that the person may read it. */
 async detailFor(teams: string[] | null, user: User, id: string, sees: Sees) {
  const [row]: { number: number }[] = await this.db.query(`SELECT ${COLUMNS}${sees === 'SAFETY' ? REASONS : ''} FROM ${FROM} WHERE r.id = $2 AND ${LoadRecoveryReadersService.scope('r."dispatcherId"')}`, [teams, id]);
  if (!row) throw new NotFoundException();
  const events: Event[] = await this.db.query(`SELECT e.id, e.kind, e.body, e.shared, e.metadata, dr.name AS driver, dr."stopReason", ${NAME('a')} AS "by", (e."actorId" = $2) IS TRUE AS own, e."createdAt", e."clearedAt", ${NAME('b')} AS "clearedBy"
   FROM load_recovery_events e LEFT JOIN users a ON a.id = e."actorId" LEFT JOIN users b ON b.id = e."clearedBy" LEFT JOIN load_recovery_drivers dr ON dr.id = (e.metadata->>'driverId')::uuid
   WHERE e."recoveryId" = $1 ORDER BY e.seq DESC`, [id, user.id]);
  // A first driver who stops again writes over their reason, so only the newest such step (they come newest first) may show it.
  const again = events.find(event => event.kind === 'FIRST_STOPPED_AGAIN');
  return { reader: true, recovery: { ...row, numberLabel: loadRecoveryNumber(row.number) }, events: events.flatMap(event => eventFor(event, sees, event.kind !== 'FIRST_STOPPED_AGAIN' || event === again)) };
 }

 /** A report nobody works on yet. The Load recovery group is told in the same step, and sent once it is saved. */
 async report(user: User, dto: ReportLoadDto) {
  const { ids, ...made } = await this.db.transaction(async em => {
   const teams = await this.teams(em, user);
   if (teams && !dto.dispatcherId) throw new BadRequestException('Choose the dispatcher.');
   if (teams) await this.leads(em, teams, dto.dispatcherId!);
   // A claim is linked by those who work on it.
   const details = await checkedDetails(em, { ...dto, claimNumber: null });
   // Counted in this step, so a report that isn't saved never uses one up.
   if (await countAttempt(em, attemptKey('load-recovery-reports', user.id), 3600) > REPORTS_AN_HOUR) throw new HttpException('You have sent many reports. Call a recovery manager.', 429);
   const row = await addRecovery(em, user, details, { stoppedAt: dto.stoppedAt, origin: dto.origin, deliversTo: dto.deliversTo }, false);
   return { id: row.id, numberLabel: loadRecoveryNumber(row.number), ids: await this.notifications.queueLoadRecovery(em, row, 'LR_NEW') };
  });
  this.notifications.dispatch(ids);
  return made;
 }

 /** Seen by everyone who sees the recovery, in every state. */
 async note(user: User, id: string, dto: LoadRecoveryNoteDto) {
  // Only a recovery manager's page says who sees a note. From here it would be shared, whatever they chose (section 102).
  if (dto.shared !== undefined) throw new ForbiddenException(NO_LONGER_RUNS);
  const teams = await this.teams(this.db, user);
  if (!(await this.db.query(`SELECT 1 FROM load_recoveries r WHERE r.id = $2 AND ${LoadRecoveryReadersService.scope('r."dispatcherId"')}`, [teams, id])).length) throw new NotFoundException();
  await addEvent(this.db, user, id, 'NOTE', dto.note, {}, true);
  return { id };
 }
}
