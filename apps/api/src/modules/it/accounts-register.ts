import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { canOpenMemberPage, Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role, type User } from '../users/user.entity';
import { leftDays, openItWork, openMoveSql, openSetupSql, type OpenWork } from './open-work';
import { lastDaySql } from '../dispatch/create-member';
import { latest, type Aside } from './last-read';
import { keptAccounts, type EmailKeeper } from './other-emails';
import { phoneSqlOf } from '../onboarding/already-here';
import { NoSsn } from '../safety/pii';
import { closeCompanyAccount } from '../company-accounts/accounts';
import { CompanyAccount } from '../company-accounts/company-accounts.entity';
import { DispatchMember } from '../dispatch/dispatch.entity';
import { CHANGED, checkCloseable, closedCompanyRecords, closingOf, keyOf, lockAnswer, mainKeySql, onlyElsewhere, openCompanyRecords, readCoverage, recordsOf, removeClosure, saveClosure, type AccountKind, type CompanyRecord } from './account-closures';
import { heldByTwo } from './held-by-two';
import { billingOf, changeSeatCount, seatCountSql, seatsUsedSql } from '../load-boards/seats';

/** Section 67 part 2: IT and administrators only, since the register lists load board sign-ins (sometimes a personal email). */
const IT_ROLES = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];
type Kind = AccountKind;

export class MailboxDto {
  @IsIn(['EMAIL', 'NUMBER']) kind!: Kind;
  @IsString() @MaxLength(200) value!: string;
  @IsOptional() @IsString() @MaxLength(200) @NoSsn() note?: string;
}
/** seen: the hash the row was shown with, so an answer never covers someone or something the dialog didn't name. */
export class ClosureDto {
  @IsIn(['EMAIL', 'NUMBER']) kind!: Kind;
  @IsString() @MaxLength(254) value!: string;
  @Matches(/^[0-9a-f]{64}$/) seen!: string;
  @IsOptional() @IsString() @MaxLength(200) @NoSsn() note?: string;
  /** Close the record: only the account at another company, which the reads say is off. An older web sends nothing: Confirm it's off. */
  @IsOptional() @IsBoolean() recordOnly?: boolean;
}
export class NotClosedDto { @IsInt() @Min(1) version!: number }
const SEAT_RANGE = 'The number of seats must be between 0 and 1,000.';
/** The number of seats of a DAT account (section 86); the column and route keep their first name, paidSeats. */
export class PaidSeatsDto {
  @IsUUID() accountId!: string;
  @IsInt() @Min(1) version!: number;
  @ValidateIf((_, value) => value !== null) @IsInt({ message: SEAT_RANGE }) @Min(0, { message: SEAT_RANGE }) @Max(1000, { message: SEAT_RANGE }) paidSeats!: number | null;
}

interface Board { id: string; provider: 'DAT' | 'TRUCKSTOP'; name: string; placeholder: boolean; paidSeats: number | null; version: number; company: string | null; archived: boolean; used: number }
interface Source { kind: Kind; key: string; value: string; memberId: string; name: string; status: string; leftAt: Date | null; source: string; answeredAt: Date | null; setupAt: Date | null; removalId: string | null; accountId: string | null }
export type RegisterState = 'IN_USE' | 'LEFT_OPEN' | 'NO_OWNER' | 'MAILBOX' | 'CLOSED';
/**
 * Why a row is flagged or closed (section 87); the page only words it. ON_REMOVAL: an open removal lists it. NOT_ON_REMOVAL: their
 * open removal doesn't. MISSED_BY_REMOVAL: the finished one didn't. NO_REMOVAL. USED_HERE: a leaver's, and someone here uses it too.
 * NO_OWNER. CLOSED_BY_REMOVAL: a finished removal lists it. CHECKED: IT recorded it as closed here. CLOSED_ELSEWHERE: their account
 * at another company is recorded as closed. Section 88, an email at another company: KEPT_FOR, IT kept it open on purpose for
 * keptFor, who still need it (never flagged); KEPT_OPEN, IT kept it open and nobody here needs it now.
 */
