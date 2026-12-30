import { BadRequestException } from '@nestjs/common';
import type { User } from '../users/user.entity';
import { HAS_LOAD } from './holders';
import type { LoadRecoveryDetailsDto } from './load-recovery.dto';
import { addEvent, type LoadRecoveryRow, NAME, type Q, sameSql } from './store';

// What the pages of those who work on a recovery and of those who only read it share: the tabs, the order, the tables and how a new one is saved.
export const PAGE_SIZE = 25;
export const OPEN = `('NEW','FINDING','ON_THE_WAY','AMOUNTS')`;
/** The same load: an open recovery under that MC with that load number, given as same() reads it. */
export const sameLoadSql = (mc: string, load: string) => `r.status IN ${OPEN} AND r."mcId" = ${mc} AND ${sameSql('r."loadNumber"')} = ${load}`;
export const TAB_SQL = { OPEN: `r.status IN ${OPEN}`, FINISHED: `r.status = 'FINISHED'`, NOT_NEEDED: `r.status = 'NOT_NEEDED'`, ALL: 'true' };
// Open: new reports first, then loads not delivered yet by when they are due, then amounts to approve, the oldest first.
const OPEN_ORDER = `CASE r.status WHEN 'NEW' THEN 0 WHEN 'AMOUNTS' THEN 2 ELSE 1 END, CASE WHEN r.status IN ('FINDING','ON_THE_WAY') THEN r."deliveryDue" END NULLS LAST, r.number`;
export const orderOf = (tab: keyof typeof TAB_SQL) => tab === 'OPEN' ? OPEN_ORDER : 'r.number DESC';
export const tabCounts = Object.entries(TAB_SQL).map(([key, sql]) => `count(*) FILTER (WHERE ${sql})::int AS "${key}"`).join(', ');
export const likeOf = (search: string) => `%${search.replace(/[\\%_]/g, '\\$&')}%`;
export const NUMBER_SQL = `'LR-' || lpad(r.number::text, 4, '0')`;
export const FROM = `load_recoveries r JOIN mcs m ON m.id = r."mcId" LEFT JOIN load_recovery_drivers d ON d."recoveryId" = r.id AND d.kind = 'FIRST'
 LEFT JOIN dispatch_members x ON x.id = r."dispatcherId" LEFT JOIN users u ON u.id = r."managerId" LEFT JOIN users c ON c.id = r."createdBy"
 LEFT JOIN LATERAL (SELECT h.name, h.kind, h."truckNumber", h."expectedAt" FROM load_recovery_drivers h WHERE h."recoveryId" = r.id AND h.${HAS_LOAD} LIMIT 1) g ON true`;
export const MCS = `SELECT id, name FROM mcs WHERE "archivedAt" IS NULL AND NOT "accountsOnly" ORDER BY lower(name)`;
/** The dispatchers a form offers, with one more condition for a team lead's. */
export const dispatchersSql = (only = 'true') => `SELECT x.id, ${NAME('x')} AS name FROM dispatch_members x WHERE x.status = 'ACTIVE' AND x.position = 'DISPATCHER' AND ${only} ORDER BY lower(x."firstName"), lower(x."lastName")`;

export const RECOVERY_FIELDS = ['problem', 'problemReason', 'note', 'exactPlace', 'loadNumber', 'broker', 'deliveryDue', 'claimNumber', 'mcId', 'dispatcherId'] as const;
/** The form's values as they are kept: empty ones as null, and only what the chosen problem has. */
export async function checkedDetails(em: Q, dto: LoadRecoveryDetailsDto & { loadNumber?: string | null }, current?: Pick<LoadRecoveryRow, 'mcId' | 'dispatcherId'>) {
 if (dto.mcId !== current?.mcId && !(await em.query(`SELECT 1 FROM mcs WHERE id = $1 AND "archivedAt" IS NULL AND NOT "accountsOnly"`, [dto.mcId])).length) throw new BadRequestException('Choose an MC from the list.');
 if (dto.dispatcherId && dto.dispatcherId !== current?.dispatcherId
  && !(await em.query(`SELECT 1 FROM dispatch_members WHERE id = $1 AND status = 'ACTIVE' AND position = 'DISPATCHER'`, [dto.dispatcherId])).length) throw new BadRequestException('Choose a dispatcher from the list.');
 return { problem: dto.problem, problemReason: dto.problem === 'DRIVER' ? dto.problemReason! : null, note: dto.note || null, exactPlace: dto.exactPlace || null, loadNumber: dto.loadNumber || null, broker: dto.broker || null,
  deliveryDue: dto.deliveryDue || null, claimNumber: dto.problem === 'ACCIDENT' ? dto.claimNumber || null : null, mcId: dto.mcId, dispatcherId: dto.dispatcherId || null,
  driverName: dto.driverName, phone: dto.phone || null, truckNumber: dto.truckNumber, truckType: dto.truckType, trailerNumber: dto.trailerNumber || null };
}
export interface Places { stoppedAt: string; origin?: string | null; deliversTo?: string | null; price?: number | null; wholeMiles?: number | null }
/** A new recovery with its first driver: a report nobody works on yet, or one started at once by its recovery manager. */
export async function addRecovery(em: Q, user: User, typed: Awaited<ReturnType<typeof checkedDetails>>, places: Places, started: boolean): Promise<{ id: string; number: number }> {
 const [row]: { id: string; number: number }[] = await em.query(`INSERT INTO load_recoveries (status, "stoppedAt", origin, "deliversTo", "managerId", "createdBy", "priceCents", "wholeMiles", ${RECOVERY_FIELDS.map(field => `"${field}"`).join(', ')})
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${RECOVERY_FIELDS.map((_field, index) => `$${index + 9}`).join(', ')}) RETURNING id, number`,
  [started ? 'FINDING' : 'NEW', places.stoppedAt, places.origin || null, places.deliversTo || null, started ? user.id : null, user.id, places.price ?? null, places.wholeMiles ?? null, ...RECOVERY_FIELDS.map(field => typed[field])]);
 await em.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, phone, "truckNumber", "truckType", "trailerNumber", "busyAt", "createdBy") VALUES ($1, 'FIRST', $2, $3, $4, $5, $6, now(), $7)`,
  [row.id, typed.driverName, typed.phone, typed.truckNumber, typed.truckType, typed.trailerNumber, user.id]);
 await addEvent(em, user, row.id, started ? 'STARTED_DIRECT' : 'REPORTED');
 return row;
}
