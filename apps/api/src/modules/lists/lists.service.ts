import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import type { User } from '../users/user.entity';
import { CreateMcDto, UpdateMcDto } from './lists.dto';
import { INDEPENDENT_NOT_MC, isIndependent, JobTitle, ListEvent, ListEventType, ListKind, listNameKey, Mc } from './lists.entity';

type Item = Mc | JobTitle;
const TABLES: Record<ListKind, { entity: typeof Mc | typeof JobTitle; table: string; column: string; label: string }> = {
 MC: { entity: Mc, table: 'mcs', column: 'mcName', label: 'An MC' },
 JOB_TITLE: { entity: JobTitle, table: 'job_titles', column: 'jobTitle', label: 'A job title' },
};
// Unique indexes from ManagedLists1792810000000, turned into messages a person can act on.
const DUPLICATES: Record<string, string> = {
 UQ_mcs_nameKey: 'An MC with this name already exists.', UQ_job_titles_nameKey: 'A job title with this name already exists.',
 UQ_mcs_mcNumber: 'Another MC already has this MC number.', UQ_mcs_dotNumber: 'Another MC already has this DOT number.',
};

/**
 * MCs and job titles: the shared choices forms pick from. Dispatch managers and administrators manage them; items
 * are archived rather than deleted so records that use them keep working. Every change writes a metadata-only event.
 */
@Injectable()
export class ListsService {
 constructor(private readonly db: DataSource) {}

 async list(kind: ListKind, status: 'ACTIVE' | 'ARCHIVED' | 'ALL' = 'ALL') {
  const { table } = TABLES[kind];
  // "Used by" counts the dispatchers working there now (an open MC period) or with that job title, however they were added;
  // supports and updaters take their MC from whoever they help, so they aren't counted. Counted once per list, grouped (a
  // person has one open period, so no DISTINCT), not once per row.
  const used = kind === 'MC'
   ? `SELECT a."mcId" AS id, count(*)::integer AS n FROM member_assignments a JOIN dispatch_members d ON d.id = a."memberId" WHERE a."endedAt" IS NULL AND d.status <> 'LEFT' GROUP BY a."mcId"`
   : `SELECT d."jobTitleId" AS id, count(*)::integer AS n FROM dispatch_members d WHERE d.position = 'DISPATCHER' AND d.status <> 'LEFT' AND d."jobTitleId" IS NOT NULL GROUP BY d."jobTitleId"`;
  // An MC's load board accounts and open accounts at other companies (section 48) count too, apart from dispatchers.
  const accounts = kind === 'MC' ? `, (SELECT count(*)::integer FROM load_board_accounts a WHERE a."mcId" = l.id AND a."archivedAt" IS NULL) AS "loadBoards",
   (SELECT count(*)::integer FROM member_company_accounts c WHERE c."mcId" = l.id AND c.status <> 'CLOSED') AS "companyAccounts"` : '';
  const rows: Record<string, unknown>[] = await this.db.query(`SELECT l.*, coalesce(u.n, 0) AS usage${accounts}
   FROM ${table} l LEFT JOIN (${used}) u ON u.id = l.id WHERE ($1 = 'ALL' OR ($1 = 'ACTIVE') = (l."archivedAt" IS NULL)) ORDER BY l."nameKey"`, [status]);
  const [counts] = await this.db.query(`SELECT count(*) FILTER (WHERE "archivedAt" IS NULL)::integer AS active, count(*) FILTER (WHERE "archivedAt" IS NOT NULL)::integer AS archived FROM ${table}`);
  return { items: rows.map(row => this.view(kind, row as unknown as Item & { usage: number })), counts };
 }

 async create(user: User, kind: ListKind, dto: CreateMcDto) {
  this.checkName(kind, dto.name);
  return this.write(async manager => {
   const repo = manager.getRepository<Item>(TABLES[kind].entity);
   const item = await repo.save(repo.create({ name: dto.name, nameKey: listNameKey(dto.name),
    ...(kind === 'MC' ? { mcNumber: dto.mcNumber || null, dotNumber: dto.dotNumber || null } : {}) }));
   await this.event(manager, kind, item.id, user, 'CREATED', { fields: ['name', ...(kind === 'MC' ? ['mcNumber', 'dotNumber'].filter(field => dto[field as 'mcNumber']) : [])] });
   return this.view(kind, { ...item, usage: 0 });
  });
 }

