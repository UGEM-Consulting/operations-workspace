import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { AccountsRegisterService } from '../it/accounts-register';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { NoSsn } from '../safety/pii';
import { Role, type User } from '../users/user.entity';
import { numberOf, otherCompany, rcStatus, RingCentralReadService, type RcLineState } from './ringcentral-read';
import { RingCentralService } from './ringcentral.service';

export const RC_COMPARE_KINDS = ['LEFT_ENABLED', 'NOT_IN_RC', 'DISABLED_WORKING', 'ON_OTHER_USER', 'EXT_DIFFERS', 'NOBODY_HERE'] as const;
export type RcCompareKind = (typeof RC_COMPARE_KINDS)[number];
export class RcUnknownDto {
  @IsIn(RC_COMPARE_KINDS) kind!: RcCompareKind;
  /** The number's key: digits only (phoneKey). */
  @Matches(/^\d{4,15}$/) key!: string;
}
export class RcKnownDto extends RcUnknownDto {
  @IsString() @MaxLength(500) @NoSsn() note!: string;
}
/** here: who the number is recorded for (a dispatch record, or an active staff sign-in). leftOn: a leaver's last day. */
export interface RcHere { memberId?: string; userId?: string; name: string; status: string; leftOn: string | null; removalId: string | null; setupId: string | null }
export interface RcCompareRow {
  kind: RcCompareKind | 'MATCHING' | 'NOT_CHECKED'; key: string; number: string; extension: string | null; here: RcHere | null;
  /** What RingCentral says: the user with the number, or null (none, or not checked). */
  rc: { state: RcLineState; extension: string | null; name: string | null; email: string | null } | null;
  /** Not in RingCentral: the number the recorded extension's user has instead. */
  extensionHas: string | null;
  /** Not checked: at another company, or no company email recorded, so their company isn't known. */
  reason: 'OTHER_COMPANY' | 'NO_EMAIL' | null;
  /** IT recorded it as the company's own line. */
  companyLine: boolean;
  known: { note: string; by: string | null; at: Date } | null;
}
interface Compared extends RcCompareRow { fingerprint: string }
const READERS = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];

/**
 * Section 85, slice 3: Accounts register › Compared with RingCentral. Every number recorded here (the register's own rule for who
 * holds it) against the latest read. It only shows: a record is corrected where it lives, and RingCentral in its Admin Portal.
 */
@Injectable()
export class RingCentralCompareService {
  constructor(private readonly db: DataSource, private readonly service: RingCentralService, private readonly reads: RingCentralReadService,
    private readonly register: AccountsRegisterService, private readonly config: ConfigService) {}

