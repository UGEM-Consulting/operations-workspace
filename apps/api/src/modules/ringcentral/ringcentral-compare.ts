import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { AccountsRegisterService, registerAccess } from '../it/accounts-register';
import { leftDays, openItWork } from '../it/open-work';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { NoSsn } from '../safety/pii';
import { Role, type User } from '../users/user.entity';
import { numberOf, otherCompany, rcStatus, RingCentralReadService, type RcLineState } from './ringcentral-read';
import { MAIN_ACCOUNT } from './ringcentral-accounts';
import { RingCentralService } from './ringcentral.service';

export const RC_COMPARE_KINDS = ['LEFT_ENABLED', 'NOT_IN_RC', 'DISABLED_WORKING', 'ON_OTHER_USER', 'EXT_DIFFERS', 'NOT_RECORDED', 'NOBODY_HERE'] as const;
export type RcCompareKind = (typeof RC_COMPARE_KINDS)[number];
export class RcUnknownDto {
  @IsIn(RC_COMPARE_KINDS) kind!: RcCompareKind;
  /** The number's key: digits only (phoneKey). */
  @Matches(/^\d{4,15}$/) key!: string;
}
export class RcKnownDto extends RcUnknownDto {
  @IsString() @MaxLength(500) @NoSsn() note!: string;
  /** The row's `seen`, as the page showed it: a difference that changed meanwhile is refused, never marked unseen. */
  @Matches(/^[0-9a-f]{64}$/) seen!: string;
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
  /** Working people who use the number without holding it (section 35). */
  usedBy: string[];
  /** What a mark is kept for: a hash of RingCentral's side and the record's, so it holds no name or email. */
  seen: string;
  known: { note: string; by: string | null; at: Date } | null;
}
const READERS = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];

/**
 * Section 85, slice 3: Accounts register › Compared with RingCentral. Every number recorded here (the register's own rule for who
 * holds it) against the latest read. It only shows: a record is corrected where it lives, and RingCentral in its Admin Portal.
 */
@Injectable()
export class RingCentralCompareService implements OnModuleInit {
  private readonly logger = new Logger(RingCentralCompareService.name);
  constructor(private readonly db: DataSource, private readonly service: RingCentralService, private readonly reads: RingCentralReadService,
    private readonly register: AccountsRegisterService, private readonly config: ConfigService) {}

  onModuleInit() {
    // Each good full read ends the marks it proves over. A failure here never fails the read.
    this.reads.afterRead = () => this.endMarks().catch(() => this.logger.warn('RingCentral marks were not cleared after a read'));
  }
  /** Deletes the marks whose difference changed or went away, so an old one never hides it when it comes back and no note stays unseen. */
  private async endMarks() {
    const marks: { id: string; kind: string; valueKey: string; fingerprint: string }[] = await this.db.query(`SELECT id, kind, "valueKey", fingerprint FROM rc_known WHERE ${MAIN_ACCOUNT}`);
    if (!marks.length) return;
    const now = new Set((await this.rows()).map(row => `${row.kind}:${row.key}:${row.seen}`));
    // With its fingerprint: one marked again meanwhile stays.
    for (const mark of marks) if (!now.has(`${mark.kind}:${mark.valueKey}:${mark.fingerprint}`)) await this.db.query(`DELETE FROM rc_known WHERE id = $1 AND fingerprint = $2`, [mark.id, mark.fingerprint]);
  }

