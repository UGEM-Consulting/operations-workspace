import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { canOpenMemberPage, Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role, type User } from '../users/user.entity';
import { leftDays, openItWork, type OpenWork } from './open-work';
import { keptAccounts, type EmailKeeper } from './other-emails';
import { phoneSqlOf } from '../onboarding/already-here';
import { NoSsn } from '../safety/pii';
import { billingOf, changeSeatCount, seatCountSql, seatsUsedSql } from '../load-boards/seats';

/** Section 67 part 2: IT and administrators only, since the register lists load board sign-ins (sometimes a personal email). */
const IT_ROLES = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];
type Kind = 'EMAIL' | 'NUMBER';
const keyOf = (kind: Kind, value: string) => kind === 'EMAIL' ? value.trim().toLowerCase() : value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');

export class MailboxDto {
  @IsIn(['EMAIL', 'NUMBER']) kind!: Kind;
  @IsString() @MaxLength(200) value!: string;
  @IsOptional() @IsString() @MaxLength(200) @NoSsn() note?: string;
}
const SEAT_RANGE = 'The number of seats must be between 0 and 1,000.';
/** The number of seats of a DAT account (section 86); the column and route keep their first name, paidSeats. */
export class PaidSeatsDto {
  @IsUUID() accountId!: string;
  @IsInt() @Min(1) version!: number;
  @ValidateIf((_, value) => value !== null) @IsInt({ message: SEAT_RANGE }) @Min(0, { message: SEAT_RANGE }) @Max(1000, { message: SEAT_RANGE }) paidSeats!: number | null;
}

interface Board { id: string; provider: 'DAT' | 'TRUCKSTOP'; name: string; placeholder: boolean; paidSeats: number | null; version: number; company: string | null; archived: boolean; used: number }
interface Source { kind: Kind; key: string; value: string; memberId: string; name: string; status: string; leftAt: Date | null; source: string; closed: boolean; removalId: string | null; accountId: string | null }
export type RegisterState = 'IN_USE' | 'LEFT_OPEN' | 'NO_OWNER' | 'MAILBOX' | 'CLOSED';
/**
 * Why a row is flagged or closed (section 87); the page only words it. ON_REMOVAL: an open removal lists it. NOT_ON_REMOVAL: their
 * open removal doesn't. MISSED_BY_REMOVAL: the finished one didn't. NO_REMOVAL. USED_HERE: a leaver's, and someone here uses it too.
 * NO_OWNER. CLOSED_BY_REMOVAL: a finished removal lists it. Section 88, an email at another company: CLOSED_ACCOUNT, their
 * account there is closed; KEPT_FOR, IT kept it open on purpose for keptFor, who still need it (never flagged); KEPT_OPEN, IT kept
 * it open and nobody here needs it now.
 */