  private async rows(): Promise<Compared[]> {
    const { accounts } = await this.register.register();
    const users: { id: string; extension: string | null; name: string | null; email: string | null; status: string }[] = await this.db.query(`SELECT id, extension, name, email, status FROM rc_directory_users`);
    const numbers: { numberKey: string; usageType: string; userId: string | null }[] = await this.db.query(`SELECT "numberKey", "usageType", "userId" FROM rc_numbers ORDER BY "numberKey"`);
    const userBy = new Map(users.map(user => [user.id, user])), numberBy = new Map(numbers.map(number => [number.numberKey, number]));
    const byExtension = new Map(users.filter(user => user.extension).map(user => [user.extension!, user]));
    // The extension recorded with each person's number (a setup's wins over the manager's record, being IT's own).
    const extensions = new Map((await this.db.query(`SELECT "memberId", key, extension FROM (
      SELECT e."memberId", ${phoneSqlOf('e."ringCentralNumber"')} AS key, e."ringCentralExtension" AS extension, 1 AS rank, e."updatedAt" AS at FROM existing_member_records e
      UNION ALL SELECT x."memberId", ${phoneSqlOf('x."ringCentralNumber"')}, x."ringCentralExtension", 2, x."updatedAt" FROM member_company_accounts x WHERE x.status <> 'CLOSED'
      UNION ALL SELECT d.id, ${phoneSqlOf('r."assignedRingCentralPhoneNumber"')}, r."ringCentralExtension", 3, r."updatedAt" FROM it_onboarding_requests r
        JOIN dispatch_members d ON d.id = r."memberId" OR (r."memberId" IS NULL AND d."applicationId" = r."applicationId") WHERE r."cancelledAt" IS NULL
      ) o WHERE key IS NOT NULL AND extension IS NOT NULL ORDER BY rank, at`) as { memberId: string; key: string; extension: string }[]).map(row => [`${row.memberId}:${row.key}`, row.extension]));
    const work = new Map((await this.db.query(`SELECT d.id, to_char(d."leftAt" AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS "leftOn",
      (SELECT x.id FROM it_removal_requests x WHERE x."memberId" = d.id AND x."cancelledAt" IS NULL AND x."completedAt" IS NULL LIMIT 1) AS "removalId",
      EXISTS(SELECT 1 FROM it_removal_requests x WHERE x."memberId" = d.id AND x."cancelledAt" IS NULL AND x."reversedAt" IS NULL
        AND (x."completedAt" IS NOT NULL OR x."removeNowAt" IS NOT NULL OR x."dueOn" <= (now() AT TIME ZONE 'America/New_York')::date)) AS removing,
      (SELECT r.id FROM it_onboarding_requests r WHERE (r."memberId" = d.id OR (r."memberId" IS NULL AND r."applicationId" = d."applicationId")) AND r."cancelledAt" IS NULL AND r."completedAt" IS NULL LIMIT 1) AS "setupId",
      EXISTS(SELECT 1 FROM it_onboarding_requests r JOIN it_onboarding_tasks t ON t."requestId" = r.id AND t.key = 'RINGCENTRAL' AND t.status <> 'COMPLETED'
        WHERE (r."memberId" = d.id OR (r."memberId" IS NULL AND r."applicationId" = d."applicationId")) AND r."cancelledAt" IS NULL AND r."completedAt" IS NULL) AS pending
      FROM dispatch_members d`) as { id: string; leftOn: string | null; removalId: string | null; removing: boolean; setupId: string | null; pending: boolean }[]).map(row => [row.id, row]));
    const staff = new Map((await this.db.query(`SELECT id, lower(email) AS email, "firstName" || ' ' || "lastName" AS name, role::text AS role FROM users WHERE status = 'ACTIVE'`) as { id: string; email: string; name: string; role: string }[]).map(person => [person.email, person]));
    const lines = new Set((await this.db.query(`SELECT "valueKey" FROM company_mailboxes WHERE kind = 'NUMBER'`) as { valueKey: string }[]).map(row => row.valueKey));
    const marks = new Map((await this.db.query(`SELECT k.kind, k."valueKey", k.fingerprint, k.note, k."markedAt", u."firstName" || ' ' || u."lastName" AS by FROM rc_known k LEFT JOIN users u ON u.id = k."markedBy"`) as
      { kind: string; valueKey: string; fingerprint: string; note: string; markedAt: Date; by: string | null }[]).map(mark => [`${mark.kind}:${mark.valueKey}`, mark]));
    // The company emails recorded for each person, and who holds each: whose user a RingCentral email is.
    const emailsOf = new Map<string, string[]>(), holdersOf = new Map<string, string[]>();
    for (const account of accounts) if (account.kind === 'EMAIL') {
      const email = account.value.trim().toLowerCase();
      holdersOf.set(email, account.holders.map(holder => holder.memberId));
      for (const holder of account.holders) emailsOf.set(holder.memberId, [...emailsOf.get(holder.memberId) ?? [], email]);
    }
    const domain = this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN');

    const rows: Compared[] = [];
    const add = (row: Omit<Compared, 'known' | 'fingerprint'>, hereState: string, userId: string | null) => {
      const mark = marks.get(`${row.kind}:${row.key}`);
      // A mark holds until RingCentral or the record changes.
      const fingerprint = [userId, row.rc?.state, row.rc?.extension, hereState, row.here?.memberId ?? row.here?.userId, row.extension].map(value => value ?? '').join('|').slice(0, 400);
      rows.push({ ...row, fingerprint, known: mark?.fingerprint === fingerprint ? { note: mark.note, by: mark.by, at: mark.markedAt } : null });
    };
    const says = (userId: string | null | undefined): RcCompareRow['rc'] => {
      const user = userId ? userBy.get(userId) : undefined;
      return user ? { state: rcStatus(user.status), extension: user.extension, name: user.name, email: user.email } : null;
    };
    const recorded = new Set<string>(lines);
    for (const account of accounts) {
      const key = account.kind === 'NUMBER' ? phoneKey(account.value) : null;
      if (!key) continue;
      recorded.add(key);
      const working = account.holders.filter(holder => holder.status !== 'LEFT'), person = working[0] ?? (account.state === 'NO_OWNER' ? account.users[0] : undefined) ?? account.holders[0] ?? account.users[0];
      const at = person ? work.get(person.memberId) : undefined, held = numberBy.get(key), rc = says(held?.userId), userId = held?.userId ?? null;
      const extension = person ? extensions.get(`${person.memberId}:${key}`) ?? null : null;
      const row: Omit<Compared, 'kind' | 'known' | 'fingerprint'> = { key, number: numberOf(key), extension, rc, extensionHas: null, reason: null, companyLine: lines.has(key),
        here: person ? { memberId: person.memberId, name: person.name, status: 'status' in person ? person.status : 'ACTIVE', leftOn: at?.leftOn ?? null, removalId: at?.removalId ?? null, setupId: at?.setupId ?? null } : null };
      const put = (kind: Compared['kind'], over: Partial<typeof row> = {}) => add({ ...row, ...over, kind }, account.state, userId);
      const usable = rc && rc.state !== 'DISABLED';
      if (!held) {
        if (account.state === 'CLOSED' || working.some(holder => work.get(holder.memberId)?.pending)) continue;
        // Only the main company's account is read. A number not in it is missing only for someone known to be the main company's.
        const emails = account.holders.flatMap(holder => emailsOf.get(holder.memberId) ?? []);
        const elsewhere = working.length > 0 && working.every(holder => holder.sources.every(source => source === 'OTHER_COMPANY'));
        if (!row.companyLine && (elsewhere || !emails.some(email => !otherCompany(email, domain)))) { put('NOT_CHECKED', { reason: elsewhere || emails.length ? 'OTHER_COMPANY' : 'NO_EMAIL' }); continue; }
        const instead = extension ? byExtension.get(extension) : undefined;
        put('NOT_IN_RC', { extensionHas: instead ? numbers.filter(number => number.userId === instead.id).map(number => numberOf(number.numberKey))[0] ?? null : null });
      } else if (row.companyLine) put('MATCHING');
      else if (!working.length && usable && (account.state === 'LEFT_OPEN' || account.state === 'CLOSED')) {
        // The user may be someone else's by now: a staff member's (theirs, nothing to do) or a working dispatcher's (not recorded for them yet).
        const now = rc.email ? staff.get(rc.email) : undefined;
        if (now) put('MATCHING', { here: { userId: now.id, name: now.name, status: now.role, leftOn: null, removalId: null, setupId: null } });
        else put(rc.email && accounts.some(other => other.kind === 'EMAIL' && other.value.trim().toLowerCase() === rc.email && other.holders.some(holder => holder.status !== 'LEFT')) ? 'ON_OTHER_USER' : 'LEFT_ENABLED');
      }
      else if (!working.length) { if (account.state !== 'CLOSED') put('MATCHING'); }
      else if (rc?.state === 'DISABLED') { if (!working.some(holder => { const w = work.get(holder.memberId); return w?.removing || w?.pending; })) put('DISABLED_WORKING'); }
      else {
        const own = working.flatMap(holder => emailsOf.get(holder.memberId) ?? []), email = rc?.email ?? null;
        // Someone else's user: its email is recorded here for another person, or it is a company address this person doesn't have.
        const others = email && !own.includes(email) && ((holdersOf.get(email) ?? []).length > 0 || (own.length > 0 && !otherCompany(email, domain)));
        if (others) put('ON_OTHER_USER');
        else if (rc && extension && rc.extension !== extension) put('EXT_DIFFERS');
        else put('MATCHING');
      }
    }
    for (const number of numbers) {
      if (number.usageType !== 'DirectNumber' || recorded.has(number.numberKey)) continue;
      const rc = says(number.userId);
      if (rc?.state !== 'ENABLED') continue;
      // Office staff have a sign-in here and no dispatch record: theirs is known, not nobody's.
      const person = rc.email ? staff.get(rc.email) : undefined;
      add({ kind: person ? 'MATCHING' : 'NOBODY_HERE', key: number.numberKey, number: numberOf(number.numberKey), extension: null, rc, extensionHas: null, reason: null, companyLine: false,
        here: person ? { userId: person.id, name: person.name, status: person.role, leftOn: null, removalId: null, setupId: null } : null }, 'NONE', number.userId);
    }
    const order = [...RC_COMPARE_KINDS, 'NOT_CHECKED', 'MATCHING'] as string[];
    return rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.key.localeCompare(b.key));
  }

  /** Compared with RingCentral (IT and administrators). Before the first good read there are no rows: nothing is missing yet. */
  async compare(user: User) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    const row = await this.service.row(), state = this.service.stateOf(row), on = row.checksOn && state !== 'NOT_CONFIGURED';
    return { on, refusedCode: on ? row.refusedCode : null, lastReadAt: row.lastReadAt, lastGoodReadAt: row.lastGoodReadAt, failureCode: row.lastFailureCode, users: row.lastReadUsers, numbers: row.lastReadNumbers,
      onlyTestUsers: this.service.onlyTestUsers,
      // A dispatcher's page is for administrators (section 84): IT asks their manager.
      canOpenMember: user.role === Role.SYSTEM_ADMIN && !user.emergency,
      rows: on && row.lastGoodReadAt ? (await this.rows()).map(({ fingerprint, ...shown }) => { void fingerprint; return shown; }) : [] };
  }
  /** For the register's link and Needs you on IT's home: whether the checks are on, and how many leavers are still enabled. */
  async status(user: User) {
    const { on, rows } = await this.compare(user);
    return { on, leftEnabled: rows.filter(row => row.kind === 'LEFT_ENABLED' && !row.known).length };
  }

  /** Mark as known: keeps a difference out of Needs a look, with why, until RingCentral or the record changes. */
  async markKnown(user: User, dto: RcKnownDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    const note = dto.note.trim();
    if (!note) throw new BadRequestException('Say why this is known.');
    const { on } = await this.compare(user);
    const row = on ? (await this.rows()).find(entry => entry.kind === dto.kind && entry.key === dto.key) : undefined;
    if (!row) throw new ConflictException('This difference isn’t there any more. Reload to see the latest.');
    await this.db.query(`INSERT INTO rc_known (kind, "valueKey", fingerprint, note, "markedBy") VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (kind, "valueKey") DO UPDATE SET fingerprint = $3, note = $4, "markedBy" = $5, "markedAt" = now()`, [dto.kind, dto.key, row.fingerprint, note, user.id]);
    return { marked: true };
  }
  async unmarkKnown(user: User, dto: RcUnknownDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    await this.db.query(`DELETE FROM rc_known WHERE kind = $1 AND "valueKey" = $2`, [dto.kind, dto.key]);
    return { marked: false };
  }
  /** Read RingCentral now: a full read, unless one ran within the last minute. */
  readNow(user: User) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    return this.reads.readNow();
  }
}
