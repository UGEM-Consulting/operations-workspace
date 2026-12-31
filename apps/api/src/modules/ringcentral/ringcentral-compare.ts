import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { openMcAccounts } from '../company-accounts/accounts';
import { mcDomains } from '../google/google-sources';
import { AccountsRegisterService, registerAccess } from '../it/accounts-register';
import { answeredSince, askedOf, besides, putSaid, type Aside, type LeftHolder, type Said, type ServiceSays, type Unread, type WorkingHere } from '../it/last-read';
import { KEPT_ON, keptChanged, keptIn, keptNote, keptSeen } from '../it/kept-on';
import { leftDays, openItWork } from '../it/open-work';
import { recordedExtensions } from '../it/recorded-extensions';
import { phoneKey, phoneSqlOf } from '../onboarding/already-here';
import { NoSsn } from '../safety/pii';
import { Role, type User } from '../users/user.entity';
import { accountIs, copyShown, pausedReason, RingCentralAccounts, type RcPaused, type RcSource } from './ringcentral-accounts';
import { emailsWith, expectedFor, mcWithEmail, numberOf, otherCompany, ownEmailsOf, rcStatus, RingCentralReadService, type RcLineState } from './ringcentral-read';
import { ownUserOn, ringCentralSays } from './ringcentral-says';