export type RegisterReason = 'ON_REMOVAL' | 'NOT_ON_REMOVAL' | 'MISSED_BY_REMOVAL' | 'NO_REMOVAL' | 'USED_HERE' | 'NO_OWNER' | 'CLOSED_BY_REMOVAL' | 'CHECKED' | 'CLOSED_ELSEWHERE' | 'KEPT_FOR' | 'KEPT_OPEN';
/** removalId: the open removal to go to. On a holder, the open removal of theirs that lists this account. */
interface Flag { reason: RegisterReason | null; removalId: string | null }
/** open: a leaver's account nobody has closed or answered for. */
interface Holder { memberId: string; removalId: string | null; open: boolean; /** IT kept it open on their finished removal. */ kept?: boolean }
/** The open removal that lists this account, for someone who left. While there is one, it can't be recorded as a company mailbox: that would hide an account still on. */
const listingRemoval = (account: { holders: Holder[] }) => account.holders.find(holder => holder.open && holder.removalId)?.removalId ?? null;
/** When two people who left held it, the row follows the one whose open removal lists it. */
export function flagOf(account: { state: RegisterState; holders: Holder[]; users: unknown[]; closure?: unknown; keptFor?: unknown[] }, work: Map<string, Pick<OpenWork, 'removalId' | 'removed'>>): Flag {
  if (account.state === 'NO_OWNER') return { reason: 'NO_OWNER', removalId: null };
  if (account.state === 'CLOSED') return { reason: account.closure ? 'CHECKED' : 'CLOSED_BY_REMOVAL', removalId: null };
  if (account.state === 'IN_USE' && account.keptFor?.length) return { reason: 'KEPT_FOR', removalId: null };
  if (account.state !== 'LEFT_OPEN') return { reason: null, removalId: null };
  const open = account.holders.filter(holder => holder.open), listed = listingRemoval(account);
  if (account.users.length) return { reason: 'USED_HERE', removalId: listed };
  if (listed) return { reason: 'ON_REMOVAL', removalId: listed };
  const theirs = open.map(holder => work.get(holder.memberId)), removalId = theirs.find(entry => entry?.removalId)?.removalId ?? null;
  return removalId ? { reason: 'NOT_ON_REMOVAL', removalId } : { reason: open.some(holder => holder.kept) ? 'KEPT_OPEN' : theirs.some(entry => entry?.removed) ? 'MISSED_BY_REMOVAL' : 'NO_REMOVAL', removalId: null };
}
/**
 * What the reader may do on the register and its compare pages. The emergency administrator reads and changes nothing (the guard
 * refuses their writes). A dispatcher's page is for administrators (section 84): IT asks their manager.
 */
export const registerAccess = (user: Pick<User, 'role' | 'emergency'>) => ({ canChange: !user.emergency, canOpenMember: canOpenMemberPage(user) && !user.emergency });
/** When someone was marked as left, as SQL: the day alone can't say whether a mailbox was recorded before or after it. */
const LEFT_WHEN = `SELECT "memberId", max("createdAt") AS at FROM dispatch_events WHERE event = 'MEMBER_LEFT' GROUP BY 1`;
/** Whether IT recorded this email or number as the company's own after this person left: one recorded earlier says nothing about them. */
export async function mailboxAnswers(db: DataSource | EntityManager, kind: Kind, key: string, memberId: string) {
  return !!(await db.query(`SELECT 1 FROM company_mailboxes b JOIN dispatch_members d ON d.id = $3 AND d.status = 'LEFT' LEFT JOIN (${LEFT_WHEN}) w ON w."memberId" = d.id
    WHERE b.kind = $1 AND b."valueKey" = $2 AND coalesce(w.at, d."leftAt", b."createdAt") <= b."createdAt"`, [kind, key, memberId])).length;
}
/** A company mailbox's history (list_events, COMPANY_MAILBOX): who and when, and whether an email or a number; never the address. */
function mailboxEvent(em: EntityManager, id: string, actorId: string, event: 'CREATED' | 'REMOVED', kind: Kind) {
  return em.query(`INSERT INTO list_events (list, "itemId", "actorId", event, metadata) VALUES ('COMPANY_MAILBOX', $1, $2, $3, $4)`, [id, actorId, event, JSON.stringify({ kind })]);
}

