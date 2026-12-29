import { createHash } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { READING_CONNECTION } from '../google/google-sources';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { keptAccounts } from './other-emails';

/**
 * Section 87, slice 2: Confirm it's off on the Accounts register (section 99; Record as closed before). IT checked an account of someone
 * who left in Google or RingCentral and says it is off; nothing changes there. A manager's record, an IT setup or a hand-over is answered by account_closures; an
 * account at another company has its own Closed on the person's page, and the register closes that same record.
 */
type Query = Pick<EntityManager, 'query'>;
export type AccountKind = 'EMAIL' | 'NUMBER';
/** The same value for comparing: an email in lower case, a number by its digits (without a leading US 1). */
export const keyOf = (kind: AccountKind, value: string) => kind === 'EMAIL' ? value.trim().toLowerCase() : phoneKey(value) ?? '';
export const CHANGED = 'This changed meanwhile. Check the row again.';

/** keyOf as SQL, and the columns each kind is recorded in: IT's setups, and the manager's records and accounts at other companies. */
export const keySqlOf = (kind: AccountKind, column: string) => kind === 'EMAIL' ? `lower(trim(${column}))` : phoneSqlOf(column);
export const COLUMNS = { EMAIL: { setup: 'companyEmail', recorded: 'companyEmail' }, NUMBER: { setup: 'assignedRingCentralPhoneNumber', recorded: 'ringCentralNumber' } } as const;
/**
 * The key of someone's (d) main email or number: IT's newest setup, else the manager's record. Another one still on those records
 * that is also on their closed account at another company is that account's, so it closes with it (the register's movedAway).
 */
export function mainKeySql(kind: AccountKind) {
  const { setup, recorded } = COLUMNS[kind], key = (column: string) => keySqlOf(kind, column);
  return `coalesce((SELECT ${key(`z."${setup}"`)} FROM it_onboarding_requests z WHERE z."cancelledAt" IS NULL AND z."${setup}" IS NOT NULL AND (z."memberId" = d.id OR z."applicationId" = d."applicationId")
    ORDER BY z."createdAt" DESC LIMIT 1), (SELECT ${key(`m."${recorded}"`)} FROM existing_member_records m WHERE m."memberId" = d.id))`;
}
/** An open account at another company of someone who left; main: the keys of their main email and number; keptFor: who IT kept its email open for (section 88). */
export interface CompanyRecord { id: string; memberId: string; company: string; email: string | null; number: string | null; mainEmail: string | null; mainNumber: string | null; keptFor: string[] }
interface Person { memberId: string; name: string; status: string; closed: boolean; sources: string[]; removalId: string | null; open: boolean }
interface Account { kind: AccountKind; value: string; state: string; holders: Person[]; users: { memberId: string; name: string }[] }

export async function openCompanyRecords(em: Query): Promise<CompanyRecord[]> {
  const kept = await keptAccounts(em);
  return (await em.query(`SELECT c.id, c."memberId", coalesce(m.name, c."companyName", 'another company') AS company, c."companyEmail" AS email, c."ringCentralNumber" AS number, ${mainKeySql('EMAIL')} AS "mainEmail", ${mainKeySql('NUMBER')} AS "mainNumber"
    FROM member_company_accounts c JOIN dispatch_members d ON d.id = c."memberId" LEFT JOIN mcs m ON m.id = c."mcId" WHERE c.status <> 'CLOSED' AND d.status = 'LEFT' ORDER BY c."createdAt", c.id`) as Omit<CompanyRecord, 'keptFor'>[]).map(record => ({ ...record, keptFor: (kept.get(record.id) ?? []).map(keeper => keeper.name) }));
}
/** Whether a read covers an account, so a compare page keeps showing one that is still on: its Google domain is read, or the number is in the latest read of an MC's account it compares.
 * mainDomain: null unless the main company's key is set too. A stored key that no longer opens isn't seen here; its page says so. */
export interface Coverage { domains: Set<string>; numbers: Set<string> }
export async function readCoverage(em: Query, mainDomain: string | null): Promise<Coverage> {
  const domains: { domain: string | null }[] = await em.query(`SELECT $1::text AS domain FROM google_settings WHERE id = 1 AND "checksOn" AND "lastGoodReadAt" IS NOT NULL
    UNION SELECT c.domain FROM google_connections c WHERE ${READING_CONNECTION} AND c."lastGoodReadAt" IS NOT NULL`, [mainDomain]);
  const numbers: { key: string }[] = await em.query(`SELECT n."numberKey" AS key FROM rc_numbers n WHERE n."usageType" = 'DirectNumber'
    AND EXISTS(SELECT 1 FROM rc_connections c WHERE c.id = n."connectionId" AND c."checksOn" AND c."removedAt" IS NULL AND c."lastGoodReadAt" IS NOT NULL)`);
  return { domains: new Set(domains.flatMap(row => row.domain ? [row.domain.toLowerCase()] : [])), numbers: new Set(numbers.map(row => row.key)) };
}
const covers = (coverage: Coverage, kind: AccountKind, key: string) => kind === 'EMAIL' ? coverage.domains.has(key.slice(key.lastIndexOf('@') + 1)) : coverage.numbers.has(key);

