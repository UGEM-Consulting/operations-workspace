import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { LOAD_RECOVERY_ROLES, type User, UserStatus } from '../users/user.entity';
import type { ClearNoteDto, LoadRecoveryCheckDto, LoadRecoveryDetailsDto, LoadRecoveryListQuery, LoadRecoveryNoteDto, NewLoadRecoveryDto, NotNeededDto, UpdateLoadRecoveryDto } from './load-recovery.dto';

type Q = Pick<EntityManager, 'query'>;
export type LoadRecoveryStatus = 'NEW' | 'FINDING' | 'ON_THE_WAY' | 'AMOUNTS' | 'FINISHED' | 'NOT_NEEDED';
interface LoadRecoveryRow { id: string; number: number; status: LoadRecoveryStatus; version: number; managerId: string | null; mcId: string; dispatcherId: string | null; dispatcherRemoved: boolean;
 problem: string; note: string | null }
const PAGE_SIZE = 25;
const OPEN = `('NEW','FINDING','ON_THE_WAY','AMOUNTS')`;
const TAB_SQL = { OPEN: `r.status IN ${OPEN}`, FINISHED: `r.status = 'FINISHED'`, NOT_NEEDED: `r.status = 'NOT_NEEDED'`, ALL: 'true' };
// Open: new reports first, then loads not delivered yet by when they are due, then amounts to approve, the oldest first.
const OPEN_ORDER = `CASE r.status WHEN 'NEW' THEN 0 WHEN 'AMOUNTS' THEN 2 ELSE 1 END, CASE WHEN r.status IN ('FINDING','ON_THE_WAY') THEN r."deliveryDue" END NULLS LAST, r.number`;
export const loadRecoveryNumber = (n: number) => `LR-${String(n).padStart(4, '0')}`;
/** Names, trucks and load numbers are compared as claims' duplicates are: trimmed, single spaces, small letters. */
const same = (value: string | null | undefined) => value?.trim().replace(/\s+/g, ' ').toLowerCase() || null;
const sameSql = (column: string) => `regexp_replace(lower(btrim(${column})), '\\s+', ' ', 'g')`;
const NAME = (alias: string) => `nullif(concat_ws(' ', ${alias}."firstName", ${alias}."lastName"), '')`;
const COLUMNS = `r.id, r.number, r.status, r.problem, r."problemReason", r.note, r."stoppedAt", r."exactPlace", r.origin, r."deliversTo", r."loadNumber", r.broker,
 to_char(r."deliveryDue", 'YYYY-MM-DD"T"HH24:MI') AS "deliveryDue", r."claimNumber", r."mcId", m.name AS mc, r."dispatcherId", r."dispatcherRemoved", ${NAME('x')} AS dispatcher,
 r."managerId", ${NAME('u')} AS manager, ${NAME('c')} AS "createdBy", r.version, r."createdAt",
 d.name AS "driverName", d.phone, d."truckNumber", d."truckType", d."trailerNumber"`;
const FROM = `load_recoveries r JOIN mcs m ON m.id = r."mcId" LEFT JOIN load_recovery_drivers d ON d."recoveryId" = r.id AND d.kind = 'FIRST'
 LEFT JOIN dispatch_members x ON x.id = r."dispatcherId" LEFT JOIN users u ON u.id = r."managerId" LEFT JOIN users c ON c.id = r."createdBy"`;
const RECOVERY_FIELDS = ['problem', 'problemReason', 'note', 'exactPlace', 'loadNumber', 'broker', 'deliveryDue', 'claimNumber', 'mcId', 'dispatcherId'] as const;
const DRIVER_FIELDS = { driverName: 'name', phone: 'phone', truckNumber: 'truckNumber', truckType: 'truckType', trailerNumber: 'trailerNumber' } as const;
/** Kinds of event whose typed text can be cleared. */
const CLEARABLE = ['NOTE', 'NOT_NEEDED'];