@Injectable()
export class AccountsRegisterService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}
  /**
   * Every company email and RingCentral number with who holds it, read live from what is recorded: a manager's record, IT's
   * setups, accounts at other companies and hand-overs (holders), and shared use (users). A value nobody here holds that is
   * still open for someone who left, or used with no owner, is flagged unless IT recorded it as a company mailbox, or as closed (section 87).
   */
  async register(db: Pick<EntityManager, 'query'> = this.db) {
    const key = (expr: string, kind: Kind) => kind === 'EMAIL' ? `lower(trim(${expr}))` : phoneSqlOf(expr);
    const part = (kind: Kind, column: string, from: string, source: string, { accountId = 'NULL::uuid', closedAt = '', setupAt = 'NULL::timestamptz' } = {}) =>
      `SELECT '${kind}' AS kind, ${key(column, kind)} AS key, ${column} AS value, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS status, d."leftAt" AS "leftAt", '${source}' AS source, ${closedAt || listed(column, kind, 'FINISHED')} AS "answeredAt", ${setupAt} AS "setupAt",
        CASE WHEN d.status = 'LEFT' THEN ${listed(column, kind, 'OPEN')} END AS "removalId", ${accountId} AS "accountId" ${from} AND ${column} IS NOT NULL`;
    // IT's removal of this person (not cancelled or reversed): whether any (ANY), when the last finished one (FINISHED), or which open one (OPEN) lists this email or
    // number: their main accounts, accounts at other companies, or a shared one. A finished removal closes only what it listed, so an
    // account it never named (an older number, a different email on the manager's record, one recorded since) still shows as open.
    const listed = (column: string, kind: Kind, which: 'FINISHED' | 'ANY' | 'OPEN') => {
      const [field, shared] = kind === 'EMAIL' ? ['companyEmail', 'EMAIL'] : ['ringCentralNumber', 'RINGCENTRAL'];
      return `${{ OPEN: '(SELECT rm.id', FINISHED: '(SELECT max(rm."completedAt")', ANY: 'EXISTS(SELECT 1' }[which]} FROM it_removal_requests rm WHERE rm."memberId" = d.id AND rm."reversedAt" IS NULL AND rm."cancelledAt" IS NULL${{ FINISHED: ' AND rm."completedAt" IS NOT NULL', ANY: '', OPEN: ' AND rm."completedAt" IS NULL' }[which]} AND ${key(column, kind)} IN (
        SELECT ${key(`rm.profile->>'${field}'`, kind)} UNION ALL SELECT ${key(`o->>'${field}'`, kind)} FROM jsonb_array_elements(coalesce(rm.profile->'companyAccounts', '[]'::jsonb)) o
        UNION ALL SELECT ${key("v->>'value'", kind)} FROM jsonb_array_elements(coalesce(rm.profile#>'{shared,uses}', '[]'::jsonb) || coalesce(rm.profile#>'{shared,usedBy}', '[]'::jsonb)) v WHERE v->>'kind' = '${shared}')${which === 'OPEN' ? ' LIMIT 1' : ''})`;
    };
    // Moves made before Dec 22, 2026 left the closed email and number on the manager's record and earlier setups. One that is on
    // their closed account at another company and isn't their main one now (IT's newest setup, else the record) is that account's.
    const movedAway = (column: string, kind: Kind) => {
      const recorded = kind === 'EMAIL' ? 'companyEmail' : 'ringCentralNumber';
      return `(EXISTS(SELECT 1 FROM member_company_accounts c WHERE c."memberId" = d.id AND c.status = 'CLOSED' AND ${key(`c."${recorded}"`, kind)} = ${key(column, kind)})
        AND ${key(column, kind)} IS DISTINCT FROM ${mainKeySql(kind)})`;
    };
    const record = (column: string, kind: Kind) => part(kind, column, `FROM existing_member_records e JOIN dispatch_members d ON d.id = e."memberId" WHERE NOT ${movedAway(column, kind)}`, 'RECORD');
    // A setup their leaving cancelled still counts while a removal lists what IT recorded on it.
    const setup = (column: string, kind: Kind) => part(kind, column, `FROM it_onboarding_requests r JOIN dispatch_members d ON d.id = r."memberId" OR (r."memberId" IS NULL AND d."applicationId" = r."applicationId")
      WHERE (r."cancelledAt" IS NULL OR ${listed(column, kind, 'ANY')}) AND NOT ${movedAway(column, kind)}`, 'IT', { setupAt: 'r."completedAt"' });
    const elsewhere = (column: string, kind: Kind) => part(kind, column, `FROM member_company_accounts x JOIN dispatch_members d ON d.id = x."memberId" WHERE x.status <> 'CLOSED'`, 'OTHER_COMPANY', { accountId: 'x.id' });
    // Section 88: a closed one is listed only for someone who left (someone who changed company never holds it), and below only
    // while nobody here holds or uses the value.
    const closedThere = (column: string, kind: Kind) => part(kind, column, `FROM member_company_accounts x JOIN dispatch_members d ON d.id = x."memberId" WHERE x.status = 'CLOSED' AND d.status = 'LEFT'`, 'CLOSED_THERE', { closedAt: 'x."closedAt"' });
    // One handed over to someone who has left since is still theirs to close: the first owner's removal kept it open for them. Only
    // one that ended with this leaving: after a return, an earlier one was closed by the removal of that time.
    const handed = (kind: Kind) => part(kind, 's.value', `FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId" WHERE s.kind = '${kind === 'EMAIL' ? 'EMAIL' : 'RINGCENTRAL'}' AND s."handedOverAt" IS NOT NULL
      AND (s."endedAt" IS NULL OR (s."endedHow" = 'LEFT' AND d.status = 'LEFT' AND NOT EXISTS(SELECT 1 FROM member_returns b WHERE b."memberId" = d.id AND b."createdAt" >= s."endedAt")))`, 'HANDED_OVER');
    const sources: Source[] = await db.query([
      record('e."companyEmail"', 'EMAIL'), record('e."ringCentralNumber"', 'NUMBER'), setup('r."companyEmail"', 'EMAIL'), setup('r."assignedRingCentralPhoneNumber"', 'NUMBER'),
      elsewhere('x."companyEmail"', 'EMAIL'), elsewhere('x."ringCentralNumber"', 'NUMBER'), handed('EMAIL'), handed('NUMBER'),
      closedThere('x."companyEmail"', 'EMAIL'), closedThere('x."ringCentralNumber"', 'NUMBER'),
    ].join(' UNION ALL '));
    const uses: { kind: Kind; key: string; value: string; memberId: string; name: string }[] = await db.query(`SELECT CASE s.kind WHEN 'EMAIL' THEN 'EMAIL' ELSE 'NUMBER' END AS kind, CASE s.kind WHEN 'EMAIL' THEN lower(trim(s.value)) ELSE ${phoneSqlOf('s.value')} END AS key,
      s.value, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId"
      WHERE s."endedAt" IS NULL AND s."handedOverAt" IS NULL AND d.status <> 'LEFT'`);
    const kept = await keptAccounts(db);
    const mailboxes: { id: string; kind: Kind; valueKey: string; note: string | null; createdAt: Date }[] = await db.query(`SELECT id, kind, "valueKey", note, "createdAt" FROM company_mailboxes`);
    const closures: { id: string; kind: Kind; valueKey: string; note: string | null; createdAt: Date; version: number; by: string | null; on: string }[] = await db.query(`SELECT c.id, c.kind, c."valueKey", c.note, c."checkedAt" AS "createdAt", c.version,
      u."firstName" || ' ' || u."lastName" AS by, to_char(c."checkedAt" AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS on FROM account_closures c LEFT JOIN users u ON u.id = c."checkedBy"`);
    const leftWhen = new Map((await db.query(LEFT_WHEN) as { memberId: string; at: Date }[]).map(entry => [entry.memberId, entry.at]));
    const leftSince = (holder: { memberId: string; leftAt: Date | null }, recorded: Date) => (leftWhen.get(holder.memberId) ?? holder.leftAt ?? recorded) > recorded;
    const rows = new Map<string, { kind: Kind; key: string; value: string; holders: Map<string, { memberId: string; name: string; status: string; leftAt: Date | null; sources: Set<string>; closed: boolean; answeredAt: Date | null; setupAt: Date | null; closedAccount: boolean; removalId: string | null; openThere: boolean; kept: boolean; needed: boolean }>;
      users: { memberId: string; name: string }[]; keptFor: EmailKeeper[] }>();
    const row = (kind: Kind, key: string, value: string) => {
      const id = `${kind}:${key}`;
      if (!rows.has(id)) rows.set(id, { kind, key, value, holders: new Map(), users: [], keptFor: [] });
      return rows.get(id)!;
    };
    const hold = (source: Source) => {
      let closed = !!source.answeredAt || source.source === 'CLOSED_THERE';
      const account = row(source.kind, source.key, source.value), holders = account.holders;
      // An email IT kept open on purpose isn't closed by the removal that lists it.
      const keepers = source.kind === 'EMAIL' && source.accountId ? kept.get(source.accountId) : undefined;
      if (keepers) { closed = false; account.keptFor.push(...keepers.filter(keeper => !account.keptFor.some(item => item.id === keeper.id))); }
      const holder = holders.get(source.memberId) ?? { memberId: source.memberId, name: source.name, status: source.status, leftAt: source.leftAt, sources: new Set<string>(), closed: true, answeredAt: null, setupAt: null, closedAccount: true, removalId: null, openThere: false, kept: false, needed: false };
      holder.sources.add(source.source === 'CLOSED_THERE' ? 'OTHER_COMPANY' : source.source); holder.closed &&= closed; holder.answeredAt = latest([holder.answeredAt, source.answeredAt]); holder.setupAt = latest([holder.setupAt, source.setupAt]); holder.closedAccount &&= source.source === 'CLOSED_THERE'; holder.removalId ??= source.removalId; holder.openThere ||= source.source === 'OTHER_COMPANY';
      if (keepers) { holder.kept = true; holder.needed = keepers.length > 0; }
      holders.set(source.memberId, holder);
    };
    for (const source of sources) if (source.key && source.source !== 'CLOSED_THERE') hold(source);
    for (const use of uses) if (use.key) row(use.kind, use.key, use.value).users.push({ memberId: use.memberId, name: use.name });
    for (const source of sources) {
      if (!source.key || source.source !== 'CLOSED_THERE') continue;
      const known = rows.get(`${source.kind}:${source.key}`);
      if (known && (known.users.length || [...known.holders.values()].some(holder => holder.status !== 'LEFT'))) continue;
      hold(source);
    }
    // Every mailbox is listed, also one no record names, so it can be seen and removed.
    for (const box of mailboxes) row(box.kind, box.valueKey, box.valueKey);
    const { found: aside, waiting } = await this.asides(db, [...rows.values()].map(account => ({ ...account, holders: [...account.holders.values()], mailbox: mailboxes.some(box => box.kind === account.kind && box.valueKey === account.key) })));
    const accounts = [...rows.values()].map(account => {
      const holders = [...account.holders.values()];
      const owners = holders.filter(holder => holder.status !== 'LEFT');
      const leftOpen = holders.filter(holder => holder.status === 'LEFT' && !holder.closed && !holder.needed);
      const mine = (item: { kind: Kind; valueKey: string }) => item.kind === account.kind && item.valueKey === account.key;
      // One answer per account: saving one removes the other. An older API doesn't, so the newer one counts.
      const box = mailboxes.find(mine) ?? null, closed = closures.find(mine) ?? null;
      const mailbox = box && closed && closed.createdAt > box.createdAt ? null : box, closure = mailbox ? null : closed;
      // Someone working here comes first. An answer (a company mailbox, or checked as closed) counts for a leaver's open account only
      // when IT recorded it after they left: one recorded earlier says nothing about someone who held it since. An open removal that
      // lists the account comes before either answer, also when it began to list it later: IT finishes it there. An account at another company is closed on its own record, so opening that again on the person's page shows here too.
      const answered = (holder: { memberId: string; leftAt: Date | null; openThere: boolean; removalId: string | null }) => !holder.removalId && (mailbox ? !leftSince(holder, mailbox.createdAt) : !!closure && !holder.openThere && !leftSince(holder, closure.createdAt));
      const unanswered = leftOpen.filter(holder => !answered(holder));
      // Section 99: a removal or a closed account at another company answered for it, and IT confirmed it again after that.
      const gone = holders.filter(holder => holder.status === 'LEFT'), confirmedFor = (holder: { memberId: string; leftAt: Date | null }) => !!closure && !leftSince(holder, closure.createdAt);
      const again = !!closure && !leftOpen.length && gone.length > 0 && gone.every(holder => confirmedFor(holder) && (!holder.answeredAt || closure.createdAt > holder.answeredAt));
      // Kept open on purpose for someone here who still needs it: in use, never flagged (section 88).
      const state: RegisterState = owners.length ? 'IN_USE' : unanswered.length ? 'LEFT_OPEN'
        : mailbox ? 'MAILBOX' : account.keptFor.length ? 'IN_USE' : account.users.length ? 'NO_OWNER' : 'CLOSED';
      return { kind: account.kind, value: account.value, state, aside: aside.get(`${account.kind}:${account.key}`) ?? null, keptFor: owners.length ? [] : account.keptFor.map(({ id, name }) => ({ memberId: id, name })),
        closure: state === 'CLOSED' && closure && (leftOpen.length || again) ? { id: closure.id, version: closure.version, note: closure.note, by: closure.by, on: closure.on } : null,
        // Where the row goes when it is no longer a company mailbox; null: it leaves the register, because no record names it.
        without: !mailbox ? undefined : owners.length ? 'IN_USE' as const : leftOpen.length ? 'LEFT_OPEN' as const : account.keptFor.length ? 'IN_USE' as const : account.users.length ? 'NO_OWNER' as const : holders.length ? 'CLOSED' as const : null,
        mailbox: mailbox ? { id: mailbox.id, note: mailbox.note,
        // Recorded after everyone who held it left, closed or not (mailboxAnswers' rule).
        answers: !holders.some(holder => holder.status === 'LEFT' && leftSince(holder, mailbox.createdAt)) } : null,
        holders: holders.map(holder => ({ memberId: holder.memberId, name: holder.name, status: holder.status, sources: [...holder.sources].sort(), closed: holder.closed,
          // Theirs only by a closed account at another company: the value may be someone else's by now (the two compares ask Google and RingCentral).
          closedAccount: holder.closedAccount, removalId: holder.removalId, open: unanswered.includes(holder), kept: holder.kept,
          // Section 99 (lastRead): when they were marked as left, when IT last answered for it (a finished removal, a closed account, or this row's own answer), and when a setup that lists it was last finished.
          leftWhen: leftWhen.get(holder.memberId) ?? holder.leftAt, answeredAt: latest([holder.answeredAt, leftOpen.includes(holder) ? answered(holder) ? (mailbox ?? closure)?.createdAt : null : holder.status === 'LEFT' && holder.closed && confirmedFor(holder) ? closure!.createdAt : null]), setupAt: holder.setupAt })),
        users: account.users };
    }).sort((a, b) => a.kind.localeCompare(b.kind) || a.value.localeCompare(b.value));
    // Load board accounts: used is counted by sign-in (people sharing one count once). Truckstop bills per seat, so it has no
    // number of seats and is never over (section 86).
    const boards = (await db.query(`SELECT a.id, a.provider, a.name, a.placeholder, ${seatCountSql()} AS "paidSeats", a.version, coalesce(m.name, a."companyName") AS company, a."archivedAt" IS NOT NULL AS archived,
      ${seatsUsedSql()} AS used FROM load_board_accounts a LEFT JOIN mcs m ON m.id = a."mcId"
      WHERE a."archivedAt" IS NULL OR EXISTS(SELECT 1 FROM member_load_board_seats s WHERE s."accountId" = a.id AND s.status <> 'ENDED') ORDER BY a.provider, lower(a.name)`) as Board[]).map(board => ({ ...board, billing: billingOf(board.provider) }));
    const seats: { id: string; accountId: string; signInEmail: string | null; memberId: string; name: string; memberStatus: string }[] = await db.query(`SELECT s.id, s."accountId", s."signInEmail", s.status, s."startedAt", d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS "memberStatus"
      FROM member_load_board_seats s JOIN dispatch_members d ON d.id = s."memberId" WHERE s.status <> 'ENDED' ORDER BY lower(d."firstName"), lower(d."lastName")`);
    const counts = { leftOpen: accounts.filter(a => a.state === 'LEFT_OPEN').length, noOwner: accounts.filter(a => a.state === 'NO_OWNER').length,
      overPaid: boards.filter(b => b.paidSeats !== null && b.used > b.paidSeats).length,
      seatsLeft: seats.filter(s => s.memberStatus === 'LEFT').length };
    return { accounts, boards, seats, counts, waiting };
  }
  /**
   * Slice 8: the accounts of people working here that aren't theirs to use now (Aside). Everyone here who holds one must be done with
   * it, and nobody here uses it; a company mailbox, one kept open for someone, and one a leaver's open removal lists stay as they are.
   * Replaced: on their own records only (never at another company, or handed over), with another main one, and no setup or move open.
   * waiting: not asked about only because someone who holds it has a setup or move open, so what was said of it before is judged after that.
   */
  private async asides(db: Pick<EntityManager, 'query'>, accounts: { kind: Kind; key: string; mailbox: boolean; users: unknown[]; keptFor: unknown[]; holders: { memberId: string; name: string; status: string; closed: boolean; sources: Set<string>; removalId: string | null }[] }[]) {
    const found = new Map<string, Aside>(), waiting = new Set<string>(), here = (account: (typeof accounts)[number]) => account.holders.filter(holder => holder.status !== 'LEFT');
    const own = (holder: { sources: Set<string> }) => [...holder.sources].every(source => source === 'RECORD' || source === 'IT');
    const asked = accounts.filter(account => !account.mailbox && !account.users.length && !account.keptFor.length && here(account).length > 0 && here(account).every(holder => holder.closed || own(holder)) && !account.holders.some(holder => holder.status === 'LEFT' && holder.removalId));
    // Only who may have one: listed by a finished removal, or with two or more of a kind on their own records.
    const kinds = new Map<string, number>();
    for (const account of accounts) for (const holder of here(account)) kinds.set(`${account.kind}:${holder.memberId}`, (kinds.get(`${account.kind}:${holder.memberId}`) ?? 0) + 1);
    const maybe = asked.filter(account => here(account).every(holder => holder.closed || kinds.get(`${account.kind}:${holder.memberId}`)! > 1));
    if (!maybe.length) return { found, waiting };
    const people = new Map((await db.query(`SELECT d.id, ${mainKeySql('EMAIL')} AS "EMAIL", ${mainKeySql('NUMBER')} AS "NUMBER", ${lastDaySql('d')},
      EXISTS(SELECT 1 FROM it_onboarding_requests r WHERE ${openSetupSql('d')}) OR EXISTS(SELECT 1 FROM it_account_requests q WHERE ${openMoveSql('d')}) AS busy
      FROM dispatch_members d WHERE d.id = ANY($1)`, [[...new Set(maybe.flatMap(account => here(account).map(holder => holder.memberId)))]]) as { id: string; EMAIL: string | null; NUMBER: string | null; lastDay: string | null; busy: boolean }[]).map(person => [person.id, person]));
    for (const account of maybe) {
      const working = here(account), off = account.holders.every(holder => holder.closed), of = (holder: { memberId: string }) => people.get(holder.memberId)!;
      const replaced = (holder: (typeof working)[number]) => !holder.closed && !!of(holder)[account.kind] && of(holder)[account.kind] !== account.key && !of(holder).busy;
      if (!off && working.some(holder => !holder.closed && of(holder).busy)) waiting.add(`${account.kind}:${account.key}`);
      const theirs = off ? working : working.every(holder => holder.closed || replaced(holder)) ? working.filter(replaced) : [];
      if (theirs.length) found.set(`${account.kind}:${account.key}`, { why: off ? 'TURNED_OFF' : 'REPLACED', people: theirs.map(holder => ({ memberId: holder.memberId, name: holder.name, main: off ? null : of(holder)[account.kind], lastDay: off ? of(holder).lastDay : null })) });
    }
    return { found, waiting };
  }
  /** The register as its page shows it (section 87): why each row is flagged, the open removal to go to, and what the reader may do. again (section 99, for RegisterSaysService only, which takes out what the reader may not see): a closed row answers what confirming it again needs too. shared: open work and last days it has read already. */
  async list(user: User, read?: Awaited<ReturnType<AccountsRegisterService['register']>>, again = false, shared?: { work: Awaited<ReturnType<typeof openItWork>>; leftOn: Awaited<ReturnType<typeof leftDays>> }) {
    const access = registerAccess(user);
    const [{ accounts, seats, boards, counts }, work, leftOn, records, elsewhere, coverage] = await Promise.all([read ?? this.register(), shared?.work ?? openItWork(this.db), shared?.leftOn ?? leftDays(this.db), openCompanyRecords(this.db), closedCompanyRecords(this.db),
      readCoverage(this.db, this.config.get('GOOGLE_SERVICE_ACCOUNT_KEY_BASE64') ? this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN') ?? null : null)]);
    // The load board accounts each email still signs in to (open seats), as the person's page warns before closing one.
    const signsInTo = new Map<string, string[]>();
    for (const seat of seats) { const key = seat.signInEmail?.toLowerCase(), names = signsInTo.get(key ?? '') ?? [], name = boards.find(board => board.id === seat.accountId)?.name; if (key && name && !names.includes(name)) signsInTo.set(key, [...names, name]); }
    // Two people here with the same one on their own records: its own field, since the row stays In use and the compare pages read that.
    const two = await heldByTwo(this.db, accounts, memberId => !!work.get(memberId)?.removalId), idOf = (account: { kind: Kind; value: string }) => `${account.kind}:${keyOf(account.kind, account.value)}`;
    // A leaver's only by a closed account: register() names it for the two compares, and here it is the Closed row below, with who and when.
    const open = accounts.filter(account => account.state !== 'CLOSED' || !account.holders.length || !!account.closure || account.holders.some(holder => !holder.closedAccount));
    const byKey = new Map(open.map(account => [idOf(account), account])), all = new Map(accounts.map(account => [idOf(account), account]));
    // Only for who may record it: it says which numbers RingCentral's read has, which the emergency administrator isn't shown.
    const closing = (account: { kind: Kind; value: string }) => { const row = all.get(idOf(account)); return (access.canChange || again) && row ? closingOf(row, byKey, records, coverage, signsInTo, again) : null; };
    // A leaver's account at another company recorded as closed: listed only here,
    // and only when no other record says anything about the value.
    type Closure = { id: string | null; version: number | null; note: string | null; by: string | null; on: string | null };
    const closedRows = new Map<string, { kind: Kind; value: string; closure: Closure; holders: { memberId: string; name: string; status: string; sources: string[]; closed: boolean; leftOn: string | null }[] }>();
    const closedKeys = new Set<string>();
    for (const record of elsewhere) for (const [kind, value] of [['EMAIL', record.email], ['NUMBER', record.number]] as const) {
      const key = value ? keyOf(kind, value) : '', id = `${kind}:${key}`;
      if (!key) continue;
      closedKeys.add(id);
      if (byKey.has(id)) continue;
      const row = closedRows.get(id) ?? { kind, value: value!, closure: { id: null, version: null, note: null, by: record.by, on: record.on }, holders: [] };
      if (!row.holders.some(holder => holder.memberId === record.memberId)) row.holders.push({ memberId: record.memberId, name: record.name, status: 'LEFT', sources: ['OTHER_COMPANY'], closed: true, leftOn: leftOn.get(record.memberId) ?? null });
      closedRows.set(id, row);
    }
    const listed = open.map(({ without, mailbox, ...account }) => ({ ...account, closure: account.closure as Closure | null, mailbox: mailbox && { ...mailbox, without: without ?? (closedKeys.has(idOf(account)) ? 'CLOSED' as const : null) }, ...flagOf(account, work), heldBy: two.get(idOf(account)) ?? null, closing: closing(account), canRecordMailbox: (account.state === 'LEFT_OPEN' || account.state === 'NO_OWNER') && !listingRemoval(account), holders: account.holders.map(holder => ({ memberId: holder.memberId, name: holder.name, status: holder.status, sources: holder.sources, closed: holder.closed, leftOn: leftOn.get(holder.memberId) ?? null })) }));
    return { boards, counts, ...access,
      accounts: [...listed, ...[...closedRows.values()].map(row => ({ ...row, state: 'CLOSED' as const, reason: 'CLOSED_ELSEWHERE' as const, aside: null, removalId: null, mailbox: null, users: [], heldBy: null, closing: closing(row), canRecordMailbox: false }))]
        .sort((a, b) => a.kind.localeCompare(b.kind) || a.value.localeCompare(b.value)),
      // An open removal shows their seats as they are now, so it lists every seat still open.
      seats: seats.map(seat => ({ ...seat, removalId: seat.memberStatus === 'LEFT' ? work.get(seat.memberId)?.removalId ?? null : null })) };
  }
  /** Records a company email or number as a company mailbox, no person: the register stops flagging it. */
  async addMailbox(user: { id: string }, dto: MailboxDto) {
    const valueKey = keyOf(dto.kind, dto.value);
    if (!valueKey || (dto.kind === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valueKey)) || (dto.kind === 'NUMBER' && !/^\d{7,15}$/.test(valueKey)))
      throw new BadRequestException(dto.kind === 'EMAIL' ? 'Enter a company email.' : 'Enter a RingCentral number.');
    return this.db.transaction(async em => {
      await lockAnswer(em, dto.kind, valueKey);
      // Decided by the rule that offers the button: an open removal that lists it comes first.
      const listed = await this.find(em, dto.kind, valueKey);
      if (listed && listingRemoval(listed)) throw new ConflictException(`This ${dto.kind === 'NUMBER' ? 'number' : 'email'} is on an open removal. Finish it in IT tasks.`);
      await removeClosure(em, user.id, { kind: dto.kind, key: valueKey });
      // One statement whatever happens meanwhile (a second save, or another administrator removing it): recorded already, it keeps
      // what was recorded and takes a new note when one is given, and the page simply shows it saved. Its date moves on: this is
      // IT's answer now, also about someone who left since the first time.
      const [row] = await em.query('INSERT INTO company_mailboxes (kind, "valueKey", note, "createdBy") VALUES ($1, $2, $3, $4) ON CONFLICT (kind, "valueKey") DO UPDATE SET note = coalesce(EXCLUDED.note, company_mailboxes.note), "createdAt" = now() RETURNING id, (xmax <> 0) AS already', [dto.kind, valueKey, dto.note?.trim() || null, user.id]);
      if (row.already) return { id: row.id, already: true };
      await mailboxEvent(em, row.id, user.id, 'CREATED', dto.kind);
      return { id: row.id };
    });
  }
  private async find(em: EntityManager, kind: Kind, key: string) {
    return (await this.register(em)).accounts.find(account => account.kind === kind && keyOf(account.kind, account.value) === key);
  }
  /**
   * IT checked in Google or RingCentral that a leaver's account is off (section 87): nothing changes there. Saved with the rule that
   * offered the button. Their accounts at other companies that hold it are closed on their own records, in the same save.
   * readRefusal: why the last read of Google or RingCentral refuses it (section 99, RegisterSaysService), after every reason of the records' own.
   * Close the record (dto.recordOnly) closes only those records: a read says it is off, so there is no answer of IT's to keep.
   */
  async recordClosed(user: { id: string }, dto: ClosureDto, readRefusal: (mine: CompanyRecord[]) => string | null) {
    const key = keyOf(dto.kind, dto.value);
    return this.db.transaction(async em => {
      await lockAnswer(em, dto.kind, key);
      // The people, then their accounts at other companies: the order every writer takes. Then the row as it is now, decided again.
      const before = await this.find(em, dto.kind, key), records = before ? recordsOf(before, await openCompanyRecords(em)) : [];
      for (const id of (before?.holders ?? []).map(holder => holder.memberId).sort()) await em.getRepository(DispatchMember).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      for (const id of records.map(record => record.id).sort()) await em.getRepository(CompanyAccount).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      const now = await openCompanyRecords(em), account = checkCloseable(await this.find(em, dto.kind, key), now, dto.seen, !!dto.recordOnly);
      const refusal = readRefusal(recordsOf(account, now)); if (refusal) throw new ConflictException(refusal);
      for (const record of recordsOf(account, now)) await closeCompanyAccount(em, user.id, (await em.getRepository(CompanyAccount).findOneBy({ id: record.id }))!);
      if (dto.recordOnly) return { closed: true };
      const [boxes] = await em.query(`DELETE FROM company_mailboxes WHERE kind = $1 AND "valueKey" = $2 RETURNING id`, [dto.kind, key]) as [{ id: string }[], number];
      if (boxes[0]) await mailboxEvent(em, boxes[0].id, user.id, 'REMOVED', dto.kind);
      // Held only at another company: that record is the answer, and there is no note (its own is never touched).
      if (!onlyElsewhere(account, now)) await saveClosure(em, user.id, dto.kind, key, dto.note?.trim() || null);
      return { closed: true };
    });
  }
  /** It isn't off: takes back the answer the row showed, never one recorded again since. */
  async notClosed(user: { id: string }, id: string, dto: NotClosedDto) {
    return this.db.transaction(async em => {
      if (!await removeClosure(em, user.id, { id, version: dto.version })) throw new ConflictException(CHANGED);
      return { removed: true };
    });
  }
  async removeMailbox(user: { id: string }, id: string) {
    return this.db.transaction(async em => {
      // DELETE … RETURNING, so two removals at once record it once and the second answers 404.
      const [rows] = await em.query(`DELETE FROM company_mailboxes WHERE id = $1 RETURNING id, kind`, [id]) as [{ id: string; kind: Kind }[], number];
      if (!rows[0]) throw new NotFoundException();
      await mailboxEvent(em, rows[0].id, user.id, 'REMOVED', rows[0].kind);
      return { removed: true };
    });
  }
  /** A DAT account's number of seats, typed by IT from the invoice; never prices. */
  async paidSeats(user: { id: string }, dto: PaidSeatsDto) {
    return this.db.transaction(async em => {
      const [account] = await em.query(`SELECT id, version, provider, placeholder, "paidSeats" FROM load_board_accounts WHERE id = $1 FOR UPDATE`, [dto.accountId]);
      if (!account || account.placeholder) throw new NotFoundException();
      if (billingOf(account.provider) === 'PER_SEAT') throw new BadRequestException('Truckstop bills per seat: there is no number of seats to record.');
      // The same version rule as editing it in Lists, so two saves at once never overwrite each other.
      if (account.version !== dto.version) throw new ConflictException('This load board account changed meanwhile. Reload and try again.');
      if (account.paidSeats === dto.paidSeats) return { id: account.id, paidSeats: account.paidSeats, version: account.version };
      return changeSeatCount(em, account, dto.paidSeats, user.id);
    });
  }

}

@Controller('accounts-register')
export class AccountsRegisterController {
  constructor(private readonly register: AccountsRegisterService) {}
  @Roles(...IT_ROLES) @Get() list(@Req() req: AuthRequest) { return this.register.list(req.currentUser); }
  @Roles(...IT_ROLES) @Post('mailboxes') add(@Req() req: AuthRequest, @Body() dto: MailboxDto) { return this.register.addMailbox(req.currentUser, dto); }
  @Roles(...IT_ROLES) @Post('mailboxes/:id/remove') @HttpCode(200) remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.register.removeMailbox(req.currentUser, id); }
  @Roles(...IT_ROLES) @Post('closures/:id/remove') @HttpCode(200) notClosed(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NotClosedDto) { return this.register.notClosed(req.currentUser, id, dto); }
  @Roles(...IT_ROLES) @Post('paid-seats') @HttpCode(200) paid(@Req() req: AuthRequest, @Body() dto: PaidSeatsDto) { return this.register.paidSeats(req.currentUser, dto); }
}
