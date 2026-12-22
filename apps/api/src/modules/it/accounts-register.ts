import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { Role } from '../users/user.entity';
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
interface Source { kind: Kind; key: string; value: string; memberId: string; name: string; status: string; source: string; closed: boolean }
export type RegisterState = 'IN_USE' | 'LEFT_OPEN' | 'NO_OWNER' | 'MAILBOX' | 'CLOSED';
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
    const part = (kind: Kind, column: string, from: string, source: string, closed: string) =>
      `SELECT '${kind}' AS kind, ${key(column, kind)} AS key, ${column} AS value, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS status, '${source}' AS source, ${closed} AS closed ${from} AND ${column} IS NOT NULL`;
    // A main account of someone who left counts as closed once IT finished their removal (and it wasn't reversed).
    const removed = `EXISTS(SELECT 1 FROM it_removal_requests x WHERE x."memberId" = d.id AND x."completedAt" IS NOT NULL AND x."reversedAt" IS NULL AND x."cancelledAt" IS NULL)`;
    const setupFrom = `FROM it_onboarding_requests r JOIN dispatch_members d ON d.id = r."memberId" OR (r."memberId" IS NULL AND d."applicationId" = r."applicationId") WHERE r."cancelledAt" IS NULL`;
    const sources: Source[] = await this.db.query([
      part('EMAIL', 'e."companyEmail"', 'FROM existing_member_records e JOIN dispatch_members d ON d.id = e."memberId" WHERE true', 'RECORD', removed),
      part('NUMBER', 'e."ringCentralNumber"', 'FROM existing_member_records e JOIN dispatch_members d ON d.id = e."memberId" WHERE true', 'RECORD', removed),
      part('EMAIL', 'r."companyEmail"', setupFrom, 'IT', removed),
      part('NUMBER', 'r."assignedRingCentralPhoneNumber"', setupFrom, 'IT', removed),
      part('EMAIL', 'x."companyEmail"', `FROM member_company_accounts x JOIN dispatch_members d ON d.id = x."memberId" WHERE x.status <> 'CLOSED'`, 'OTHER_COMPANY', 'false'),
      part('NUMBER', 'x."ringCentralNumber"', `FROM member_company_accounts x JOIN dispatch_members d ON d.id = x."memberId" WHERE x.status <> 'CLOSED'`, 'OTHER_COMPANY', 'false'),
      `SELECT 'EMAIL', ${key('s.value', 'EMAIL')} AS key, s.value, d.id, d."firstName" || ' ' || d."lastName", d.status::text, 'HANDED_OVER', ${removed} FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId"
        WHERE s.kind = 'EMAIL' AND s."handedOverAt" IS NOT NULL AND s."endedAt" IS NULL`,
      `SELECT 'NUMBER', ${key('s.value', 'NUMBER')} AS key, s.value, d.id, d."firstName" || ' ' || d."lastName", d.status::text, 'HANDED_OVER', ${removed} FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId"
        WHERE s.kind = 'RINGCENTRAL' AND s."handedOverAt" IS NOT NULL AND s."endedAt" IS NULL`,
    ].join(' UNION ALL '));
    const uses: { kind: Kind; key: string; value: string; memberId: string; name: string }[] = await this.db.query(`SELECT CASE s.kind WHEN 'EMAIL' THEN 'EMAIL' ELSE 'NUMBER' END AS kind, CASE s.kind WHEN 'EMAIL' THEN lower(trim(s.value)) ELSE ${phoneSqlOf('s.value')} END AS key,
      s.value, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId"
      WHERE s."endedAt" IS NULL AND s."handedOverAt" IS NULL AND d.status <> 'LEFT'`);
    const mailboxes: { id: string; kind: Kind; valueKey: string; note: string | null }[] = await this.db.query(`SELECT id, kind, "valueKey", note FROM company_mailboxes`);
    const rows = new Map<string, { kind: Kind; key: string; value: string; holders: Map<string, { memberId: string; name: string; status: string; sources: Set<string>; closed: boolean }>;
      users: { memberId: string; name: string }[] }>();
    const row = (kind: Kind, key: string, value: string) => {
      const id = `${kind}:${key}`;
      if (!rows.has(id)) rows.set(id, { kind, key, value, holders: new Map(), users: [] });
      return rows.get(id)!;
    };
    for (const source of sources) {
      if (!source.key) continue;
      const holders = row(source.kind, source.key, source.value).holders;
      const holder = holders.get(source.memberId) ?? { memberId: source.memberId, name: source.name, status: source.status, sources: new Set<string>(), closed: true };
      holder.sources.add(source.source); holder.closed &&= source.closed;
      holders.set(source.memberId, holder);
    }
    for (const use of uses) if (use.key) row(use.kind, use.key, use.value).users.push({ memberId: use.memberId, name: use.name });
    const accounts = [...rows.values()].map(account => {
      const holders = [...account.holders.values()];
      const owners = holders.filter(holder => holder.status !== 'LEFT');
      const leftOpen = holders.filter(holder => holder.status === 'LEFT' && !holder.closed);
      const mailbox = mailboxes.find(box => box.kind === account.kind && box.valueKey === account.key) ?? null;
      const state: RegisterState = mailbox ? 'MAILBOX' : owners.length ? 'IN_USE' : leftOpen.length ? 'LEFT_OPEN' : account.users.length ? 'NO_OWNER' : 'CLOSED';
      return { kind: account.kind, value: account.value, state, mailbox: mailbox ? { id: mailbox.id, note: mailbox.note } : null,
        holders: holders.map(holder => ({ memberId: holder.memberId, name: holder.name, status: holder.status, sources: [...holder.sources].sort(), closed: holder.closed })),
        users: account.users };
    }).sort((a, b) => a.kind.localeCompare(b.kind) || a.value.localeCompare(b.value));
    // Load board accounts: used is counted by sign-in (people sharing one count once). Truckstop bills per seat, so it has no
    // number of seats and is never over (section 86).
    const boards = (await this.db.query(`SELECT a.id, a.provider, a.name, a.placeholder, ${seatCountSql()} AS "paidSeats", a.version, coalesce(m.name, a."companyName") AS company, a."archivedAt" IS NOT NULL AS archived,
      ${seatsUsedSql()} AS used FROM load_board_accounts a LEFT JOIN mcs m ON m.id = a."mcId"
      WHERE a."archivedAt" IS NULL OR EXISTS(SELECT 1 FROM member_load_board_seats s WHERE s."accountId" = a.id AND s.status <> 'ENDED') ORDER BY a.provider, lower(a.name)`) as Board[]).map(board => ({ ...board, billing: billingOf(board.provider) }));
    const seats = await this.db.query(`SELECT s.id, s."accountId", s."signInEmail", s.status, s."startedAt", d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS "memberStatus"
      FROM member_load_board_seats s JOIN dispatch_members d ON d.id = s."memberId" WHERE s.status <> 'ENDED' ORDER BY lower(d."firstName"), lower(d."lastName")`);
    const counts = { leftOpen: accounts.filter(a => a.state === 'LEFT_OPEN').length, noOwner: accounts.filter(a => a.state === 'NO_OWNER').length,
      overPaid: boards.filter(b => b.paidSeats !== null && b.used > b.paidSeats).length,
      seatsLeft: seats.filter((s: { memberStatus: string }) => s.memberStatus === 'LEFT').length };
    return { accounts, boards, seats, counts };
  }
  /** Records a company email or number as a company mailbox, no person: the register stops flagging it. */
  async addMailbox(user: { id: string }, dto: MailboxDto) {
    const valueKey = keyOf(dto.kind, dto.value);
    if (!valueKey || (dto.kind === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valueKey)) || (dto.kind === 'NUMBER' && !/^\d{7,15}$/.test(valueKey)))
      throw new BadRequestException(dto.kind === 'EMAIL' ? 'Enter a company email.' : 'Enter a RingCentral number.');
    return this.db.transaction(async em => {
      // One statement whatever happens meanwhile (a second save, or another administrator removing it): recorded already, it keeps
      // what was recorded and takes a new note when one is given, and the page simply shows it saved.
      const [row] = await em.query('INSERT INTO company_mailboxes (kind, "valueKey", note, "createdBy") VALUES ($1, $2, $3, $4) ON CONFLICT (kind, "valueKey") DO UPDATE SET note = coalesce(EXCLUDED.note, company_mailboxes.note) RETURNING id, (xmax <> 0) AS already', [dto.kind, valueKey, dto.note?.trim() || null, user.id]);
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
  @Roles(...IT_ROLES) @Get() list() { return this.register.register(); }
  @Roles(...IT_ROLES) @Post('mailboxes') add(@Req() req: AuthRequest, @Body() dto: MailboxDto) { return this.register.addMailbox(req.currentUser, dto); }
  @Roles(...IT_ROLES) @Post('mailboxes/:id/remove') @HttpCode(200) remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.register.removeMailbox(req.currentUser, id); }
  @Roles(...IT_ROLES) @Post('paid-seats') @HttpCode(200) paid(@Req() req: AuthRequest, @Body() dto: PaidSeatsDto) { return this.register.paidSeats(req.currentUser, dto); }
}