 async update(user: User, kind: ListKind, id: string, dto: UpdateMcDto) {
  if (dto.name !== undefined) this.checkName(kind, dto.name);
  return this.write(async manager => {
   const repo = manager.getRepository<Item>(TABLES[kind].entity);
   const item = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
   if (!item) throw new NotFoundException('This entry no longer exists.');
   if (item.version !== dto.version) throw new ConflictException('Someone else changed this entry. Reload the list and try again.');
   const fields: string[] = [];
   if (dto.name !== undefined && dto.name !== item.name) { item.name = dto.name; item.nameKey = listNameKey(dto.name); fields.push('name'); }
   if (item instanceof Mc) for (const field of ['mcNumber', 'dotNumber'] as const) {
    const value = dto[field] === undefined ? undefined : dto[field] || null;
    if (value !== undefined && value !== item[field]) { item[field] = value; fields.push(field); }
   }
   const archive = dto.archived === undefined || dto.archived === (item.archivedAt !== null) ? null : dto.archived;
   if (item instanceof Mc && archive) await this.refuseWhileAccountsUse(manager, item.id);
   if (item instanceof Mc && (dto as UpdateMcDto).accountsOnly !== undefined && (dto as UpdateMcDto).accountsOnly !== item.accountsOnly) {
    if ((dto as UpdateMcDto).accountsOnly) await this.refuseWhileDispatchersUse(manager, item.id);
    item.accountsOnly = !!(dto as UpdateMcDto).accountsOnly; fields.push('accountsOnly');
   }
   if (archive !== null) item.archivedAt = archive ? new Date() : null;
   if (!fields.length && archive === null) return this.view(kind, { ...item, usage: 0 });
   item.version += 1;
   const saved = await repo.save(item);
   if (fields.length) await this.event(manager, kind, id, user, 'UPDATED', { fields });
   if (archive !== null) await this.event(manager, kind, id, user, archive ? 'ARCHIVED' : 'RESTORED', {});
   return this.view(kind, { ...saved, usage: 0 });
  });
 }

 /** An MC can't be archived while a load board account or an open account at another company names it (section 48). */
 private async refuseWhileAccountsUse(manager: EntityManager, id: string) {
  const [row] = await manager.query(`SELECT (SELECT count(*)::integer FROM load_board_accounts WHERE "mcId" = $1 AND "archivedAt" IS NULL) AS boards,
   (SELECT count(*)::integer FROM member_company_accounts WHERE "mcId" = $1 AND status <> 'CLOSED') AS accounts`, [id]);
  if (row.boards || row.accounts) throw new ConflictException(`${[row.boards ? `${row.boards} load board account${row.boards === 1 ? '' : 's'}` : '', row.accounts ? `${row.accounts} account${row.accounts === 1 ? '' : 's'} at other companies` : ''].filter(Boolean).join(' and ')} use this MC. Move, archive or close them first.`);
 }
 /** Accounts only means nobody dispatches there: refused while anyone works there, a team is under it or a driver is dispatched under it. */
 private async refuseWhileDispatchersUse(manager: EntityManager, id: string) {
  const [row] = await manager.query(`SELECT (SELECT count(*)::integer FROM member_assignments a JOIN dispatch_members d ON d.id = a."memberId" WHERE a."mcId" = $1 AND a."endedAt" IS NULL AND d.status <> 'LEFT') AS people,
   (SELECT count(*)::integer FROM teams WHERE "mcId" = $1 AND "archivedAt" IS NULL) AS teams,
   (SELECT count(*)::integer FROM driver_assignments WHERE "mcId" = $1 AND "endedAt" IS NULL) AS drivers`, [id]);
  const parts = [row.people ? `${row.people} dispatcher${row.people === 1 ? '' : 's'}` : '', row.teams ? `${row.teams} team${row.teams === 1 ? '' : 's'}` : '', row.drivers ? `${row.drivers} driver${row.drivers === 1 ? '' : 's'}` : ''].filter(Boolean);
  if (parts.length) throw new ConflictException(`${parts.join(' and ')} ${row.people + row.teams + row.drivers === 1 ? 'is' : 'are'} under this MC. Move them or archive the team first.`);
 }
 // "Independent" is never an MC: it's a team choice under an MC (section 31).
 private checkName(kind: ListKind, name: string) {
  if (kind === 'MC' && isIndependent(name)) throw new BadRequestException(INDEPENDENT_NOT_MC.staff);
 }
 private async write<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
  try { return await this.db.transaction(work); }
  catch (error) {
   const driver = error instanceof QueryFailedError ? error.driverError as { code?: string; constraint?: string } : null;
   if (driver?.code === '23505') throw new ConflictException(DUPLICATES[driver.constraint ?? ''] ?? 'This entry already exists.');
   throw error;
  }
 }
 private event(manager: EntityManager, list: ListKind, itemId: string, user: User, event: ListEventType, metadata: Record<string, unknown>) {
  return manager.getRepository(ListEvent).save({ list, itemId, actorId: user.id, event, metadata });
 }
 private view(kind: ListKind, item: Item & { usage: number }) {
  return { id: item.id, name: item.name, ...(kind === 'MC' ? { mcNumber: (item as Mc).mcNumber, dotNumber: (item as Mc).dotNumber } : {}),
   archived: item.archivedAt !== null, version: item.version, usage: Number(item.usage), updatedAt: item.updatedAt,
   ...(kind === 'MC' ? { accountsOnly: (item as Mc).accountsOnly, loadBoards: Number((item as unknown as { loadBoards?: number }).loadBoards ?? 0), companyAccounts: Number((item as unknown as { companyAccounts?: number }).companyAccounts ?? 0) } : {}) };
 }
}