  private async rows(): Promise<RcCompareRow[]> {
    const { accounts } = await this.register.register();
    const users: { id: string; extension: string | null; name: string | null; email: string | null; status: string }[] = await this.db.query(`SELECT id, extension, name, email, status FROM rc_directory_users WHERE ${MAIN_ACCOUNT}`);
    const numbers: { numberKey: string; usageType: string; userId: string | null }[] = await this.db.query(`SELECT "numberKey", "usageType", "userId" FROM rc_numbers WHERE ${MAIN_ACCOUNT} ORDER BY "numberKey"`);
    const userBy = new Map(users.map(user => [user.id, user])), numberBy = new Map(numbers.map(number => [number.numberKey, number]));
    const byExtension = new Map(users.filter(user => user.extension).map(user => [user.extension!, user]));
    // The extension recorded with each person's number (a setup's wins over the manager's record, being IT's own).
    const extensions = new Map((await this.db.query(`SELECT "memberId", key, extension FROM (
      SELECT e."memberId", ${phoneSqlOf('e."ringCentralNumber"')} AS key, e."ringCentralExtension" AS extension, 1 AS rank, e."updatedAt" AS at FROM existing_member_records e
      UNION ALL SELECT x."memberId", ${phoneSqlOf('x."ringCentralNumber"')}, x."ringCentralExtension", 2, x."updatedAt" FROM member_company_accounts x WHERE x.status <> 'CLOSED'
      UNION ALL SELECT d.id, ${phoneSqlOf('r."assignedRingCentralPhoneNumber"')}, r."ringCentralExtension", 3, r."updatedAt" FROM it_onboarding_requests r
        JOIN dispatch_members d ON d.id = r."memberId" OR (r."memberId" IS NULL AND d."applicationId" = r."applicationId") WHERE r."cancelledAt" IS NULL
      ) o WHERE key IS NOT NULL AND extension IS NOT NULL ORDER BY rank, at`) as { memberId: string; key: string; extension: string }[]).map(row => [`${row.memberId}:${row.key}`, row.extension]));
    const work = await openItWork(this.db);
    const leftOn = await leftDays(this.db);
    const staff = new Map((await this.db.query(`SELECT id, lower(email) AS email, "firstName" || ' ' || "lastName" AS name, role::text AS role FROM users WHERE status = 'ACTIVE'`) as { id: string; email: string; name: string; role: string }[]).map(person => [person.email, person]));
    // A number closed when someone moved to another company is nobody's in the register: its RingCentral user is still named here.
    type Moved = { memberId: string; name: string; status: string };
    const closedElsewhere = new Map<string, Moved[]>(), pastEmails = new Map<string, string[]>();
    for (const { key, email, ...moved } of await this.db.query(`SELECT ${phoneSqlOf('c."ringCentralNumber"')} AS key, lower(trim(c."companyEmail")) AS email, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name, d.status::text AS status
      FROM member_company_accounts c JOIN dispatch_members d ON d.id = c."memberId" WHERE c.status = 'CLOSED' ORDER BY c."closedAt" DESC, c.id`) as (Moved & { key: string | null; email: string | null })[]) {
      if (key) closedElsewhere.set(key, [...closedElsewhere.get(key) ?? [], moved]);
      if (email) pastEmails.set(moved.memberId, [...pastEmails.get(moved.memberId) ?? [], email]);
    }
    const emailIsOf = (memberId: string, email: string) => !!emailsOf.get(memberId)?.includes(email) || !!pastEmails.get(memberId)?.includes(email);
    const marks = new Map((await this.db.query(`SELECT k.kind, k."valueKey", k.fingerprint, k.note, k."markedAt", u."firstName" || ' ' || u."lastName" AS by FROM rc_known k LEFT JOIN users u ON u.id = k."markedBy" WHERE k.${MAIN_ACCOUNT}`) as
      { kind: string; valueKey: string; fingerprint: string; note: string; markedAt: Date; by: string | null }[]).map(mark => [`${mark.kind}:${mark.valueKey}`, mark]));
    // The company emails recorded for each person, and who holds each: whose user a RingCentral email is.
    const emailsOf = new Map<string, string[]>(), holdersOf = new Map<string, { memberId: string; name: string; status: string }[]>();
    for (const account of accounts) if (account.kind === 'EMAIL') {
      const email = account.value.trim().toLowerCase();
      holdersOf.set(email, account.holders);
      for (const holder of account.holders) emailsOf.set(holder.memberId, [...emailsOf.get(holder.memberId) ?? [], email]);
    }
    const domain = this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN');

    const rows: RcCompareRow[] = [];
    const add = (row: Omit<RcCompareRow, 'known' | 'seen'>, hereState: string, userId: string | null) => {
      const mark = marks.get(`${row.kind}:${row.key}`);
      // A mark holds until RingCentral (its user, or whose user it is) or the record changes.
      const seen = createHash('sha256').update(JSON.stringify([row.kind, userId, row.rc?.state, row.rc?.extension, row.rc?.name, row.rc?.email, hereState, row.here?.memberId ?? row.here?.userId, row.extension])).digest('hex');
      rows.push({ ...row, seen, known: mark?.fingerprint === seen ? { note: mark.note, by: mark.by, at: mark.markedAt } : null });
    };
    const says = (userId: string | null | undefined): RcCompareRow['rc'] => {
      const user = userId ? userBy.get(userId) : undefined;
      return user ? { state: rcStatus(user.status), extension: user.extension, name: user.name, email: user.email } : null;
    };
    const recorded = new Set<string>(), ownUser = new Set<string>();
    // Always in one order, so a mark's hash never turns on which holder the database listed first.
    for (const entry of accounts) {
      const key = entry.kind === 'NUMBER' ? phoneKey(entry.value) : null;
      if (!key) continue;
      const held = numberBy.get(key), rc = says(held?.userId), userId = held?.userId ?? null;
      // A leaver's closed account at another company (section 88) holds the number only while its user is still theirs; else it is
      // that user's, and the loop over RingCentral's own numbers below says whose.
      const account = { ...entry, holders: entry.holders.filter(holder => !holder.closedAccount || !rc?.email || emailIsOf(holder.memberId, rc.email)).sort((a, b) => a.memberId.localeCompare(b.memberId)) };
      if (entry.holders.length && !account.holders.length && !entry.users.length && !entry.mailbox) continue;
      recorded.add(key);
      // A company line recorded before its last holder left says nothing about their user, also once their removal is finished.
      const state = account.state === 'MAILBOX' && account.holders.length && !account.mailbox?.answers ? 'CLOSED' : account.state;
      // Of several who left: whose user it is by its email, then one still open, then the latest to leave.
      const rank = (holder: { memberId: string; closed: boolean }) => (rc?.email && emailIsOf(holder.memberId, rc.email) ? 0 : 2) + (holder.closed ? 1 : 0);
      const left = account.holders.filter(holder => holder.status === 'LEFT').sort((a, b) => rank(a) - rank(b) || (leftOn.get(b.memberId) ?? '').localeCompare(leftOn.get(a.memberId) ?? ''));
      const working = account.holders.filter(holder => holder.status !== 'LEFT'), person = working[0] ?? (state === 'NO_OWNER' ? account.users[0] : undefined) ?? left[0] ?? account.users[0];
      const at = person ? work.get(person.memberId) : undefined;
      if (userId) for (const holder of account.holders) ownUser.add(`${holder.memberId}:${userId}`);
      const extension = person ? extensions.get(`${person.memberId}:${key}`) ?? null : null;
      const row: Omit<RcCompareRow, 'kind' | 'known' | 'seen'> = { key, number: numberOf(key), extension, rc, extensionHas: null, reason: null, companyLine: state === 'MAILBOX', usedBy: account.users.map(user => user.name),
        here: person ? { memberId: person.memberId, name: person.name, status: 'status' in person ? person.status : 'ACTIVE', leftOn: leftOn.get(person.memberId) ?? null, removalId: at?.removalId ?? null, setupId: at?.setupId ?? null } : null };
      const put = (kind: RcCompareRow['kind'], over: Partial<typeof row> = {}) => add({ ...row, ...over, kind }, state, userId);
      const usable = rc && rc.state !== 'DISABLED';
      if (!held) {
        // Someone who left and no user has their number: nobody can use it, as on their removal (the register still lists it). A company line nobody holds or uses may be a queue's.
        if (!working.length && !account.users.length && (!row.companyLine || !account.holders.length)) continue;
        if (state === 'CLOSED' || working.some(holder => work.get(holder.memberId)?.pending.includes('RINGCENTRAL'))) continue;
        // Only the main company's account is read. A number not in it is missing only for someone known to be the main company's.
        const emails = account.holders.flatMap(holder => emailsOf.get(holder.memberId) ?? []);
        const elsewhere = working.length > 0 && working.every(holder => holder.sources.every(source => source === 'OTHER_COMPANY'));
        if (!row.companyLine && (elsewhere || !emails.some(email => !otherCompany(email, domain)))) { put('NOT_CHECKED', { reason: elsewhere || emails.length ? 'OTHER_COMPANY' : 'NO_EMAIL' }); continue; }
        const instead = extension ? byExtension.get(extension) : undefined;
        put('NOT_IN_RC', { extensionHas: instead ? numbers.filter(number => number.userId === instead.id).map(number => numberOf(number.numberKey))[0] ?? null : null });
      } else if (row.companyLine) put('MATCHING');
      else if (!working.length && usable && (state === 'LEFT_OPEN' || state === 'CLOSED')) {
        // The user may be someone else's by now: a staff member's (theirs, nothing to do) or a working dispatcher's (not recorded for them yet).
        const now = rc.email ? staff.get(rc.email) : undefined;
        if (now) put('MATCHING', { here: { userId: now.id, name: now.name, status: now.role, leftOn: null, removalId: null, setupId: null } });
        else put(rc.email && (holdersOf.get(rc.email) ?? []).some(holder => holder.status !== 'LEFT') ? 'ON_OTHER_USER' : 'LEFT_ENABLED');
      }
      else if (!working.length) { if (state !== 'CLOSED') put('MATCHING'); }
      else if (rc?.state === 'DISABLED') { if (!working.some(holder => { const w = work.get(holder.memberId); return w?.removing || w?.removed || w?.pending.includes('RINGCENTRAL'); })) put('DISABLED_WORKING'); }
      else {
        const own = working.flatMap(holder => emailsOf.get(holder.memberId) ?? []), email = rc?.email ?? null;
        // Someone else's user: its email is recorded here for another person, or it is a company address this person doesn't have.
        const others = email && !own.includes(email) && !working.some(holder => emailIsOf(holder.memberId, email)) && ((holdersOf.get(email) ?? []).length > 0 || (own.length > 0 && !otherCompany(email, domain)));
        if (others) put('ON_OTHER_USER');
        else if (rc && extension && rc.extension !== extension) put('EXT_DIFFERS');
        else put('MATCHING');
      }
    }
    for (const number of numbers) {
      if (number.usageType !== 'DirectNumber' || recorded.has(number.numberKey)) continue;
      const rc = says(number.userId);
      if (rc?.state !== 'ENABLED' && rc?.state !== 'NOT_ACTIVATED') continue;
      // Office staff have a sign-in here and no dispatch record: theirs is known, not nobody's.
      const person = rc.email ? staff.get(rc.email) : undefined;
      // A dispatcher's own user, by its company email, whose number was never recorded: theirs, never offered as a company line
      // (that would stop every later check of it). Left: still enabled. A setup whose step is open: IT is still doing it.
      const theirs = rc.email ? holdersOf.get(rc.email) ?? [] : [], closed = closedElsewhere.get(number.numberKey) ?? [];
      // Only while the user is still theirs: a number given to someone else since is that user's.
      const moved = rc.email ? closed.find(entry => emailIsOf(entry.memberId, rc.email!)) : closed[0];
      const holder = theirs.find(entry => entry.status !== 'LEFT') ?? theirs[0] ?? (moved?.status === 'LEFT' ? moved : undefined);
      // Not activated yet: listed only for someone who left (they could still sign in).
      if (rc.state === 'NOT_ACTIVATED' && (person || holder?.status !== 'LEFT')) continue;
      // Closed on their move, while its user keeps an email they still have: IT turns it off, nobody records it again.
      if (!person && holder && !(moved && moved.status !== 'LEFT' && moved.memberId === holder.memberId)) {
        const at = work.get(holder.memberId);
        if (at?.pending.includes('RINGCENTRAL')) continue;
        // Another number of a user whose number is recorded: a record holds one, so there is nothing to put right (a leaver's user is listed once).
        const second = ownUser.has(`${holder.memberId}:${number.userId}`);
        if (second && holder.status === 'LEFT') continue;
        add({ kind: holder.status === 'LEFT' ? 'LEFT_ENABLED' : second ? 'MATCHING' : 'NOT_RECORDED', key: number.numberKey, number: numberOf(number.numberKey), extension: null, rc, extensionHas: null, reason: null, companyLine: false, usedBy: [],
          here: { memberId: holder.memberId, name: holder.name, status: holder.status, leftOn: leftOn.get(holder.memberId) ?? null, removalId: moved ? null : at?.removalId ?? null, setupId: at?.setupId ?? null } }, 'NONE', number.userId);
        continue;
      }
      add({ kind: person ? 'MATCHING' : 'NOBODY_HERE', key: number.numberKey, number: numberOf(number.numberKey), extension: null, rc, extensionHas: null, reason: null, companyLine: false, usedBy: [],
        here: person ? { userId: person.id, name: person.name, status: person.role, leftOn: null, removalId: null, setupId: null } : moved ? { ...moved, leftOn: null, removalId: null, setupId: null } : null }, 'NONE', number.userId);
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
      ...registerAccess(user),
      rows: on && row.lastGoodReadAt ? await this.rows() : [] };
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
    const settings = await this.service.row(), on = settings.checksOn && !!settings.lastGoodReadAt && this.service.stateOf(settings) !== 'NOT_CONFIGURED';
    const row = on ? (await this.rows()).find(entry => entry.kind === dto.kind && entry.key === dto.key && entry.seen === dto.seen) : undefined;
    if (!row) throw new ConflictException('This difference changed or went away meanwhile, so nothing was marked. The list shows the latest.');
    const save = () => this.db.query(`INSERT INTO rc_known (kind, "valueKey", fingerprint, note, "markedBy") VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (kind, "valueKey", "connectionId") DO UPDATE SET fingerprint = $3, note = $4, "markedBy" = $5, "markedAt" = now()`, [dto.kind, dto.key, row.seen, note, user.id]);
    // Until slice 2b drops UQ_rc_known, two first marks of one difference at the same instant can meet on it instead of the
    // named target: the second then replaces the first, as it always did.
    await save().catch((error: { code?: string }) => { if (error.code !== '23505') throw error; return save(); });
    return { marked: true };
  }
  async unmarkKnown(user: User, dto: RcUnknownDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    await this.db.query(`DELETE FROM rc_known WHERE ${MAIN_ACCOUNT} AND kind = $1 AND "valueKey" = $2`, [dto.kind, dto.key]);
    return { marked: false };
  }
  /** Read RingCentral now: a full read, unless one ran within the last minute. */
  readNow(user: User) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    return this.reads.readNow();
  }
}
