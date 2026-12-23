import type { EntityManager } from 'typeorm';
import { COLUMNS, keyOf, keySqlOf, mainKeySql, type AccountKind } from './account-closures';

/**
 * Section 87, slice 3: two people (or more) working here who both have the same email or number on their own records. fix says where
 * it is corrected; the first that fits wins, and the page only words it. SETUP: on an open IT setup, which IT corrects (each person's setupId).
 * RECORD: on a manager's record. OTHER_COMPANY: on an account at another company. IT: finished setups only, which nobody can correct
 * in the workspace yet, so it is shown and not counted. people: those to correct, latest recorded first.
 */
export type HeldFix = 'SETUP' | 'RECORD' | 'OTHER_COMPANY' | 'IT';
export interface HeldBy { count: number; fix: HeldFix; counted: boolean; people: { memberId: string; name: string; company: string | null; setupId: string | null }[] }
interface Holder { memberId: string; name: string; status: string; sources: string[]; closed: boolean }
interface Account { kind: AccountKind; value: string; holders: Holder[]; users: { memberId: string }[] }
/** Where one person has the value: on their setup, else the manager's record (which counts only while no setup has one), else another company. */
interface Place { kind: AccountKind; key: string; memberId: string; fix: HeldFix; setupId: string | null; company: string | null }

const ORDER: HeldFix[] = ['SETUP', 'RECORD', 'OTHER_COMPANY', 'IT'];
/** Who counts as holding it: works here, and isn't recorded as using it, didn't take it over, and has no open removal. closed:
 * IT's finished removal listed it, before they are marked as left; a return reverses that removal, so it is theirs again. */
const owners = (account: Account, leaving: (memberId: string) => boolean) => account.holders.filter(holder => holder.status !== 'LEFT' && !holder.closed && !holder.sources.includes('HANDED_OVER')
  && !account.users.some(user => user.memberId === holder.memberId) && !leaving(holder.memberId));

/** By kind and key, as keyOf writes it. An older email or number that a newer setup replaced isn't theirs any more (mainKeySql). */
export async function heldByTwo(em: Pick<EntityManager, 'query'>, accounts: Account[], leaving: (memberId: string) => boolean): Promise<Map<string, HeldBy>> {
  const shared = accounts.map(account => ({ account, holders: owners(account, leaving) })).filter(({ holders }) => holders.length > 1), found = new Map<string, HeldBy>();
  if (!shared.length) return found;
  const sql = (kind: AccountKind) => {
    const { setup, recorded } = COLUMNS[kind], key = (column: string) => keySqlOf(kind, column);
    return [
      `SELECT '${kind}' AS kind, ${key(`r."${setup}"`)} AS key, d.id AS "memberId", CASE WHEN r."completedAt" IS NULL THEN 'SETUP' ELSE 'IT' END AS fix, CASE WHEN r."completedAt" IS NULL THEN r.id END AS "setupId", NULL AS company, 0 AS rank, r."createdAt" AS at
        FROM dispatch_members d JOIN it_onboarding_requests r ON r."memberId" = d.id OR (r."memberId" IS NULL AND r."applicationId" = d."applicationId") WHERE d.id = ANY($1) AND r."cancelledAt" IS NULL AND ${key(`r."${setup}"`)} = ${mainKeySql(kind)}`,
      `SELECT '${kind}', ${key(`e."${recorded}"`)}, d.id, 'RECORD', NULL, NULL, 1, e."createdAt" FROM dispatch_members d JOIN existing_member_records e ON e."memberId" = d.id WHERE d.id = ANY($1) AND ${key(`e."${recorded}"`)} = ${mainKeySql(kind)}`,
      `SELECT '${kind}', ${key(`c."${recorded}"`)}, d.id, 'OTHER_COMPANY', NULL, coalesce(m.name, c."companyName", 'another company'), 2, c."createdAt" FROM dispatch_members d JOIN member_company_accounts c ON c."memberId" = d.id LEFT JOIN mcs m ON m.id = c."mcId"
        WHERE d.id = ANY($1) AND c.status <> 'CLOSED' AND c."${recorded}" IS NOT NULL`];
  };
  // One place a person: the first by rank, the latest within it. Then the latest recorded first.
  const places: Place[] = await em.query(`SELECT * FROM (SELECT DISTINCT ON (kind, key, "memberId") * FROM (${[...sql('EMAIL'), ...sql('NUMBER')].join(' UNION ALL ')}) p ORDER BY kind, key, "memberId", rank, at DESC) q ORDER BY at DESC, "memberId"`,
    [[...new Set(shared.flatMap(({ holders }) => holders.map(holder => holder.memberId)))]]);
  for (const { account, holders } of shared) {
    const key = keyOf(account.kind, account.value), theirs = places.filter(place => place.kind === account.kind && place.key === key && holders.some(holder => holder.memberId === place.memberId));
    if (theirs.length < 2) continue;
    const fix = ORDER.find(item => theirs.some(place => place.fix === item))!, here = theirs.filter(place => place.fix === fix);
    found.set(`${account.kind}:${key}`, { count: theirs.length, fix, counted: fix !== 'IT',
      people: here.map(place => ({ memberId: place.memberId, name: holders.find(holder => holder.memberId === place.memberId)!.name, company: place.company, setupId: place.setupId })) });
  }
  return found;
}
