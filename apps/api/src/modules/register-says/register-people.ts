import type { DataSource } from 'typeorm';
import { mcNowSql } from '../dispatch/create-member';
import { keyOf, mainKeySql, type AccountKind } from '../it/account-closures';
import type { OpenWork } from '../it/open-work';
import { ofMc } from './register-companies';

/** Section 99, slices 6 and 7: someone working here, or whom the register names. Never a personal email or phone, a document or their history. */
export interface RegisterPerson {
  memberId: string; name: string; position: 'DISPATCHER' | 'SUPPORT' | 'UPDATER'; /** Where they work now; null for someone who left. companyKey: that company in the register's filter. */ company: string | null; companyKey: string | null;
  status: string; leftOn: string | null; setupId: string | null; removalId: string | null;
  /** The register's row of their main email and number. */ email: string | null; number: string | null; /** What their manager should record: never while their setup is open, or for someone who left. */ missing: AccountKind[];
  /** Slice 8: missing, and IT is making it for their open move. */ coming: AccountKind[];
}
export interface KnownWork { work: Map<string, Pick<OpenWork, 'setupId' | 'removalId' | 'moving'>>; leftOn: Map<string, string> }
export interface PeopleAccount { id: string; kind: AccountKind; value: string; holders: { memberId: string; sources: string[] }[]; users: { memberId: string }[] }

/** Their main one, when it is on the register, else their own, else one at another company, else one they share. */
export function mainOf(memberId: string, kind: AccountKind, mainKey: string | null, theirs: PeopleAccount[]): string | null {
  const rank = (account: PeopleAccount) => { const holder = account.holders.find(one => one.memberId === memberId); return !holder ? 3 : keyOf(kind, account.value) === mainKey ? 0 : holder.sources.every(source => source === 'OTHER_COMPANY') ? 2 : 1; };
  return theirs.filter(account => account.kind === kind).sort((a, b) => rank(a) - rank(b))[0]?.id ?? null;
}
/** A dispatcher needs an email and a number, a support or updater an email. One at another company or shared counts. */
export const missingOf = (person: Pick<RegisterPerson, 'position' | 'status' | 'setupId' | 'email' | 'number'>): AccountKind[] => person.status === 'LEFT' || person.setupId ? []
  : [...(person.email ? [] : ['EMAIL' as const]), ...(person.number || person.position !== 'DISPATCHER' ? [] : ['NUMBER' as const])];

/** Everyone working here, and the ones named. */
export async function readPeople(db: DataSource, named: string[], accounts: PeopleAccount[], { work, leftOn }: KnownWork): Promise<RegisterPerson[]> {
  const rows: { memberId: string; name: string; status: string; position: RegisterPerson['position']; mcId: string | null; mc: string | null; mainEmail: string | null; mainNumber: string | null }[] = await db.query(`SELECT p.*, m.name AS mc FROM (
      SELECT d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS status, CASE WHEN d.position = 'SUPPORT' THEN d."supportType" ELSE d.position END AS position,
        CASE WHEN d.status <> 'LEFT' THEN ${mcNowSql('d')} END AS "mcId", ${mainKeySql('EMAIL')} AS "mainEmail", ${mainKeySql('NUMBER')} AS "mainNumber"
      FROM dispatch_members d WHERE d.status <> 'LEFT' OR d.id = ANY($1)) p
    LEFT JOIN mcs m ON m.id = p."mcId" ORDER BY lower(p.name), p."memberId"`, [named]);
  const theirs = new Map<string, PeopleAccount[]>();
  for (const account of accounts) for (const id of new Set([...account.holders, ...account.users].map(one => one.memberId))) theirs.set(id, [...theirs.get(id) ?? [], account]);
  return rows.map(({ mcId, mc, mainEmail, mainNumber, ...row }) => {
    const company = mcId && mc ? ofMc({ id: mcId, name: mc }) : null, mine = theirs.get(row.memberId) ?? [];
    const person = { ...row, company: company?.name ?? null, companyKey: company?.key ?? null, leftOn: leftOn.get(row.memberId) ?? null, setupId: work.get(row.memberId)?.setupId ?? null, removalId: work.get(row.memberId)?.removalId ?? null,
      email: mainOf(row.memberId, 'EMAIL', mainEmail, mine), number: mainOf(row.memberId, 'NUMBER', mainNumber, mine) };
    const none = missingOf(person), step = { EMAIL: 'NEW_EMAIL', NUMBER: 'NEW_NUMBER' }, coming = none.filter(kind => work.get(row.memberId)?.moving?.includes(step[kind]));
    return { ...person, missing: none.filter(kind => !coming.includes(kind)), coming };
  });
}