/** The people who left whose account nobody closed: what recording it as closed answers for. Of an account closed already, everyone who left: IT answers again when a read that has ended saw it on since (section 99). */
const leavers = (account: Pick<Account, 'holders' | 'state'>) => account.holders.filter(holder => holder.status === 'LEFT' && (!holder.closed || account.state === 'CLOSED'));
/** Their open accounts at other companies that hold this email or number. */
export const recordsOf = (account: Account, records: CompanyRecord[]) => {
  const people = new Set(leavers(account).map(holder => holder.memberId)), value = keyOf(account.kind, account.value);
  return records.filter(record => { const held = account.kind === 'EMAIL' ? record.email : record.number; return people.has(record.memberId) && !!held && keyOf(account.kind, held) === value; });
};
/** What the dialog named, as one hash: who left holding it, and what each of their accounts at other companies holds. */
export function seenOf(account: Account, records: CompanyRecord[]): string {
  return createHash('sha256').update(JSON.stringify([leavers(account).map(holder => holder.closed ? `${holder.memberId}:closed` : holder.memberId).sort(), recordsOf(account, records).map(record => [record.id, record.email, record.number]).sort()])).digest('hex');
}
/**
 * Closing their accounts at other companies answers for everyone who left holding it, so there is no answer of the register's own to
 * keep (nor its note): only such an account holds it, or a manager's record or setup does that isn't their main one (mainKeySql).
 */
export function onlyElsewhere(account: Account, records: CompanyRecord[]) {
  const key = keyOf(account.kind, account.value), mine = recordsOf(account, records);
  return leavers(account).every(holder => {
    const theirs = mine.find(record => record.memberId === holder.memberId);
    return !!theirs && !holder.sources.includes('HANDED_OVER') && (holder.sources.every(source => source === 'OTHER_COMPANY') || (account.kind === 'EMAIL' ? theirs.mainEmail : theirs.mainNumber) !== key);
  });
}

const list = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
/** Why it can't be confirmed as off now, in the words of the 409; null when it can. The one rule for the button and the save. recordOnly: Close the record (section 99), in its own words. */
export function closeRefusal(account: Account | undefined, records: CompanyRecord[], recordOnly = false): string | null {
  if (!account) return CHANGED;
  const so = recordOnly ? 'so its record can’t be closed.' : 'so it can’t be confirmed as off.';
  const here = account.holders.filter(holder => holder.status !== 'LEFT').map(holder => holder.name);
  if (here.length) return `${list(here)} ${here.length > 1 ? 'hold' : 'holds'} this now, ${so}`;
  const listed = account.holders.find(holder => holder.open && holder.removalId);
  if (listed) return `This is on ${listed.name}’s open removal. Finish it there.`;
  const users = account.users.map(user => user.name);
  if (users.length) return `${list(users)} ${users.length > 1 ? 'use' : 'uses'} this now, ${so}`;
  // Closing the row closes the whole account at another company, so also not from its number's row.
  const kept = recordsOf(account, records).find(record => record.keptFor.length);
  if (kept) return `IT kept ${kept.email} open for ${list(kept.keptFor)}, ${so}`;
  return leavers(account).length ? null : CHANGED;
}
export function checkCloseable(account: Account | undefined, records: CompanyRecord[], seen: string, recordOnly = false): Account {
  const refusal = closeRefusal(account, records, recordOnly) ?? (recordOnly && account && !recordsOf(account, records).length ? CHANGED : null);
  if (refusal || !account) throw new ConflictException(refusal ?? CHANGED);
  if (seenOf(account, records) !== seen) throw new ConflictException(CHANGED);
  return account;
}
/**
 * One email or number the dialog asks IT to check: whether a read covers it, who here has it now (then it stays on), the load board
 * accounts an email still signs in to, and whether its own row becomes Closed too (not when another record still holds it).
 */
export interface ClosingValue { kind: AccountKind; value: string; covered: boolean; here: string[]; seats: string[]; closes: boolean }
export interface Closing { seen: string; note: boolean; values: ClosingValue[]; companies: { name: string; company: string }[] }
/** What the row's Confirm it's off and Close the record windows need; null when the row doesn't offer it. again: also of a row closed already. */
export function closingOf(account: Account, accounts: Map<string, Account>, records: CompanyRecord[], coverage: Coverage, seats: Map<string, string[]>, again = false): Closing | null {
  if (!(account.state === 'LEFT_OPEN' || (again && account.state === 'CLOSED')) || closeRefusal(account, records)) return null;
  // The row itself is known by its key: the register passes a copy of the account, not the one in the map.
  const values = new Map<string, ClosingValue>(), mine = recordsOf(account, records), own = `${account.kind}:${keyOf(account.kind, account.value)}`;
  const add = (kind: AccountKind, value: string | null) => {
    const key = value ? keyOf(kind, value) : '', id = `${kind}:${key}`;
    if (!key || values.has(id)) return;
    const row = accounts.get(id);
    values.set(id, { kind, value: value!, covered: covers(coverage, kind, key), seats: kind === 'EMAIL' ? seats.get(key) ?? [] : [],
      closes: id === own || (row?.state === 'LEFT_OPEN' && !closeRefusal(row, records) && onlyElsewhere(row, records) && recordsOf(row, records).every(record => mine.includes(record))),
      here: [...new Set([...row?.holders.filter(holder => holder.status !== 'LEFT') ?? [], ...row?.users ?? []].map(person => person.name))] });
  };
  add(account.kind, account.value);
  for (const record of mine) { add('EMAIL', record.email); add('NUMBER', record.number); }
  return { seen: seenOf(account, records), note: !onlyElsewhere(account, records), values: [...values.values()], companies: mine.map(record => ({ name: account.holders.find(holder => holder.memberId === record.memberId)!.name, company: record.company })) };
}