/** Recovery managers, the GM and everyday administrators. The guard lets the emergency administrator read, so this refuses them. */
export function requireLoadRecovery(user: User) {
 if (user.status !== UserStatus.ACTIVE || user.emergency || !LOAD_RECOVERY_ROLES.includes(user.role)) throw new ForbiddenException();
}

/**
 * Load recovery (section 98, slice 1a): a load whose driver can't deliver it, who works on it and what happened. Drivers are typed,
 * because Safety hasn't added them. Reporting, readers' pages and group messages come in slice 4; drivers asked, miles and amounts
 * in slices 2 and 3. Every change locks the recovery, checks the version the page showed and moves it; notes don't move it.
 */
@Injectable()
export class LoadRecoveryService {
 constructor(private readonly db: DataSource) {}

 async list(user: User, query: LoadRecoveryListQuery) {
  requireLoadRecovery(user);
  const tab = query.status ?? 'OPEN', search = query.search?.trim();
  const params: unknown[] = search ? [`%${search.replace(/[\\%_]/g, '\\$&')}%`] : [];
  const found = search ? `(concat_ws(' ', 'LR-' || lpad(r.number::text, 4, '0'), r."loadNumber", r.broker) ILIKE $1
   OR EXISTS(SELECT 1 FROM load_recovery_drivers s WHERE s."recoveryId" = r.id AND concat_ws(' ', s.name, s."truckNumber") ILIKE $1))` : 'true';
  const [counts]: Record<keyof typeof TAB_SQL, number>[] = await this.db.query(`SELECT ${Object.entries(TAB_SQL).map(([key, sql]) => `count(*) FILTER (WHERE ${sql})::int AS "${key}"`).join(', ')}
   FROM load_recoveries r WHERE ${found}`, params);
  const total = counts[tab], pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE)), page = Math.min(query.page ?? 1, pageCount);
  const rows: LoadRecoveryRow[] = await this.db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE ${TAB_SQL[tab]} AND ${found}
   ORDER BY ${tab === 'OPEN' ? OPEN_ORDER : 'r.number DESC'} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params);
  return { items: rows.map(row => ({ ...row, numberLabel: loadRecoveryNumber(row.number) })), counts, page, pageCount, pageSize: PAGE_SIZE, total };
 }

 /** The MCs and dispatchers the form offers. A recovery whose own was archived or has left keeps it (the page adds it). */
 async options(user: User) {
  requireLoadRecovery(user);
  const [mcs, dispatchers] = await Promise.all([this.db.query(`SELECT id, name FROM mcs WHERE "archivedAt" IS NULL AND NOT "accountsOnly" ORDER BY lower(name)`),
   this.db.query(`SELECT x.id, ${NAME('x')} AS name FROM dispatch_members x WHERE x.status = 'ACTIVE' AND x.position = 'DISPATCHER' ORDER BY lower(x."firstName"), lower(x."lastName")`)]);
  return { mcs, dispatchers };
 }

 async check(user: User, dto: LoadRecoveryCheckDto) {
  requireLoadRecovery(user);
  return this.matches(dto, dto.excludeId ?? null);
 }

 /**
  * Warnings, never refusals: the same load number and MC on an open recovery (two brokers can use one number), and a driver, phone or
  * truck a recovery still keeps busy (two people can share a name). Read each time, so two started in the same second both show it.
  */
 private async matches(typed: { [K in 'driverName' | 'phone' | 'truckNumber' | 'loadNumber' | 'mcId']?: string | null }, excludeId: string | null) {
  const load = same(typed.loadNumber), name = same(typed.driverName), truck = same(typed.truckNumber), digits = phoneKey(typed.phone), phone = digits && digits.length >= 7 ? digits : null;
  const [reported, busy]: [{ id: string; number: number }[], { id: string; number: number; name: string; truckNumber: string | null; sameName: boolean; samePhone: boolean; sameTruck: boolean }[]] = await Promise.all([
   load && typed.mcId ? this.db.query(`SELECT r.id, r.number FROM load_recoveries r WHERE r.status IN ${OPEN} AND r."mcId" = $1 AND ${sameSql('r."loadNumber"')} = $2 AND r.id IS DISTINCT FROM $3::uuid ORDER BY r.number LIMIT 5`,
    [typed.mcId, load, excludeId]) : [],
   name || truck || phone ? this.db.query(`SELECT * FROM (SELECT r.id, r.number, d.name, d."truckNumber", coalesce(${sameSql('d.name')} = $1::text, false) AS "sameName", coalesce(${phoneSqlOf('d.phone')} = $2::text, false) AS "samePhone",
     coalesce(${sameSql('d."truckNumber"')} = $3::text, false) AS "sameTruck" FROM load_recovery_drivers d JOIN load_recoveries r ON r.id = d."recoveryId"
     WHERE d."busyAt" IS NOT NULL AND d."freeAt" IS NULL AND r.id IS DISTINCT FROM $4::uuid) b WHERE "sameName" OR "samePhone" OR "sameTruck" ORDER BY number LIMIT 5`, [name, phone, truck, excludeId]) : []]);
  return { reported: reported.map(row => ({ id: row.id, numberLabel: loadRecoveryNumber(row.number) })), busy: busy.map(({ number, ...row }) => ({ ...row, numberLabel: loadRecoveryNumber(number) })) };
 }

 async detail(user: User, id: string) {
  requireLoadRecovery(user);
  const [row]: (LoadRecoveryRow & { driverName: string; phone: string | null; truckNumber: string; loadNumber: string | null })[] = await this.db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE r.id = $1`, [id]);
  if (!row) throw new NotFoundException();
  const [events, warnings] = await Promise.all([this.db.query(`SELECT e.id, e.kind, e.body, e.shared, e.metadata, ${NAME('a')} AS "by", e."createdAt", e."clearedAt", ${NAME('b')} AS "clearedBy", e."clearReason"
    FROM load_recovery_events e LEFT JOIN users a ON a.id = e."actorId" LEFT JOIN users b ON b.id = e."clearedBy" WHERE e."recoveryId" = $1 ORDER BY e.seq DESC`, [id]),
   // Once it is finished or not needed, neither warning asks anything of anyone.
   ['FINISHED', 'NOT_NEEDED'].includes(row.status) ? { reported: [], busy: [] } : this.matches(row, id)]);
  return { recovery: { ...row, numberLabel: loadRecoveryNumber(row.number) }, events, warnings, mine: row.managerId === user.id };
 }

 /** New load recovery: whoever starts it is its recovery manager, and it begins in Finding a driver. */
 async start(user: User, dto: NewLoadRecoveryDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const typed = await this.checked(em, dto);
   const [row]: { id: string; number: number }[] = await em.query(`INSERT INTO load_recoveries (status, "stoppedAt", origin, "deliversTo", "managerId", "createdBy", ${RECOVERY_FIELDS.map(field => `"${field}"`).join(', ')})
    VALUES ('FINDING', $1, $2, $3, $4, $4, ${RECOVERY_FIELDS.map((_field, index) => `$${index + 5}`).join(', ')}) RETURNING id, number`,
    [dto.stoppedAt, dto.origin || null, dto.deliversTo || null, user.id, ...RECOVERY_FIELDS.map(field => typed[field])]);
   await em.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, phone, "truckNumber", "truckType", "trailerNumber", "busyAt", "createdBy") VALUES ($1, 'FIRST', $2, $3, $4, $5, $6, now(), $7)`,
    [row.id, typed.driverName, typed.phone, typed.truckNumber, typed.truckType, typed.trailerNumber, user.id]);
   await this.event(em, user, row.id, 'STARTED_DIRECT');
   return { id: row.id, numberLabel: loadRecoveryNumber(row.number) };
  });
 }

 /** Edit details: everything but the three places, which Price and miles changes. The history names the fields, never their values. */
 async update(user: User, id: string, dto: UpdateLoadRecoveryDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.lock(em, id, dto.version);
   if (['FINISHED', 'NOT_NEEDED'].includes(recovery.status)) throw new ConflictException('Its details can’t be changed any more. Add a note instead.');
   const typed = await this.checked(em, dto, recovery), changed: string[] = [];
   const [before]: Record<string, unknown>[] = await em.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE r.id = $1`, [id]);
   const save = async (table: string, where: string, columns: [string, unknown, unknown][]) => {
    const fields = columns.filter(([, value, was]) => value !== was);
    if (fields.length) await em.query(`UPDATE ${table} SET ${fields.map(([column], index) => `"${column}" = $${index + 2}`).join(', ')} WHERE ${where}`, [id, ...fields.map(([, value]) => value)]);
   };
   for (const field of [...RECOVERY_FIELDS, ...Object.keys(DRIVER_FIELDS) as (keyof typeof DRIVER_FIELDS)[]]) if (typed[field] !== before[field]) changed.push(field);
   if (!changed.length) return { id, version: recovery.version };
   await save('load_recoveries', 'id = $1', RECOVERY_FIELDS.map(field => [field, typed[field], before[field]]));
   await save('load_recovery_drivers', `"recoveryId" = $1 AND kind = 'FIRST'`, (Object.entries(DRIVER_FIELDS) as [keyof typeof DRIVER_FIELDS, string][]).map(([field, column]) => [column, typed[field], before[field]]));
   if (changed.includes('dispatcherId')) await em.query(`UPDATE load_recoveries SET "dispatcherRemoved" = false WHERE id = $1`, [id]);
   await this.event(em, user, id, 'DETAILS_CHANGED', null, { fields: changed });
   return { id, version: await this.moved(em, id) };
  });
 }

 /** Start on a report: whoever presses it is its recovery manager. */
 async begin(user: User, id: string, version: number) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.lock(em, id, version);
   if (recovery.status !== 'NEW') throw new ConflictException('This load recovery was already started.');
   await em.query(`UPDATE load_recoveries SET status = 'FINDING', "managerId" = $2 WHERE id = $1`, [id, user.id]);
   await this.event(em, user, id, 'STARTED');
   return { id, version: await this.moved(em, id) };
  });
 }

 /** Its recovery manager is who to ask, not a lock: anyone who can act may take it over, once it is started and unless it isn't needed. */
 async become(user: User, id: string, version: number) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.lock(em, id, version);
   if (recovery.status === 'NEW') throw new ConflictException('Press Start to work on it. You become its recovery manager.');
   if (recovery.status === 'NOT_NEEDED') throw new ConflictException('This load recovery was marked as not needed.');
   if (recovery.managerId === user.id) throw new ConflictException('You are already its recovery manager.');
   await em.query(`UPDATE load_recoveries SET "managerId" = $2 WHERE id = $1`, [id, user.id]);
   await this.event(em, user, id, 'MANAGER_CHANGED');
   return { id, version: await this.moved(em, id) };
  });
 }

 /** Final. Only before anyone else had the load; it keeps no driver busy any more. */
 async notNeeded(user: User, id: string, dto: NotNeededDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.lock(em, id, dto.version);
   const [{ given }]: { given: boolean }[] = await em.query(`SELECT EXISTS(SELECT 1 FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind IN ('RECOVERY','CARRIER')) AS given`, [id]);
   if (!['NEW', 'FINDING'].includes(recovery.status) || given) throw new ConflictException('Only a load nobody else has had can be marked as not needed.');
   await em.query(`UPDATE load_recoveries SET status = 'NOT_NEEDED' WHERE id = $1`, [id]);
   await em.query(`UPDATE load_recovery_drivers SET "freeAt" = now() WHERE "recoveryId" = $1 AND "busyAt" IS NOT NULL AND "freeAt" IS NULL`, [id]);
   await this.event(em, user, id, 'NOT_NEEDED', dto.reason);
   return { id, version: await this.moved(em, id) };
  });
 }

 /** A note, in every state. It doesn't move the version, so writing one never stops someone else's change. */
 async note(user: User, id: string, dto: LoadRecoveryNoteDto) {
  requireLoadRecovery(user);
  if (!(await this.db.query(`SELECT 1 FROM load_recoveries WHERE id = $1`, [id])).length) throw new NotFoundException();
  await this.event(this.db, user, id, 'NOTE', dto.note, {}, !!dto.shared);
  return { id };
 }

 /** Removes a note or a typed reason for good; the history keeps that it was there, who cleared it and why. */
 async clearNote(user: User, id: string, dto: ClearNoteDto) {
  requireLoadRecovery(user);
  return this.db.transaction(async em => {
   const recovery = await this.lock(em, id);
   if (!dto.eventId) {
    if (!recovery.note) throw new ConflictException('This note was already cleared.');
    await em.query(`UPDATE load_recoveries SET note = NULL WHERE id = $1`, [id]);
    await this.event(em, user, id, 'NOTE_CLEARED', dto.reason);
    return { id, version: await this.moved(em, id) };
   }
   const [event]: { kind: string; body: string | null }[] = await em.query(`SELECT kind, body FROM load_recovery_events WHERE id = $1 AND "recoveryId" = $2`, [dto.eventId, id]);
   if (!event || !CLEARABLE.includes(event.kind)) throw new NotFoundException();
   if (event.body === null) throw new ConflictException('This note was already cleared.');
   await em.query(`UPDATE load_recovery_events SET body = NULL, "clearedAt" = now(), "clearedBy" = $2, "clearReason" = $3 WHERE id = $1`, [dto.eventId, user.id, dto.reason]);
   return { id, version: recovery.version };
  });
 }

 /** The form's values as they are kept: empty ones as null, and only what the chosen problem has. */
 private async checked(em: Q, dto: LoadRecoveryDetailsDto & { loadNumber?: string | null }, current?: LoadRecoveryRow) {
  if (dto.mcId !== current?.mcId && !(await em.query(`SELECT 1 FROM mcs WHERE id = $1 AND "archivedAt" IS NULL AND NOT "accountsOnly"`, [dto.mcId])).length) throw new BadRequestException('Choose an MC from the list.');
  if (dto.dispatcherId && dto.dispatcherId !== current?.dispatcherId
   && !(await em.query(`SELECT 1 FROM dispatch_members WHERE id = $1 AND status = 'ACTIVE' AND position = 'DISPATCHER'`, [dto.dispatcherId])).length) throw new BadRequestException('Choose a dispatcher from the list.');
  return { problem: dto.problem, problemReason: dto.problem === 'DRIVER' ? dto.problemReason! : null, note: dto.note || null, exactPlace: dto.exactPlace || null, loadNumber: dto.loadNumber || null, broker: dto.broker || null,
   deliveryDue: dto.deliveryDue || null, claimNumber: dto.problem === 'ACCIDENT' ? dto.claimNumber || null : null, mcId: dto.mcId, dispatcherId: dto.dispatcherId || null,
   driverName: dto.driverName, phone: dto.phone || null, truckNumber: dto.truckNumber, truckType: dto.truckType, trailerNumber: dto.trailerNumber || null };
 }
 private async lock(em: Q, id: string, version?: number): Promise<LoadRecoveryRow> {
  const [row]: LoadRecoveryRow[] = await em.query(`SELECT * FROM load_recoveries WHERE id = $1 FOR UPDATE`, [id]);
  if (!row) throw new NotFoundException();
  if (version !== undefined && row.version !== version) throw new ConflictException('This changed since you opened it. Reload the page and try again.');
  return row;
 }
 private async moved(em: Q, id: string) {
  const [row] = await updatedRows<{ version: number }>(em, `UPDATE load_recoveries SET version = version + 1, "updatedAt" = now() WHERE id = $1 RETURNING version`, [id]);
  return row.version;
 }
 private async event(q: Q, user: User, id: string, kind: string, body: string | null = null, metadata: Record<string, unknown> = {}, shared = false) {
  await q.query(`INSERT INTO load_recovery_events ("recoveryId", kind, body, metadata, shared, "actorId") VALUES ($1, $2, $3, $4, $5, $6)`, [id, kind, body, metadata, shared, user.id]);
 }
}