export type RegisterReason = 'ON_REMOVAL' | 'NOT_ON_REMOVAL' | 'MISSED_BY_REMOVAL' | 'NO_REMOVAL' | 'USED_HERE' | 'NO_OWNER' | 'CLOSED_BY_REMOVAL' | 'CLOSED_ACCOUNT' | 'KEPT_FOR' | 'KEPT_OPEN';
/** removalId: the open removal to go to. On a holder, the open removal of theirs that lists this account. */
interface Flag { reason: RegisterReason | null; removalId: string | null }
/** open: a leaver's account nobody has closed or answered for. */
interface Holder { memberId: string; removalId: string | null; open: boolean; /** IT kept it open on their finished removal. */ kept?: boolean }
/** The open removal that lists this account, for someone who left. While there is one, it can't be recorded as a company mailbox: that would hide an account still on. */
const listingRemoval = (account: { holders: Holder[] }) => account.holders.find(holder => holder.open && holder.removalId)?.removalId ?? null;
/** When two people who left held it, the row follows the one whose open removal lists it. */
export function flagOf(account: { state: RegisterState; holders: Holder[]; users: unknown[]; keptFor?: unknown[]; closedAccount?: boolean }, work: Map<string, Pick<OpenWork, 'removalId' | 'removed'>>): Flag {
  if (account.state === 'NO_OWNER') return { reason: 'NO_OWNER', removalId: null };
  if (account.state === 'CLOSED') return { reason: account.closedAccount ? 'CLOSED_ACCOUNT' : 'CLOSED_BY_REMOVAL', removalId: null };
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
  constructor(private readonly db: DataSource) {}
  /**
   * Every company email and RingCentral number with who holds it, read live from what is recorded: a manager's record, IT's
   * setups, accounts at other companies and hand-overs (holders), and shared use (users). A value nobody here holds that is
   * still open for someone who left, or used with no owner, is flagged unless IT recorded it as a company mailbox.
   */
  async register() {
    const key = (expr: string, kind: Kind) => kind === 'EMAIL' ? `lower(trim(${expr}))` : phoneSqlOf(expr);
    const part = (kind: Kind, column: string, from: string, source: string, accountId = 'NULL::uuid') =>
      `SELECT '${kind}' AS kind, ${key(column, kind)} AS key, ${column} AS value, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS status, d."leftAt" AS "leftAt", '${source}' AS source, ${listed(column, kind, 'FINISHED')} AS closed,
        CASE WHEN d.status = 'LEFT' THEN ${listed(column, kind, 'OPEN')} END AS "removalId", ${accountId} AS "accountId" ${from} AND ${column} IS NOT NULL`;
    // Whether IT's removal of this person (not cancelled or reversed; FINISHED or ANY), or which open one (OPEN), lists this email or
    // number: their main accounts, accounts at other companies, or a shared one. A finished removal closes only what it listed, so an
    // account it never named (an older number, a different email on the manager's record, one recorded since) still shows as open.
    const listed = (column: string, kind: Kind, which: 'FINISHED' | 'ANY' | 'OPEN') => {
      const [field, shared] = kind === 'EMAIL' ? ['companyEmail', 'EMAIL'] : ['ringCentralNumber', 'RINGCENTRAL'];
      return `${which === 'OPEN' ? '(SELECT rm.id' : 'EXISTS(SELECT 1'} FROM it_removal_requests rm WHERE rm."memberId" = d.id AND rm."reversedAt" IS NULL AND rm."cancelledAt" IS NULL${{ FINISHED: ' AND rm."completedAt" IS NOT NULL', ANY: '', OPEN: ' AND rm."completedAt" IS NULL' }[which]} AND ${key(column, kind)} IN (
        SELECT ${key(`rm.profile->>'${field}'`, kind)} UNION ALL SELECT ${key(`o->>'${field}'`, kind)} FROM jsonb_array_elements(coalesce(rm.profile->'companyAccounts', '[]'::jsonb)) o
        UNION ALL SELECT ${key("v->>'value'", kind)} FROM jsonb_array_elements(coalesce(rm.profile#>'{shared,uses}', '[]'::jsonb) || coalesce(rm.profile#>'{shared,usedBy}', '[]'::jsonb)) v WHERE v->>'kind' = '${shared}')${which === 'OPEN' ? ' LIMIT 1' : ''})`;
    };
    // Moves made before Dec 22, 2026 left the closed email and number on the manager's record and earlier setups. One that is on
    // their closed account at another company and isn't their main one now (IT's newest setup, else the record) is that account's.
    const movedAway = (column: string, kind: Kind) => {
      const [setup, recorded] = kind === 'EMAIL' ? ['companyEmail', 'companyEmail'] : ['assignedRingCentralPhoneNumber', 'ringCentralNumber'];
      return `(EXISTS(SELECT 1 FROM member_company_accounts c WHERE c."memberId" = d.id AND c.status = 'CLOSED' AND ${key(`c."${recorded}"`, kind)} = ${key(column, kind)})
        AND ${key(column, kind)} IS DISTINCT FROM coalesce((SELECT ${key(`z."${setup}"`, kind)} FROM it_onboarding_requests z WHERE z."cancelledAt" IS NULL AND z."${setup}" IS NOT NULL AND (z."memberId" = d.id OR z."applicationId" = d."applicationId")
          ORDER BY z."createdAt" DESC LIMIT 1), (SELECT ${key(`m."${recorded}"`, kind)} FROM existing_member_records m WHERE m."memberId" = d.id)))`;
    };
    const record = (column: string, kind: Kind) => part(kind, column, `FROM existing_member_records e JOIN dispatch_members d ON d.id = e."memberId" WHERE NOT ${movedAway(column, kind)}`, 'RECORD');
    // A setup their leaving cancelled still counts while a removal lists what IT recorded on it.
    const setup = (column: string, kind: Kind) => part(kind, column, `FROM it_onboarding_requests r JOIN dispatch_members d ON d.id = r."memberId" OR (r."memberId" IS NULL AND d."applicationId" = r."applicationId")
      WHERE (r."cancelledAt" IS NULL OR ${listed(column, kind, 'ANY')}) AND NOT ${movedAway(column, kind)}`, 'IT');
    const elsewhere = (column: string, kind: Kind) => part(kind, column, `FROM member_company_accounts x JOIN dispatch_members d ON d.id = x."memberId" WHERE x.status <> 'CLOSED'`, 'OTHER_COMPANY', 'x.id');
    // Section 88: a closed one is listed only for someone who left (someone who changed company never holds it), and below only
    // while nobody here holds or uses the value.
    const closedThere = (column: string, kind: Kind) => part(kind, column, `FROM member_company_accounts x JOIN dispatch_members d ON d.id = x."memberId" WHERE x.status = 'CLOSED' AND d.status = 'LEFT'`, 'CLOSED_THERE');
    // One handed over to someone who has left since is still theirs to close: the first owner's removal kept it open for them. Only
    // one that ended with this leaving: after a return, an earlier one was closed by the removal of that time.
    const handed = (kind: Kind) => part(kind, 's.value', `FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId" WHERE s.kind = '${kind === 'EMAIL' ? 'EMAIL' : 'RINGCENTRAL'}' AND s."handedOverAt" IS NOT NULL
      AND (s."endedAt" IS NULL OR (s."endedHow" = 'LEFT' AND d.status = 'LEFT' AND NOT EXISTS(SELECT 1 FROM member_returns b WHERE b."memberId" = d.id AND b."createdAt" >= s."endedAt")))`, 'HANDED_OVER');
    const sources: Source[] = await this.db.query([
      record('e."companyEmail"', 'EMAIL'), record('e."ringCentralNumber"', 'NUMBER'), setup('r."companyEmail"', 'EMAIL'), setup('r."assignedRingCentralPhoneNumber"', 'NUMBER'),
      elsewhere('x."companyEmail"', 'EMAIL'), elsewhere('x."ringCentralNumber"', 'NUMBER'), handed('EMAIL'), handed('NUMBER'),
      closedThere('x."companyEmail"', 'EMAIL'), closedThere('x."ringCentralNumber"', 'NUMBER'),
    ].join(' UNION ALL '));
    const uses: { kind: Kind; key: string; value: string; memberId: string; name: string }[] = await this.db.query(`SELECT CASE s.kind WHEN 'EMAIL' THEN 'EMAIL' ELSE 'NUMBER' END AS kind, CASE s.kind WHEN 'EMAIL' THEN lower(trim(s.value)) ELSE ${phoneSqlOf('s.value')} END AS key,
      s.value, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId"
      WHERE s."endedAt" IS NULL AND s."handedOverAt" IS NULL AND d.status <> 'LEFT'`);
    const kept = await keptAccounts(this.db);
    const mailboxes: { id: string; kind: Kind; valueKey: string; note: string | null; createdAt: Date }[] = await this.db.query(`SELECT id, kind, "valueKey", note, "createdAt" FROM company_mailboxes`);
    const leftWhen = new Map(mailboxes.length ? (await this.db.query(LEFT_WHEN) as { memberId: string; at: Date }[]).map(entry => [entry.memberId, entry.at]) : []);
    const leftSince = (holder: { memberId: string; leftAt: Date | null }, recorded: Date) => (leftWhen.get(holder.memberId) ?? holder.leftAt ?? recorded) > recorded;
    const rows = new Map<string, { kind: Kind; key: string; value: string; holders: Map<string, { memberId: string; name: string; status: string; leftAt: Date | null; sources: Set<string>; closed: boolean; closedAccount: boolean; removalId: string | null; kept: boolean; needed: boolean }>;
      users: { memberId: string; name: string }[]; keptFor: EmailKeeper[]; closedAccount: boolean }>();
    const row = (kind: Kind, key: string, value: string) => {
      const id = `${kind}:${key}`;
      if (!rows.has(id)) rows.set(id, { kind, key, value, holders: new Map(), users: [], keptFor: [], closedAccount: false });
      return rows.get(id)!;
    };
    const hold = (source: Source) => {
      const account = row(source.kind, source.key, source.value), holders = account.holders;
      // An email IT kept open on purpose isn't closed by the removal that lists it.
      const keepers = source.kind === 'EMAIL' && source.accountId ? kept.get(source.accountId) : undefined;
      if (keepers) { source.closed = false; account.keptFor.push(...keepers.filter(keeper => !account.keptFor.some(item => item.id === keeper.id))); }
      const holder = holders.get(source.memberId) ?? { memberId: source.memberId, name: source.name, status: source.status, leftAt: source.leftAt, sources: new Set<string>(), closed: true, closedAccount: true, removalId: null, kept: false, needed: false };
      holder.sources.add(source.source === 'CLOSED_THERE' ? 'OTHER_COMPANY' : source.source); holder.closed &&= source.closed; holder.closedAccount &&= source.source === 'CLOSED_THERE'; holder.removalId ??= source.removalId;
      if (keepers) { holder.kept = true; holder.needed = keepers.length > 0; }
      holders.set(source.memberId, holder);
    };
    for (const source of sources) if (source.key && source.source !== 'CLOSED_THERE') hold(source);
    for (const use of uses) if (use.key) row(use.kind, use.key, use.value).users.push({ memberId: use.memberId, name: use.name });
    for (const source of sources) {
      if (!source.key || source.source !== 'CLOSED_THERE') continue;
      const known = rows.get(`${source.kind}:${source.key}`);
      if (known && (known.users.length || [...known.holders.values()].some(holder => holder.status !== 'LEFT'))) continue;
      hold({ ...source, closed: true }); row(source.kind, source.key, source.value).closedAccount = true;
    }
    // Every mailbox is listed, also one no record names, so it can be seen and removed.
    for (const box of mailboxes) row(box.kind, box.valueKey, box.valueKey);
    const accounts = [...rows.values()].map(account => {
      const holders = [...account.holders.values()];
      const owners = holders.filter(holder => holder.status !== 'LEFT');
      const leftOpen = holders.filter(holder => holder.status === 'LEFT' && !holder.closed && !holder.needed);
      const mailbox = mailboxes.find(box => box.kind === account.kind && box.valueKey === account.key) ?? null;
      // Someone working here comes first. Recording a mailbox answers a leaver's open account only when IT recorded it after they
      // left: one recorded earlier says nothing about someone who held it since.
      const unanswered = leftOpen.filter(holder => !mailbox || leftSince(holder, mailbox.createdAt));
      // Kept open on purpose for someone here who still needs it: in use, never flagged (section 88).
      const state: RegisterState = owners.length ? 'IN_USE' : unanswered.length ? 'LEFT_OPEN'
        : mailbox ? 'MAILBOX' : account.keptFor.length ? 'IN_USE' : account.users.length ? 'NO_OWNER' : 'CLOSED';
      return { kind: account.kind, value: account.value, state, keptFor: owners.length ? [] : account.keptFor.map(({ id, name }) => ({ memberId: id, name })), closedAccount: account.closedAccount, mailbox: mailbox ? { id: mailbox.id, note: mailbox.note,
        // Recorded after everyone who held it left, closed or not (mailboxAnswers' rule).
        answers: !holders.some(holder => holder.status === 'LEFT' && leftSince(holder, mailbox.createdAt)) } : null,
        holders: holders.map(holder => ({ memberId: holder.memberId, name: holder.name, status: holder.status, sources: [...holder.sources].sort(), closed: holder.closed,
          // Theirs only by a closed account at another company: the value may be someone else's by now (the two compares ask Google and RingCentral).
          closedAccount: holder.closedAccount, removalId: holder.removalId, open: unanswered.includes(holder), kept: holder.kept })),
        users: account.users };
    }).sort((a, b) => a.kind.localeCompare(b.kind) || a.value.localeCompare(b.value));
    // Load board accounts: used is counted by sign-in (people sharing one count once). Truckstop bills per seat, so it has no
    // number of seats and is never over (section 86).
    const boards = (await this.db.query(`SELECT a.id, a.provider, a.name, a.placeholder, ${seatCountSql()} AS "paidSeats", a.version, coalesce(m.name, a."companyName") AS company, a."archivedAt" IS NOT NULL AS archived,
      ${seatsUsedSql()} AS used FROM load_board_accounts a LEFT JOIN mcs m ON m.id = a."mcId"
      WHERE a."archivedAt" IS NULL OR EXISTS(SELECT 1 FROM member_load_board_seats s WHERE s."accountId" = a.id AND s.status <> 'ENDED') ORDER BY a.provider, lower(a.name)`) as Board[]).map(board => ({ ...board, billing: billingOf(board.provider) }));
    const seats: { id: string; memberId: string; memberStatus: string }[] = await this.db.query(`SELECT s.id, s."accountId", s."signInEmail", s.status, s."startedAt", d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS "memberStatus"
      FROM member_load_board_seats s JOIN dispatch_members d ON d.id = s."memberId" WHERE s.status <> 'ENDED' ORDER BY lower(d."firstName"), lower(d."lastName")`);
    const counts = { leftOpen: accounts.filter(a => a.state === 'LEFT_OPEN').length, noOwner: accounts.filter(a => a.state === 'NO_OWNER').length,
      overPaid: boards.filter(b => b.paidSeats !== null && b.used > b.paidSeats).length,
      seatsLeft: seats.filter(s => s.memberStatus === 'LEFT').length };
    return { accounts, boards, seats, counts };
  }
  /** The register as its page shows it (section 87): why each row is flagged, the open removal to go to, and what the reader may do. */
  async list(user: User) {
    const [{ accounts, seats, ...rest }, work, leftOn] = await Promise.all([this.register(), openItWork(this.db), leftDays(this.db)]);
    return { ...rest, ...registerAccess(user),
      accounts: accounts.map(({ closedAccount, ...account }) => ({ ...account, ...flagOf({ ...account, closedAccount }, work), canRecordMailbox: (account.state === 'LEFT_OPEN' || account.state === 'NO_OWNER') && !listingRemoval(account), holders: account.holders.map(holder => ({ memberId: holder.memberId, name: holder.name, status: holder.status, sources: holder.sources, closed: holder.closed, leftOn: leftOn.get(holder.memberId) ?? null })) })),
      // An open removal shows their seats as they are now, so it lists every seat still open.
      seats: seats.map(seat => ({ ...seat, removalId: seat.memberStatus === 'LEFT' ? work.get(seat.memberId)?.removalId ?? null : null })) };
  }
  /** Records a company email or number as a company mailbox, no person: the register stops flagging it. */
  async addMailbox(user: { id: string }, dto: MailboxDto) {
    const valueKey = keyOf(dto.kind, dto.value);
    if (!valueKey || (dto.kind === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valueKey)) || (dto.kind === 'NUMBER' && !/^\d{7,15}$/.test(valueKey)))
      throw new BadRequestException(dto.kind === 'EMAIL' ? 'Enter a company email.' : 'Enter a RingCentral number.');
    // Decided by the rule that offers the button: an open removal that lists it comes first.
    const listed = (await this.register()).accounts.find(account => account.kind === dto.kind && keyOf(account.kind, account.value) === valueKey);
    if (listed && listingRemoval(listed)) throw new ConflictException(`This ${dto.kind === 'NUMBER' ? 'number' : 'email'} is on an open removal. Finish it in IT tasks.`);
    return this.db.transaction(async em => {
      // One statement whatever happens meanwhile (a second save, or another administrator removing it): recorded already, it keeps
      // what was recorded and takes a new note when one is given, and the page simply shows it saved. Its date moves on: this is
      // IT's answer now, also about someone who left since the first time.
      const [row] = await em.query('INSERT INTO company_mailboxes (kind, "valueKey", note, "createdBy") VALUES ($1, $2, $3, $4) ON CONFLICT (kind, "valueKey") DO UPDATE SET note = coalesce(EXCLUDED.note, company_mailboxes.note), "createdAt" = now() RETURNING id, (xmax <> 0) AS already', [dto.kind, valueKey, dto.note?.trim() || null, user.id]);
      if (row.already) return { id: row.id, already: true };
      await mailboxEvent(em, row.id, user.id, 'CREATED', dto.kind);
      return { id: row.id };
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
  @Roles(...IT_ROLES) @Post('paid-seats') @HttpCode(200) paid(@Req() req: AuthRequest, @Body() dto: PaidSeatsDto) { return this.register.paidSeats(req.currentUser, dto); }
}