/** A leaver's closed accounts at other companies, latest first: the register lists one when nothing else says more about the value. */
export interface ClosedRecord { memberId: string; name: string; leftAt: Date | null; email: string | null; number: string | null; by: string | null; on: string | null }
export async function closedCompanyRecords(em: Query): Promise<ClosedRecord[]> {
  return em.query(`SELECT d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d."leftAt", c."companyEmail" AS email, c."ringCentralNumber" AS number, u."firstName" || ' ' || u."lastName" AS by,
    to_char(c."closedAt" AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS on FROM member_company_accounts c JOIN dispatch_members d ON d.id = c."memberId" LEFT JOIN users u ON u.id = c."closedBy"
    WHERE c.status = 'CLOSED' AND d.status = 'LEFT' ORDER BY c."closedAt" DESC NULLS LAST, c.id`);
}

/** Recording an account as closed or as a company mailbox at the same time: one after the other. */
export const lockAnswer = (em: Query, kind: AccountKind, key: string) => em.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 87))`, [`${kind}:${key}`]);
/** Its history (list_events, ACCOUNT_CLOSED): who and when, and whether an email or a number; never the address or the note. */
const closureEvent = (em: Query, id: string, actorId: string, event: 'CREATED' | 'UPDATED' | 'REMOVED', kind: AccountKind) =>
  em.query(`INSERT INTO list_events (list, "itemId", "actorId", event, metadata) VALUES ('ACCOUNT_CLOSED', $1, $2, $3, $4)`, [id, actorId, event, JSON.stringify({ kind })]);
/** Recorded again, the note (empty clears it), who and when are replaced. */
export async function saveClosure(em: Query, actorId: string, kind: AccountKind, key: string, note: string | null) {
  const [row] = await em.query(`INSERT INTO account_closures (kind, "valueKey", note, "checkedBy") VALUES ($1, $2, $3, $4) ON CONFLICT (kind, "valueKey")
    DO UPDATE SET note = EXCLUDED.note, "checkedBy" = EXCLUDED."checkedBy", "checkedAt" = now(), version = account_closures.version + 1 RETURNING id, version`, [kind, key, note, actorId]) as { id: string; version: number }[];
  await closureEvent(em, row.id, actorId, row.version > 1 ? 'UPDATED' : 'CREATED', kind);
}
/** Takes an answer back: by id and version (It isn't off), or by value (a company mailbox replaces it). False when it isn't that one any more. */
export async function removeClosure(em: Query, actorId: string, which: { id: string; version: number } | { kind: AccountKind; key: string }): Promise<boolean> {
  const [rows] = await ('id' in which ? em.query(`DELETE FROM account_closures WHERE id = $1 AND version = $2 RETURNING id, kind`, [which.id, which.version])
    : em.query(`DELETE FROM account_closures WHERE kind = $1 AND "valueKey" = $2 RETURNING id, kind`, [which.kind, which.key])) as [{ id: string; kind: AccountKind }[], number];
  if (rows[0]) await closureEvent(em, rows[0].id, actorId, 'REMOVED', rows[0].kind);
  return !!rows[0];
}
/** Keeping records deleted someone: an answer no remaining record names goes too, since it holds their email or number. */
export async function forgetUnnamedClosures(em: Query) {
  const named = (kind: AccountKind) => {
    const key = (column: string) => keySqlOf(kind, column), { setup, recorded } = COLUMNS[kind], shared = kind === 'EMAIL' ? 'EMAIL' : 'RINGCENTRAL';
    return [`SELECT ${key(`"${recorded}"`)} AS key FROM existing_member_records`, `SELECT ${key(`"${setup}"`)} FROM it_onboarding_requests`, `SELECT ${key(`"${recorded}"`)} FROM member_company_accounts`, `SELECT ${key('value')} FROM member_shared_accounts WHERE kind = '${shared}'`].join(' UNION ALL ');
  };
  for (const kind of ['EMAIL', 'NUMBER'] as const) await em.query(`DELETE FROM account_closures c WHERE c.kind = '${kind}' AND NOT EXISTS(SELECT 1 FROM (${named(kind)}) n WHERE n.key = c."valueKey")`);
}