export const RC_COMPARE_KINDS = ['LEFT_ENABLED', 'NOT_IN_RC', 'DISABLED_WORKING', 'ON_OTHER_USER', 'EXT_DIFFERS', 'NOT_RECORDED', 'TWO_ACCOUNTS', 'NOBODY_HERE'] as const;
export type RcCompareKind = (typeof RC_COMPARE_KINDS)[number];
/** An account as the page names it: the MC's connection. */
const ACCOUNT = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export class RcReadDto {
  /** One account, or every one that may be read (all). */
  @Matches(/^(all|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/, { message: 'Reload the page, then try again.' }) account!: string;
}
export class RcUnknownDto {
  @IsIn(RC_COMPARE_KINDS) kind!: RcCompareKind;
  /** The number's key: digits only (phoneKey); for a leaver's own user (ownUser), the user's id, digits too. */
  @Matches(/^\d{4,15}$/) key!: string;
  /** The row's account. */
  @Matches(ACCOUNT, { message: 'Reload the page, then try again.' }) account!: string;
}
export class RcKnownDto extends RcUnknownDto {
  @IsString() @MaxLength(500) @NoSsn() note!: string;
  /** The row's `seen`, as the page showed it: a difference that changed meanwhile is refused, never marked unseen. */
  @Matches(/^[0-9a-f]{64}$/) seen!: string;
}
/** What RingCentral says: the user with the number, or null (none, or not checked). */
type RcSays = { state: RcLineState; extension: string | null; name: string | null; email: string | null } | null;
/** here: who the number is recorded for (a dispatch record, or an active staff sign-in). leftOn: a leaver's last day. */
export interface RcHere { memberId?: string; userId?: string; name: string; status: string; leftOn: string | null; removalId: string | null; setupId: string | null }
export interface RcCompareRow {
  kind: RcCompareKind | 'MATCHING' | 'NOT_CHECKED'; key: string; number: string; extension: string | null; here: RcHere | null;
  /** The account the row is of, where its mark is kept; null when it was checked in none. */
  account: string | null;
  /** In two accounts: what each of them says (the row shows under each, counted once in All). */
  sides?: { account: string; rc: RcSays }[];
  rc: RcSays;
  /** Not in RingCentral: the number the recorded extension's user has instead. */
  extensionHas: string | null;
  /** Not checked: at another company, no company email recorded, or no account known to have it. mcName: the MC expected to have it, whose account isn't read. */
  reason: 'OTHER_COMPANY' | 'NO_EMAIL' | 'NO_ACCOUNT' | null;
  mcName?: string;
  /** IT recorded it as the company's own line. */
  companyLine: boolean;
  /** Working people who use the number without holding it (section 35). */
  usedBy: string[];
  /** Slice 8: on, and it isn't the one its holder, who works here, should use: a finished removal lists it (Left, still enabled), or they have another one now (Matching, listed first). */
  aside?: Aside['why'];
  /** Section 99: a leaver's own user that is still on, while the number recorded for them isn't on it. The row is the user's (its key is the user's id); number: the one recorded. */
  ownUser?: true;
  /** With ownUser: the number is on that user after all, and recorded for someone working here now. */
  onIt?: true;
  /** What a mark is kept for: a hash of RingCentral's side and the record's, so it holds no name or email. */
  seen: string;
  known: { note: string; by: string | null; at: Date } | null;
}
/** One account's last read, and the domain its people's company emails are at. */
interface Copy { key: string; mcId: string; mcName: string; /** When its last good read began. */ readFrom: Date; /** Every user was read, not only staging's test users. */ complete: boolean; domain: string | undefined; userBy: Map<string, CopyUser>; numberBy: Map<string, CopyNumber>; emails: Set<string>; byExtension: Map<string, CopyUser>; numbers: CopyNumber[] }
/** One row of the page: its account and its key. */
const rowKey = (row: { account: string | null; key: string }) => `${row.account}:${row.key}`;
/** The kind a row's mark is kept under: a replaced one is kept on from the register (section 99, slice 9), a difference is marked here. */
const markKind = (row: Pick<RcCompareRow, 'kind' | 'aside'>) => row.aside === 'REPLACED' ? KEPT_ON : row.kind;
interface CopyUser { id: string; extension: string | null; name: string | null; email: string | null; status: string; readAt: Date }
interface CopyNumber { numberKey: string; usageType: string; userId: string | null }
const READERS = [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN];
type RegisterRead = Awaited<ReturnType<AccountsRegisterService['register']>>;

/**
 * Section 85, slice 3, and section 89, slice 2b: Accounts register › Compared with RingCentral. Every number recorded here (the
 * register's own rule for who holds it) against the latest read of the MC's account it is in. It only shows: a record is corrected where it lives, and RingCentral in its Admin Portal.
 */
@Injectable()
export class RingCentralCompareService implements OnModuleInit {
  private readonly logger = new Logger(RingCentralCompareService.name);
  constructor(private readonly db: DataSource, private readonly sources: RingCentralAccounts, private readonly reads: RingCentralReadService,
    private readonly register: AccountsRegisterService, private readonly config: ConfigService) {}

  onModuleInit() {
    // Each good full read ends the marks it proves over. A failure here never fails the read.
    this.reads.afterRead = source => this.endMarks(source).catch(() => this.logger.warn('RingCentral marks were not cleared after a read'));
    this.reads.stillOn = id => this.stillOn(id);
  }
  /** Deletes one account's marks whose difference changed or went away, so an old one never hides it when it comes back and no note stays unseen. */
  private async endMarks({ id }: RcSource) {
    const marks: { id: string; kind: string; valueKey: string; fingerprint: string }[] = await this.db.query(`SELECT id, kind, "valueKey", fingerprint FROM rc_known WHERE ${accountIs(id)}`);
    if (!marks.length) return;
    const { rows, waiting } = await this.look(await this.sources.connections()), now = new Set(rows.filter(row => row.account === id).map(row => `${markKind(row)}:${row.key}:${row.seen}`));
    // With its fingerprint: one marked again meanwhile stays. One kept on whose holder has a setup or move open is judged at the first read after it.
    for (const mark of marks) if (!(mark.kind === KEPT_ON && waiting.has(mark.valueKey)) && !now.has(`${mark.kind}:${mark.valueKey}:${mark.fingerprint}`)) await this.db.query(`DELETE FROM rc_known WHERE ${accountIs(id)} AND id = $1 AND fingerprint = $2`, [mark.id, mark.fingerprint]);
  }

  /** Section 99: one account's stored users that are a leaver's and still on, whom its copy keeps when it is emptied: "still on" never turns into "off" by losing its read. */
  private async stillOn(id: string): Promise<string[]> {
    const { rows, userOf } = await this.look((await this.sources.connections()).filter(source => source.id === id), { stored: true });
    return [...new Set(rows.flatMap(row => row.kind === 'LEFT_ENABLED' ? userOf.get(rowKey(row))?.id ?? [] : []))];
  }
  /** Section 99, slice 2: the same pass for the Accounts register, which has read itself already: what RingCentral says of each leaver's number, and every leaver's user that is on. */
  async registerSays(user: User, read: RegisterRead): Promise<ServiceSays> {
    if (!READERS.includes(user.role) || user.emergency) throw new NotFoundException();
    const sources = await this.sources.connections(), { rows, said, userOf, unread, companies } = await this.look(sources, { read });
    const extra: NonNullable<ServiceSays['extra']> = [], stillOn = rows.filter(row => row.kind === 'LEFT_ENABLED');
    const extraOf = (row: RcCompareRow, readAt: Date, ended: Unread | null) => ({ id: rowKey(row), key: phoneKey(row.number)!, number: row.number, extension: row.rc!.extension, memberId: row.here!.memberId!, name: row.here!.name, leftOn: row.here!.leftOn, ended,
      state: row.rc!.state as Said['state'], readAt, known: row.known, account: row.account!, ownUser: !!row.ownUser && !row.onIt });
    for (const row of stillOn) {
      const key = phoneKey(row.number)!, theirs = userOf.get(rowKey(row))!, known = row.known, id = rowKey(row), extension = row.rc!.extension, state = row.rc!.state as Said['state'];
      putSaid(said, key, { says: 'ON', state, readAt: theirs.readAt, mcName: sources.find(source => source.id === row.account)!.mcName, account: row.account!, known, row: id, ...(row.ownUser ? { ownUser: { extension } } : {}) });
      // On in two accounts: known only once both are.
      const has = said.get(key)!;
      if (has.row === id) has.known = stillOn.every(other => other.key !== row.key || other.known) ? known : null;
      extra.push(extraOf(row, theirs.readAt, null));
    }
    for (const key of new Set(rows.flatMap(row => row.aside === 'REPLACED' ? [row.key] : []))) Object.assign(said.get(key)!, keptIn(rows.filter(row => row.key === key && row.aside === 'REPLACED')));
    // An account whose copy has ended keeps only the leavers' users that were still on: which account it was says why nothing is read.
    const ended = sources.filter(source => !copyShown(source)), last = ended.length ? await this.look(ended, { read, stored: true }) : null, lastOn = new Map<string, Unread>(), itself = new Set<string>();
    for (const row of last?.rows ?? []) if (row.kind === 'LEFT_ENABLED') {
      const source = ended.find(one => one.id === row.account)!, why: Unread = { why: source.checksOn ? 'NOT_AGAIN' : 'CHECKS_OFF', mcName: source.mcName };
      lastOn.set(phoneKey(row.number)!, why); if (!row.ownUser || row.onIt) itself.add(phoneKey(row.number)!);
      extra.push(extraOf(row, last!.userOf.get(rowKey(row))!.readAt, why));
    }
    const mcOf = (account: string | null) => { const source = sources.find(one => one.id === account); return source ? { id: source.mcId, name: source.mcName } : null; };
    return { said, extra, companies, mcOf,
      outside: rows.filter(row => row.kind === 'NOBODY_HERE').map(row => ({ value: row.number, state: row.rc!.state as Said['state'], account: row.account!, known: !!row.known, former: null, moved: row.here?.name ?? null })), unread: key => lastOn.get(key) ?? unread.get(key) ?? { why: 'NO_ACCOUNT', mcName: null }, seenOn: new Set(lastOn.keys()), ownSeen: new Set([...lastOn.keys()].filter(key => !itself.has(key))),
      reads: sources.map(source => ({ mcName: source.mcName, on: source.checksOn, goodAt: source.lastGoodReadAt, failing: source.checksOn && (!!pausedReason(source) || !!source.lastFailureCode) })) };
  }

  /** The accounts compared: the checks are on, and there is a good read (a refused one shows its last). stored: whatever is kept of each. */
  private async copies(sources: RcSource[], domains: Map<string, { id: string }>, stored: boolean): Promise<Copy[]> {
    return Promise.all(sources.filter(source => stored || copyShown(source)).map(async source => {
      const mine = accountIs(source.id);
      const users: CopyUser[] = await this.db.query(`SELECT id, extension, name, email, status, "readAt" FROM rc_directory_users WHERE ${mine}`);
      const numbers: CopyNumber[] = await this.db.query(`SELECT "numberKey", "usageType", "userId" FROM rc_numbers WHERE ${mine} ORDER BY "numberKey"`);
      return { key: source.id, mcId: source.mcId, mcName: source.mcName, readFrom: new Date((source.lastGoodReadAt?.getTime() ?? 0) - (source.lastReadMs ?? 0)), complete: !source.account?.onlyEmails.length, numbers, domain: [...domains].find(([, mc]) => mc.id === source.mcId)?.[0],
        userBy: new Map(users.map(user => [user.id, user])), numberBy: new Map(numbers.map(number => [number.numberKey, number])), emails: new Set(users.flatMap(user => user.email ?? [])), byExtension: new Map(users.filter(user => user.extension).map(user => [user.extension!, user])) };
    }));
  }
  /** Each number against the account it is in, or, in none of those read, the one it is expected in. One that two hold is one row. */
  private async rows(sources: RcSource[]) { return (await this.look(sources)).rows; }
  /** said: what the read says of each number only people who left hold, by its key; unread: why none does. userOf: the user behind each "Left, still enabled" row (rowKey). */
  private async look(sources: RcSource[], { read, stored = false }: { read?: RegisterRead; stored?: boolean } = {}) {
    const said = new Map<string, Said>(), unread = new Map<string, Unread>(), userOf = new Map<string, CopyUser>(), waiting = new Set<string>();
    const domains = await mcDomains(this.db), copies = await this.copies(sources, domains, stored);
    if (stored ? !copies.some(copy => copy.userBy.size) : !copies.length && !read) return { rows: [] as RcCompareRow[], said, unread, userOf, waiting, companies: new Map<string, { id: string; name: string }[]>() };
    const { accounts, waiting: waits } = read ?? await this.register.register(), openAt = await openMcAccounts(this.db);
    const extensions = await recordedExtensions(this.db);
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
    // Every account's, each found under its own.
    const marks = new Map((await this.db.query(`SELECT k."connectionId"::text AS account, k.kind, k."valueKey", k.fingerprint, k.note, k."markedAt", u."firstName" || ' ' || u."lastName" AS by FROM rc_known k LEFT JOIN users u ON u.id = k."markedBy" WHERE k."connectionId" IS NOT NULL`) as
      { account: string; kind: string; valueKey: string; fingerprint: string; note: string; markedAt: Date; by: string | null }[]).map(mark => [`${mark.account}:${mark.kind}:${mark.valueKey}`, mark]));
    // The company emails recorded for each person, and who holds each: whose user a RingCentral email is.
    const emailsOf = new Map<string, string[]>(), ownEmails = ownEmailsOf(accounts), holdersOf = new Map<string, { memberId: string; name: string; status: string }[]>();
    for (const account of accounts) if (account.kind === 'EMAIL') {
      const email = account.value.trim().toLowerCase();
      holdersOf.set(email, account.holders);
      for (const holder of account.holders) emailsOf.set(holder.memberId, [...emailsOf.get(holder.memberId) ?? [], email]);
    }

    const workNow: WorkingHere = { staff: email => staff.has(email), holds: email => (holdersOf.get(email) ?? []).some(holder => holder.status !== 'LEFT') };
    // The numbers recorded for each leaver, one nobody has answered for first.
    const leftNumbers = new Map<string, { key: string; holder: LeftHolder & { name: string } }[]>();
    for (const account of accounts) if (account.kind === 'NUMBER') for (const holder of account.holders) {
      const key = phoneKey(account.value);
      if (key && holder.status === 'LEFT') leftNumbers.set(holder.memberId, [...leftNumbers.get(holder.memberId) ?? [], { key, holder }].sort((a, b) => Number(b.holder.open) - Number(a.holder.open) || a.key.localeCompare(b.key)));
    }
    /** Whether IT answered for every number of a leaver after their user was read: the next read says whether the user is still on. */
    const userAnswered = (memberId: string, user: CopyUser) => answeredSince((leftNumbers.get(memberId) ?? []).map(({ holder }) => holder), user.readAt);

    const rows: RcCompareRow[] = [];
    // A leaver's users already listed, and the users a company line is on: neither is listed again as someone's own.
    const listedUsers = new Set<string>();
    const withMark = (row: Omit<RcCompareRow, 'known'>): RcCompareRow => {
      const mark = marks.get(`${row.account}:${markKind(row)}:${row.key}`);
      return { ...row, known: mark?.fingerprint === row.seen ? { note: mark.note, by: mark.by, at: mark.markedAt } : null };
    };
    const add = (row: Omit<RcCompareRow, 'known' | 'seen'>, hereState: string, userId: string | null, kept?: string) => {
      if (userId && (row.kind === 'LEFT_ENABLED' || row.companyLine)) listedUsers.add(`${row.account}:${userId}`);
      if (userId && row.kind === 'LEFT_ENABLED') userOf.set(rowKey(row), copies.find(copy => copy.key === row.account)!.userBy.get(userId)!);
      // A mark holds until RingCentral (its user, or whose user it is) or the record changes.
      const seen = kept ?? createHash('sha256').update(JSON.stringify([row.kind, userId, row.rc?.state, row.rc?.extension, row.rc?.name, row.rc?.email, hereState, row.here?.memberId ?? row.here?.userId, row.extension])).digest('hex');
      rows.push(withMark({ ...row, seen }));
    };
    const says = (copy: Copy | null, userId: string | null | undefined): RcSays => {
      const user = userId ? copy?.userBy.get(userId) : undefined;
      return user ? { state: rcStatus(user.status), extension: user.extension, name: user.name, email: user.email } : null;
    };
    const mainDomain = this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN');
    // ownUser: the user a recorded number of theirs is on. judged: a leaver's, whose number's own row has said what there is to say.
    const recorded = new Set<string>(), ownUser = new Set<string>(), judged = new Set<string>();
    /** The MC's account a number none of them has is expected in: that of their open account there or of their email's domain, else the one whose read has an email of theirs. */
    const expected = (key: string, holders: (typeof accounts)[number]['holders'], byRead: boolean) => {
      const mc = expectedFor(key, holders, { openAt, domains, ownEmails }), emails = byRead ? holders.flatMap(holder => emailsWith(holder, ownEmails)) : [];
      return { mc, theirs: mc ? copies.find(one => one.mcId === mc.id) : mcWithEmail(copies.filter(one => emails.some(email => one.emails.has(email)))) };
    };
    // Always in one order, so a mark's hash never turns on which holder the database listed first.
    const compareEntry = (entry: (typeof accounts)[number], key: string, copy: Copy | null) => {
      const held = copy?.numberBy.get(key), rc = says(copy, held?.userId), userId = held?.userId ?? null;
      // A leaver's closed account at another company (section 88) holds the number only while its user is still theirs; else it is
      // that user's, and the loop over RingCentral's own numbers below says whose.
      const account = { ...entry, holders: entry.holders.filter(holder => !holder.closedAccount || !rc?.email || emailIsOf(holder.memberId, rc.email)).sort((a, b) => a.memberId.localeCompare(b.memberId)) };
      if (entry.holders.length && !account.holders.length && !entry.users.length && !entry.mailbox) return;
      if (copy) recorded.add(`${copy.key}:${key}`);
      // A company line recorded before its last holder left says nothing about their user, also once their removal is finished.
      const state = account.state === 'MAILBOX' && account.holders.length && !account.mailbox?.answers ? 'CLOSED' : account.state;
      // Of several who left: whose user it is by its email, then one still open, then the latest to leave.
      const rank = (holder: { memberId: string; closed: boolean }) => (rc?.email && emailIsOf(holder.memberId, rc.email) ? 0 : 2) + (holder.closed ? 1 : 0);
      const left = account.holders.filter(holder => holder.status === 'LEFT').sort((a, b) => rank(a) - rank(b) || (leftOn.get(b.memberId) ?? '').localeCompare(leftOn.get(a.memberId) ?? ''));
      const working = account.holders.filter(holder => holder.status !== 'LEFT'), person = working[0] ?? (state === 'NO_OWNER' ? account.users[0] : undefined) ?? left[0] ?? account.users[0];
      const at = person ? work.get(person.memberId) : undefined;
      if (userId) for (const holder of account.holders) { ownUser.add(`${copy!.key}:${holder.memberId}:${userId}`); if (!working.length) judged.add(`${copy!.key}:${holder.memberId}:${userId}`); }
      // Slice 8: also one of someone working here that they aren't meant to use now. Only what others here have makes it someone else's, or, for a replaced one, their main number being on the same user: turning that user off would stop their work.
      const aside = account.aside ?? null, asked = askedOf({ state, holders: account.holders, aside }), lone = !!asked, leaver = left[0];
      const same = aside?.why === 'REPLACED' && userId ? aside.people.find(one => one.main && copy!.numberBy.get(one.main)?.userId === userId) : undefined;
      const hereNow = besides(workNow, aside, (email, people) => (holdersOf.get(email) ?? []).some(holder => holder.status !== 'LEFT' && !people.has(holder.memberId)), (email, people) => (holdersOf.get(email) ?? []).some(holder => people.has(holder.memberId)));
      const judgedAs = asked && held ? ringCentralSays(asked, { held: true, user: rc, readAt: rc ? copy!.userBy.get(userId!)!.readAt : copy!.readFrom, complete: true }, hereNow) : null;
      const verdict = judgedAs && same && judgedAs.says === 'ON' ? { says: 'SOMEONE_ELSE' as const, now: null } : judgedAs;
      if (verdict) {
        const who = verdict.now === 'STAFF' ? staff.get(rc!.email!)?.name : verdict.now === 'HERE' ? holdersOf.get(rc!.email!)?.find(holder => holder.status !== 'LEFT' && !aside?.people.some(one => one.memberId === holder.memberId))?.name : verdict !== judgedAs ? same?.name : undefined;
        putSaid(said, key, { says: verdict.says, state: rc ? rc.state as Said['state'] : 'NO_USER', readAt: rc ? copy!.userBy.get(userId!)!.readAt : copy!.readFrom, mcName: copy!.mcName, account: copy!.key, row: `${copy!.key}:${key}`, ...(who ? { now: { name: who, by: 'USER' } } : {}) });
      } else if (lone && !stored) {
        // In none of those read: gone only when it is known whose account it was in, and all of that one was read.
        const { mc, theirs } = expected(key, account.holders, true);
        if (theirs?.complete) putSaid(said, key, { says: ringCentralSays(asked, { held: false, user: null, readAt: theirs.readFrom, complete: true }, hereNow).says, state: 'NOT_FOUND', readAt: theirs.readFrom, mcName: theirs.mcName, account: theirs.key });
        else if (theirs) unread.set(key, { why: 'TEST_USERS', mcName: theirs.mcName });
        else if (mc) { const source = sources.find(one => one.mcId === mc.id); unread.set(key, { why: !source ? 'NO_ACCOUNT' : source.checksOn ? 'NOT_READ' : 'CHECKS_OFF', mcName: mc.name }); }
      }
      const extension = person ? extensions.get(`${person.memberId}:${key}`) ?? null : null;
      const row: Omit<RcCompareRow, 'kind' | 'known' | 'seen'> = { account: copy?.key ?? null, key, number: numberOf(key), extension, rc, extensionHas: null, reason: null, companyLine: state === 'MAILBOX', usedBy: account.users.map(user => user.name),
        here: person ? { memberId: person.memberId, name: person.name, status: 'status' in person ? person.status : 'ACTIVE', leftOn: leftOn.get(person.memberId) ?? null, removalId: at?.removalId ?? null, setupId: at?.setupId ?? null } : null };
      const put = (kind: RcCompareRow['kind'], over: Partial<typeof row> = {}) => add({ ...row, ...over, kind }, state, userId, over.aside === 'REPLACED' ? keptSeen([userId, rc?.state, rc?.extension, rc?.name, rc?.email], aside!, entry.holders) : undefined);
      if (!held) {
        // Someone who left and no user has their number: nobody can use it, as on their removal (the register still lists it). A company line nobody holds or uses may be a queue's.
        if (!working.length && !account.users.length && (!row.companyLine || !account.holders.length)) return;
        if (state === 'CLOSED' || working.some(holder => work.get(holder.memberId)?.pending.includes('RINGCENTRAL'))) return;
        // Missing only from an account that is read and known to be theirs: the MC's of their account there or their email's domain, else the one MC whose read has the email of someone working here.
        const emails = account.holders.flatMap(holder => emailsOf.get(holder.memberId) ?? []);
        const elsewhere = working.length > 0 && working.every(holder => holder.sources.every(source => source === 'OTHER_COMPANY'));
        const { mc, theirs } = expected(key, working.length ? working : account.holders, working.length > 0);
        const ofMain = !mc && !elsewhere && emails.some(email => !otherCompany(email, mainDomain));
        if (!theirs) { put('NOT_CHECKED', mc ? { reason: 'OTHER_COMPANY', mcName: mc.name } : { reason: ofMain || row.companyLine ? 'NO_ACCOUNT' : elsewhere || emails.length ? 'OTHER_COMPANY' : 'NO_EMAIL' }); return; }
        // Gone is what one they aren't meant to use should be.
        if (aside) return;
        const instead = extension ? theirs.byExtension.get(extension) : undefined;
        put('NOT_IN_RC', { account: theirs.key, extensionHas: instead ? theirs.numbers.filter(number => number.userId === instead.id).map(number => numberOf(number.numberKey))[0] ?? null : null });
      } else if (row.companyLine) put('MATCHING');
      else if (aside && (!verdict?.now || rc?.state === 'DISABLED')) put(verdict?.says === 'ON' && aside.why === 'TURNED_OFF' ? 'LEFT_ENABLED' : 'MATCHING', verdict?.says === 'ON' ? { aside: aside.why } : {});
      else if (verdict && rc && rc.state !== 'DISABLED') {
        const { says: what, now } = verdict;
        // The user may be someone else's by now: a staff member's (theirs, nothing to do) or a working dispatcher's (not recorded for them yet).
        if (now === 'STAFF') { const person = staff.get(rc.email!)!; put('MATCHING', { here: { userId: person.id, name: person.name, status: person.role, leftOn: null, removalId: null, setupId: null } }); }
        else if (now === 'HERE') put('ON_OTHER_USER');
        // Named by who left, also when someone here is recorded as using it.
        else if (what === 'ON') { const at = work.get(leaver.memberId); put('LEFT_ENABLED', { here: { memberId: leaver.memberId, name: leaver.name, status: leaver.status, leftOn: leftOn.get(leaver.memberId) ?? null, removalId: at?.removalId ?? null, setupId: at?.setupId ?? null } }); }
      }
      else if (!working.length) { if (state !== 'CLOSED') put('MATCHING'); }
      else if (rc?.state === 'DISABLED') { if (!working.some(holder => { const w = work.get(holder.memberId); return w?.removing || w?.removed || w?.pending.includes('RINGCENTRAL'); })) put('DISABLED_WORKING'); }
      else {
        const own = working.flatMap(holder => emailsOf.get(holder.memberId) ?? []), email = rc?.email ?? null;
        // Someone else's user: its email is recorded here for another person, or it is an address this person doesn't have at their own company domain: the MC's or the main one (its people are in MCs' accounts).
        const others = email && !own.includes(email) && !working.some(holder => emailIsOf(holder.memberId, email)) && ((holdersOf.get(email) ?? []).length > 0 || [copy!.domain, mainDomain].some(domain => domain && !otherCompany(email, domain) && own.some(one => !otherCompany(one, domain))));
        if (others) put('ON_OTHER_USER');
        else if (rc && extension && rc.extension !== extension) put('EXT_DIFFERS');
        else put('MATCHING');
      }
    };
    // Slice 5: whose RingCentral has each number, or, in none, the one MC whose read has an email of theirs.
    const companies = new Map<string, { id: string; name: string }[]>();
    for (const entry of accounts) {
      const key = entry.kind === 'NUMBER' ? phoneKey(entry.value) : null;
      if (!key) continue;
      const holding = copies.filter(copy => copy.numberBy.has(key)), theirs = holding.length ? holding : [expected(key, entry.holders, true).theirs ?? []].flat();
      if (waits.has(`NUMBER:${key}`)) waiting.add(key);
      companies.set(key, theirs.map(copy => ({ id: copy.mcId, name: copy.mcName })));
      for (const copy of holding.length ? holding : [null]) compareEntry(entry, key, copy);
    }
    for (const copy of copies) for (const number of copy.numbers) {
      if (number.usageType !== 'DirectNumber' || recorded.has(`${copy.key}:${number.numberKey}`)) continue;
      const rc = says(copy, number.userId);
      if (!rc || rc.state === 'DISABLED') continue;
      // Office staff have a sign-in here and no dispatch record: theirs is known, not nobody's.
      const person = rc.email ? staff.get(rc.email) : undefined;
      // A dispatcher's own user, by its company email, whose number was never recorded: theirs, never offered as a company line
      // (that would stop every later check of it). Left: still enabled. A setup whose step is open: IT is still doing it.
      const theirs = rc.email ? holdersOf.get(rc.email) ?? [] : [], closed = closedElsewhere.get(number.numberKey) ?? [];
      // Only while the user is still theirs: a number given to someone else since is that user's.
      const moved = rc.email ? closed.find(entry => emailIsOf(entry.memberId, rc.email!)) : closed[0];
      const holder = theirs.find(entry => entry.status !== 'LEFT') ?? theirs[0] ?? (moved?.status === 'LEFT' ? moved : undefined);
      // Not activated yet, or a status the workspace doesn't know: listed only for someone who left (they could still sign in).
      if (rc.state !== 'ENABLED' && (person || holder?.status !== 'LEFT')) continue;
      // Closed on their move, while its user keeps an email they still have: IT turns it off, nobody records it again.
      if (!person && holder && !(moved && moved.status !== 'LEFT' && moved.memberId === holder.memberId)) {
        const at = work.get(holder.memberId);
        if (at?.pending.includes('RINGCENTRAL')) continue;
        // Another number of a user whose number is recorded: a record holds one, so there is nothing to put right (a leaver's user is listed once).
        const second = ownUser.has(`${copy.key}:${holder.memberId}:${number.userId}`);
        if (holder.status === 'LEFT' && (second || listedUsers.has(`${copy.key}:${number.userId}`) || userAnswered(holder.memberId, copy.userBy.get(number.userId!)!))) continue;
        add({ account: copy.key, kind: holder.status === 'LEFT' ? 'LEFT_ENABLED' : second ? 'MATCHING' : 'NOT_RECORDED', key: number.numberKey, number: numberOf(number.numberKey), extension: null, rc, extensionHas: null, reason: null, companyLine: false, usedBy: [],
          here: { memberId: holder.memberId, name: holder.name, status: holder.status, leftOn: leftOn.get(holder.memberId) ?? null, removalId: moved ? null : at?.removalId ?? null, setupId: at?.setupId ?? null } }, 'NONE', number.userId);
        continue;
      }
      add({ account: copy.key, kind: person ? 'MATCHING' : 'NOBODY_HERE', key: number.numberKey, number: numberOf(number.numberKey), extension: null, rc, extensionHas: null, reason: null, companyLine: false, usedBy: [],
        here: person ? { userId: person.id, name: person.name, status: person.role, leftOn: null, removalId: null, setupId: null } : moved ? { ...moved, leftOn: null, removalId: null, setupId: null } : null }, 'NONE', number.userId);
    }
    // A leaver's own user that is still on while the number recorded for them is off, on someone else's user or gone: they can still use it. Once per user.
    for (const copy of copies) for (const user of copy.userBy.values()) {
      const rc = says(copy, user.id)!;
      if (!rc.email || listedUsers.has(`${copy.key}:${user.id}`)) continue;
      const theirs = [...leftNumbers].filter(([memberId]) => ownUserOn(rc, email => emailIsOf(memberId, email), workNow) && !judged.has(`${copy.key}:${memberId}:${user.id}`) && !userAnswered(memberId, user))
        .sort(([a], [b]) => (leftOn.get(b) ?? '').localeCompare(leftOn.get(a) ?? '') || a.localeCompare(b))[0];
      if (!theirs) continue;
      // One of their numbers may still be on it, though recorded for someone here now; else the first: its row says it isn't there.
      const [memberId, numbers] = theirs, at = work.get(memberId), on = numbers.find(({ key }) => copy.numberBy.get(key)?.userId === user.id), { key, holder } = on ?? numbers[0];
      add({ ...(on ? { onIt: true as const } : {}), account: copy.key, kind: 'LEFT_ENABLED', key: user.id, number: numberOf(key), extension: null, rc, extensionHas: null, reason: null, companyLine: false, usedBy: [], ownUser: true,
        here: { memberId, name: holder.name, status: 'LEFT', leftOn: leftOn.get(memberId) ?? null, removalId: at?.removalId ?? null, setupId: null } }, 'NONE', user.id);
    }
    // A number two accounts hold (moving from one to the other): one row saying what each says, until one drops it. A leaver who can
    // still use it comes first, in each account where they can.
    const byKey = new Map<string, RcCompareRow[]>();
    for (const row of rows) byKey.set(row.key, [...byKey.get(row.key) ?? [], row]);
    const merged = [...byKey].flatMap(([key, found]) => {
      const holding = copies.filter(copy => copy.numberBy.has(key));
      if (holding.length < 2) return found;
      // A replaced one still on is said the same way: its own row, under Matching, where the register's button opens it.
      const left = found.filter(row => row.kind === 'LEFT_ENABLED' || row.aside);
      if (left.length) return left;
      // Its mark is kept in one of them, always the same: the first by its id.
      const [first] = holding.map(copy => copy.key).sort((a, b) => a.localeCompare(b));
      const base = found.find(row => row.here?.memberId && row.kind === 'MATCHING') ?? found.find(row => row.here) ?? found[0], sides = holding.map(copy => ({ account: copy.key, rc: says(copy, copy.numberBy.get(key)!.userId) }));
      const seen = createHash('sha256').update(JSON.stringify(['TWO_ACCOUNTS', [...sides].sort((a, b) => a.account.localeCompare(b.account)), found.map(row => row.seen).sort()])).digest('hex');
      return [withMark({ ...base, kind: 'TWO_ACCOUNTS', account: first, sides, rc: sides.find(side => side.account === base.account)?.rc ?? sides[0].rc, extensionHas: null, reason: null, seen })];
    });
    const order = [...RC_COMPARE_KINDS, 'NOT_CHECKED', 'MATCHING'] as string[];
    return { rows: merged.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || Number(!!b.aside) - Number(!!a.aside) || a.key.localeCompare(b.key)), said, unread, userOf, waiting, companies };
  }

  /** Compared with RingCentral (IT and administrators). Before the first good read there are no rows: nothing is missing yet. */
  async compare(user: User) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    const sources = await this.sources.connections(), on = sources.filter(source => source.checksOn);
    const state = (source: RcSource) => ({ paused: pausedReason(source), refusedCode: source.refusedCode, refusedAt: source.refusedAt, lastReadAt: source.lastReadAt, lastGoodReadAt: source.lastGoodReadAt,
      failureCode: source.lastFailureCode, users: source.lastReadUsers, numbers: source.lastReadNumbers, onlyTestUsers: source.account?.onlyEmails.length ?? 0 });
    // MCs' own accounts aren't the emergency administrator's to see (section 89), and there is no other.
    const shown = user.emergency ? [] : on;
    // What an older web shows at the top, being one account's: the first with a read.
    const head = shown.find(source => source.lastGoodReadAt) ?? shown[0], top = head ? state(head) : null;
    return { on: shown.length > 0, refusedCode: top?.refusedCode ?? null, lastReadAt: top?.lastReadAt ?? null, lastGoodReadAt: top?.lastGoodReadAt ?? null, failureCode: top?.failureCode ?? null, users: top?.users ?? null, numbers: top?.numbers ?? null,
      onlyTestUsers: top?.onlyTestUsers ?? 0,
      ...registerAccess(user),
      accounts: shown.map(source => ({ key: source.id, mcName: source.mcName, ...state(source) })),
      checksOff: user.emergency ? [] : sources.filter(source => !source.checksOn).map(source => source.mcName),
      rows: user.emergency ? [] : await this.rows(sources) };
  }
  /** For the register's link and Needs you on IT's home: whether any checks are on, and how many leavers are still enabled, in every account. */
  async status(user: User) {
    const { on, rows } = await this.compare(user);
    return { on, leftEnabled: rows.filter(row => row.kind === 'LEFT_ENABLED' && !row.known).length };
  }

  /** Mark as known: keeps a difference out of Needs a look, with why, until RingCentral or the record changes. */
  async markKnown(user: User, dto: RcKnownDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    const note = dto.note.trim();
    if (!note) throw new BadRequestException('Say why this is known.');
    const row = (await this.rows(await this.sources.connections())).find(entry => entry.kind === dto.kind && entry.key === dto.key && entry.seen === dto.seen && entry.account === dto.account);
    const gone = () => new ConflictException('This difference changed or went away meanwhile, so nothing was marked. The list shows the latest.');
    if (!row) throw gone();
    await this.db.transaction(async em => {
      // The account's own row first, as every write of its copy takes it: no mark is left once its checks went off or it was removed.
      const live = await em.query(`SELECT 1 FROM rc_connections WHERE id = $1 AND "removedAt" IS NULL AND "checksOn" FOR UPDATE`, [dto.account]) as unknown[];
      if (!live.length) throw gone();
      await em.query(`INSERT INTO rc_known (kind, "valueKey", fingerprint, note, "markedBy", "connectionId") VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (kind, "valueKey", "connectionId") DO UPDATE SET fingerprint = $3, note = $4, "markedBy" = $5, "markedAt" = now()`, [dto.kind, dto.key, row.seen, note, user.id, dto.account]);
    });
    return { marked: true };
  }
  async unmarkKnown(user: User, dto: RcUnknownDto) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    await this.db.query(`DELETE FROM rc_known WHERE ${accountIs(dto.account)} AND kind = $1 AND "valueKey" = $2`, [dto.kind, dto.key]);
    return { marked: false };
  }
  /** Section 99, slice 9: Keep it on, for a replaced number, in every account that has it on together. */
  async keepOn(user: User, key: string, seen: string, text: string) {
    if (!READERS.includes(user.role) || user.emergency) throw new NotFoundException();
    const note = keptNote(text), sources = await this.sources.connections(), rows = (await this.rows(sources)).filter(row => row.key === key && row.aside === 'REPLACED');
    if (!rows.length || keptIn(rows).keep !== seen) throw keptChanged();
    await this.db.transaction(async em => {
      const ids = rows.map(row => row.account!), read = new Map(sources.map(source => [source.id, source.lastGoodReadAt?.getTime()]));
      // The accounts' own rows first, always in one order, as every write of a copy takes them. A read since then may say something else.
      const live = await em.query('SELECT id, "lastGoodReadAt" FROM rc_connections WHERE id = ANY($1) AND "removedAt" IS NULL AND "checksOn" ORDER BY id FOR UPDATE', [ids]) as { id: string; lastGoodReadAt: Date | null }[];
      if (live.length !== ids.length || live.some(one => one.lastGoodReadAt?.getTime() !== read.get(one.id))) throw keptChanged();
      for (const row of rows) await em.query(`INSERT INTO rc_known (kind, "valueKey", fingerprint, note, "markedBy", "connectionId") VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (kind, "valueKey", "connectionId") DO UPDATE SET fingerprint = $3, note = $4, "markedBy" = $5, "markedAt" = now()`, [KEPT_ON, key, row.seen, note, user.id, row.account]);
    });
    return { kept: true };
  }
  async notKeptOn(user: User, key: string) {
    if (!READERS.includes(user.role) || user.emergency) throw new NotFoundException();
    await this.db.query('DELETE FROM rc_known WHERE kind = $1 AND "valueKey" = $2', [KEPT_ON, key]);
    return { kept: false };
  }
  /**
   * Read now: a full read of one account, or of every one whose checks are on (all), unless it was read within the last minute.
   * All says what became of each; one that is paused is left out, with why.
   */
  async readNow(user: User, account: string) {
    if (!READERS.includes(user.role)) throw new NotFoundException();
    if (account !== 'all') {
      const source = await this.sources.one(account);
      if (!source) throw new ConflictException('This MC’s RingCentral connection was removed. The list shows the latest.');
      const result = await this.reads.readNow(source), now = await this.sources.one(account);
      return { ...result, users: now?.lastReadUsers ?? null, numbers: now?.lastReadNumbers ?? null };
    }
    const sources = (await this.sources.connections()).filter(source => source.checksOn);
    if (!sources.length) throw new BadRequestException('Nothing was read: every RingCentral account’s checks are off.');
    return { reads: await Promise.all(sources.map(async source => {
      const paused: RcPaused | null = pausedReason(source), named = { account: source.id, mcName: source.mcName };
      if (paused) return { ...named, read: false, paused, refusedCode: source.refusedCode };
      // Turned off or paused since it was listed: nothing was read of it, and the others still are.
      return { ...named, ...await this.reads.readNow(source).catch(() => ({ read: false, failureCode: 'FAILED' })) };
    })) };
  }
}
