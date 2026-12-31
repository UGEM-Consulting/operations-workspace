import { Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { GoogleModule } from '../google/google.module';
import { GoogleChecksService } from '../google/google.service';
import { AccountsRegisterService, ClosureDto } from '../it/accounts-register';
import { CHANGED, keyOf, type AccountKind } from '../it/account-closures';
import { ItModule } from '../it/it.module';
import { KeepOnDto, NotKeptDto } from '../it/kept-on';
import { leftDays, openItWork } from '../it/open-work';
import { askedAbout, type Aside, type Said, type ServiceSays, type Unread } from '../it/last-read';
import { RingCentralCompareService } from '../ringcentral/ringcentral-compare';
import { RingCentralModule } from '../ringcentral/ringcentral.module';
import { Role, type User } from '../users/user.entity';
import { MAIN, ofMc, readCompanies, type RegisterCompany } from './register-companies';
import { readPeople, type KnownWork } from './register-people';

const DAY_MS = 86_400_000, CONNECTION = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type Listed = Awaited<ReturnType<AccountsRegisterService['list']>>;
type ListedAccount = Listed['accounts'][number];
type RawAccount = Awaited<ReturnType<AccountsRegisterService['register']>>['accounts'][number];
export type Service = 'GOOGLE' | 'RINGCENTRAL';
/** NUMBERS_OPEN: the emergency administrator's own list, leavers' numbers by the workspace's records only. */
export type RegisterList = 'STILL_ON' | 'NUMBERS_OPEN' | 'BY_HAND' | 'FIX';
/** CLOSE: Confirm it's off, where no read can check. CLOSE_RECORD: Close the record, where the reads say it is off. NOT_CLOSED: It isn't off. KEEP_ON, NOT_KEPT_ON: Keep it on and Don't keep it on, for a replaced one (slice 9). */
export type RowButton = 'REMOVAL' | 'COMPARE' | 'MAILBOX' | 'CLOSE' | 'CLOSE_RECORD' | 'NOT_CLOSED' | 'KEEP_ON' | 'NOT_KEPT_ON';
/** What the read says, as the page may show it: no two-step, unit, exact sign-in time, or name or email RingCentral has. */
interface Read {
  service: Service; state: Said['state']; /** The account's own address, when the row's is another one of it. */ main: string | null;
  /** The day of the last Google sign-in, and whether it was after their last day. */ signedIn: string | null; signedInAfter: boolean;
  /** When it was read, only once that is more than 24 hours ago: the state then keeps its date. */ since: Date | null; at: Date;
  /** The number is off, moved or gone, and their own RingCentral user is on: its extension. */ ownUser: { extension: string | null } | null;
  /** Someone else's now: whose, and what says so. */ now: Said['now'] | null;
}
/** One leaver's row, or one of someone here that isn't theirs to use now (Aside). A row with no line keeps its own state, reason and button, as the register itself answers them. */
export interface RegisterLine {
  id: string; list: RegisterList | null;
  /** The badge: on, off by no read (OFF), or what the read calls it; null: the register's own state. */
  state: 'ON' | 'OFF' | 'SOMEONE_ELSE' | Said['state'] | null;
  read: Read | null; unread: (Omit<Unread, 'why'> & { why: Unread['why'] | 'OLD'; service: Service; since: Date | null }) | null;
  known: { note: string; by: string | null; at: Date } | null;
  /** What Keep it on sends back: the state this row shows. Only with that button. */ keep: string | null;
  /** Check by hand: what a read that has ended saw on was only the leaver's own user, not this number. */ ownSeen: boolean;
  /** People here recorded as using an account that is off. */ usedOff: boolean;
  /** Load boards people working here sign in to with this email, while it is on. */ signsIn: { name: string; board: string }[];
  /** The other half of the same account at another company is still on: turn that off first. */ half: AccountKind | null;
  /** The other half that keeps the account from being closed, whatever the row shows: on (ownUser: only the leaver's own RingCentral user is), or one no read can check. */ other: { kind: AccountKind; on: boolean; ownUser: boolean } | null;
  /** Off, while their account at this company is still open in the workspace. */ openAt: string | null;
  button: RowButton | null; menu: RowButton[];
  /** Which account to open on the compare page: its key there, never the email or number. */ account: string | null;
}
/** A leaver's RingCentral user that is on, with a number the register has no leaver's row for. removalId: their open removal, only when it lists this number. unread: set when only a copy that has ended saw it on (Check by hand). */
export interface RegisterExtra {
  id: string; memberId: string; number: string; extension: string | null; name: string; leftOn: string | null; removalId: string | null; state: Said['state']; since: Date | null; known: RegisterLine['known']; account: string | null; unread: RegisterLine['unread'];
  /** NO_RECORD: the workspace has no record of the number. RECORDED: it has, for people who left. RECORDED_HERE: it is recorded for others here (names), and still on the leaver's user. MOVED: it isn't on their user, which is still on. */
  why: 'NO_RECORD' | 'RECORDED' | 'RECORDED_HERE' | 'MOVED'; names: string[];
}
/** Slice 8: someone here signs in to a load board with an email only people who left have. id: the seat's; its row is in Records to correct. */
export interface RegisterSignIn { id: string; left: { name: string; leftOn: string | null }[] }
type Ref = { type: 'ACCOUNT' | 'EXTRA' | 'SEAT' | 'BOARD'; id: string };

/** Slice 5: an account that isn't in the workspace, as the page may show it. */
export interface RegisterOutside { service: Service; value: string; state: Said['state']; account: string; company: string; known: boolean; former: string | null; moved: string | null }

export const idOf = (account: { kind: AccountKind; value: string }) => `${account.kind}:${keyOf(account.kind, account.value)}`;
/** Each company once, the main one first. */
const sorted = (companies: RegisterCompany[]) => [...new Map(companies.map(company => [company.key, company])).values()].sort((a, b) => Number(b.key === MAIN.key) - Number(a.key === MAIN.key) || a.name.localeCompare(b.name));
const old = (at: Date, now: Date) => now.getTime() - at.getTime() > DAY_MS;

/** What is known of the other half of an account at another company. MAILBOX: IT recorded it as the company's own, so no read is asked. */
type HalfSays = Said['says'] | 'MAILBOX' | null;
/** Nothing of the leaver's left to turn off or look up in that half. */
const settled = (says: HalfSays) => says === 'OFF' || says === 'SOMEONE_ELSE' || says === 'MAILBOX';
interface Half { kind: AccountKind; says: HalfSays; ownUser?: boolean }
/** The half that keeps an account from being closed: one that is on, else one no read can check. */
const otherOf = (halves: Half[]): RegisterLine['other'] => {
  const on = halves.find(half => half.says === 'ON'), found = on ?? halves.find(half => !settled(half.says));
  return found ? { kind: found.kind, on: !!on, ownUser: !!on?.ownUser } : null;
};

/** The row of an account of someone here that isn't theirs to use now. Turned off early: on again is flagged at once, as a leaver's. Replaced: a record to correct only while a read says it is on and IT hasn't kept it on. */
function asideLine(aside: Aside, line: RegisterLine, { said, unread, seenOn, signsIn, canChange, shown }: { said: Said | undefined; unread: Unread; seenOn: boolean; signsIn: RegisterLine['signsIn']; canChange: boolean; shown: boolean }): RegisterLine {
  const says = shown ? said?.says ?? 'NOT_CHECKED' : 'NOT_CHECKED', early = aside.why === 'TURNED_OFF', service: Service = line.id.startsWith('EMAIL:') ? 'GOOGLE' : 'RINGCENTRAL';
  if (says === 'ON') {
    const known = said!.known ?? null, on: RegisterLine = { ...line, list: early ? 'STILL_ON' : known ? null : 'FIX', state: 'ON', known, signsIn, account: said!.account, button: 'COMPARE' };
    return early || !canChange ? on : { ...on, menu: [known ? 'NOT_KEPT_ON' : 'KEEP_ON', 'MAILBOX'], keep: known ? null : said!.keep ?? null };
  }
  if (says === 'OFF' || says === 'SOMEONE_ELSE') return { ...line, state: says === 'OFF' ? said!.state : 'SOMEONE_ELSE' };
  // A read that has ended saw it on after the removal: losing the read never turns it off.
  const byHand = early && shown && seenOn && says !== 'ANSWERED';
  return { ...line, list: byHand ? 'BY_HAND' : null, state: early && !byHand ? 'OFF' : null, unread: shown && (byHand || !early) ? said ? { why: 'OLD', mcName: said.mcName, service, since: said.readAt } : { ...unread, service, since: null } : null };
}
/** What one leaver's row says and offers. Pure, so every register state against every read state is one table in the tests. */
export function lineOf({ account, raw, said, unread, seenOn, ownSeen = false, others, signsIn, canChange, shown, now }: {
  account: ListedAccount; raw: RawAccount | undefined; said: Said | undefined; unread: Unread; /** A copy that has ended last saw it on. */ seenOn: boolean; ownSeen?: boolean;
  /** What the reads say of the other values of the same account at another company. */ others: Half[];
  signsIn: { name: string; board: string }[]; canChange: boolean; /** false: a number, for the emergency administrator. */ shown: boolean; now: Date;
}): RegisterLine | null {
  const holders = raw?.holders ?? [], left = holders.filter(holder => holder.status === 'LEFT');
  if (!raw?.aside && (holders.some(holder => holder.status !== 'LEFT') || !left.length)) return null;
  const says = shown ? said?.says ?? 'NOT_CHECKED' : 'NOT_CHECKED', on = says === 'ON', service: Service = account.kind === 'EMAIL' ? 'GOOGLE' : 'RINGCENTRAL';
  // A company mailbox, or one IT kept open for someone here, is only ever a leaver's again when a compare page says so too.
  if (!on && !raw?.aside && !askedAbout(account.state)) return null;
  const users = account.users.length > 0, lastDay = account.holders.map(holder => holder.leftOn ?? '').sort().at(-1) || null;
  const line: RegisterLine = { id: idOf(account), list: null, state: null, read: null, unread: null, known: null, keep: null, ownSeen: false, usedOff: false, signsIn: [], half: null, other: null, openAt: null, button: null, menu: [], account: null };
  line.other = otherOf(others);
  // The open removal that lists it: IT finishes it there, whatever the read says.
  const listed = (account.reason === 'ON_REMOVAL' || account.reason === 'USED_HERE') && !!account.removalId, confirmed = !!account.closure?.id, removed = left.some(holder => holder.closed);
  if (said && shown && says !== 'NOT_CHECKED' && says !== 'ANSWERED') // The address and the sign-in day only while it is theirs and on: on someone else's account they are that person's.
    line.read = { service, state: said.state, main: on ? said.main ?? null : null, signedIn: on ? said.signedIn ?? null : null, signedInAfter: on && !raw?.aside && !!said.signedIn && !!lastDay && said.signedIn > lastDay,
    since: old(said.readAt, now) ? said.readAt : null, at: said.readAt, ownUser: said.ownUser ?? null, now: said.now ?? null };
  if (raw?.aside) return asideLine(raw.aside, { ...line, other: null }, { said, unread, seenOn, signsIn, canChange, shown });
  const allowed = (...items: (RowButton | false)[]) => items.filter((item): item is RowButton => !!item && (canChange || item === 'REMOVAL' || item === 'COMPARE'));
  const offer = (button: RowButton | false, ...menu: (RowButton | false)[]) => { const [first] = allowed(button); line.button = first ?? null; line.menu = allowed(...menu).filter(item => item !== first); };
  if (on) {
    Object.assign(line, { list: 'STILL_ON', state: 'ON', known: said!.known ?? null, signsIn, account: said!.account });
    // Nothing here hides it by saying it is off. As a company mailbox it leaves the list, unless a removal lists it.
    if (listed) offer('REMOVAL');
    else offer('COMPARE', confirmed && 'NOT_CLOSED', !removed && account.reason !== 'CLOSED_ELSEWHERE' && 'MAILBOX');
    return line;
  }
  if (says === 'SOMEONE_ELSE') { line.state = 'SOMEONE_ELSE'; if (listed) offer('REMOVAL'); return line; }
  if (says === 'OFF') {
    line.state = said!.state;
    if (users) { line.list = 'FIX'; line.usedOff = true; if (listed) offer('REMOVAL'); return line; }
    if (listed) { offer('REMOVAL'); return line; }
    // Also on a row a finished removal closed: an administrator can have opened that record again since.
    line.openAt = account.closing?.companies[0]?.company ?? null;
    // Its record at another company is still open. Only once the reads say everything on it is off: a half they can't check has its own row and button.
    if (line.openAt && !line.other) offer('CLOSE_RECORD');
    return line;
  }
  // No read says. An answer counts, unless a read that has ended saw it on after that answer.
  const lastOn = shown && seenOn && says !== 'ANSWERED';
  if (account.state === 'NO_OWNER' && !lastOn) { line.list = 'FIX'; offer(account.canRecordMailbox && 'MAILBOX'); return line; }
  if (account.state === 'CLOSED' && !lastOn) { line.state = 'OFF'; offer(confirmed && 'NOT_CLOSED'); return line; }
  if (!shown) { line.list = 'NUMBERS_OPEN'; offer(!!account.removalId && 'REMOVAL'); return line; }
  line.list = 'BY_HAND'; line.ownSeen = lastOn && ownSeen;
  line.unread = said ? { why: 'OLD', mcName: said.mcName, service, since: said.readAt } : { ...unread, service, since: null };
  if (listed) { offer('REMOVAL'); return line; }
  if (users) { offer(account.canRecordMailbox && 'MAILBOX'); return line; }
  line.half = line.other?.on ? line.other.kind : null;
  if (line.half) return line;
  offer(account.closing ? 'CLOSE' : account.canRecordMailbox && 'MAILBOX', !!account.removalId && 'REMOVAL', account.canRecordMailbox && 'MAILBOX', confirmed && 'NOT_CLOSED');
  return line;
}

/**
 * Why Confirm it's off or Close the record is refused, in the words of the 409; null when the row offers it: lineOf decides, so the
 * button and the save can't differ, and this says why a row no longer offers what a window opened earlier asks. other: worked out again
 * in the save, also for a row with no line (a company mailbox since). An account answered for meanwhile is answered again: the last answer counts (section 87).
 */
export function readRefusal(kind: AccountKind, line: Pick<RegisterLine, 'state' | 'read' | 'button'> | undefined, other: RegisterLine['other'], recordOnly: boolean): string | null {
  const name = (of: AccountKind) => of === 'EMAIL' ? 'Google' : 'RingCentral', word = (of: AccountKind) => of === 'EMAIL' ? 'email' : 'number', ownUser = 'RingCentral says their own user is still on. Disable it there first.';
  if (line?.button === (recordOnly ? 'CLOSE_RECORD' : 'CLOSE')) return null;
  if (line?.state === 'ON') return line.read?.ownUser ? ownUser : `${name(kind)} says it is still on. Turn it off there first.`;
  if (other?.on) return other.ownUser ? ownUser : `${name(other.kind)} says its ${word(other.kind)} is still on. Turn that off first.`;
  if (!recordOnly) return line?.read ? `${name(kind)} checks this account now. Close this window to see what it says.` : null;
  if (!line?.read) return line?.button === 'CLOSE' ? 'The workspace can’t check it now. Use Confirm it’s off.' : CHANGED;
  return other ? `The workspace can’t check its ${word(other.kind)}. Use Confirm it’s off on the ${word(other.kind)}’s row.` : CHANGED;
}

/** One account still on, as the window before checks go off names it: what its row on the register shows. after: where it goes; GONE: nowhere, only that connection had it; KEPT: a company line or a colleague's, which the register then asks nothing about. */
export interface TurningOffRow { kind: AccountKind; value: string; people: { name: string; leftOn: string | null }[]; users: string[]; signsIn: RegisterLine['signsIn']; ownUser: boolean; known: boolean; after: 'BY_HAND' | 'FIX' | 'OFF' | 'GONE' | 'KEPT'; why: 'REMOVAL' | 'EARLY' | 'CONFIRMED' | 'CLOSED' | null }
/** stillOn: the first few by name. untilRead: how many of byHand IT can't confirm (a user with no row of its own): they stay until a read. since: when it was last read, once that is more than 24 hours ago. */
export interface TurningOff { stillOn: TurningOffRow[]; counts: { stillOn: number; /** Of those, turned off before the last day: their holder still works here. */ leaving: number; off: number; someoneElse: number; byHand: number; untilRead: number }; since: Date | null }
const NAMED = 5;

/** What a service says once one connection's read is gone. Turned off, it keeps who was still on, as both services do; removed, it keeps nothing. */
export function without(service: ServiceSays, account: string, removed: boolean): ServiceSays {
  const gone = new Map([...service.said].filter(([, said]) => said.account === account)), mcName = [...gone.values()][0]?.mcName ?? null, why: Unread = { why: removed ? 'NO_ACCOUNT' : 'CHECKS_OFF', mcName };
  const on = removed ? [] : [...gone].filter(([, said]) => said.says === 'ON');
  return { ...service, said: new Map([...service.said].filter(([key]) => !gone.has(key))), unread: key => gone.has(key) ? why : service.unread(key),
    seenOn: new Set([...service.seenOn, ...on.map(([key]) => key)]), ownSeen: new Set([...service.ownSeen ?? [], ...on.flatMap(([key, said]) => said.ownUser ? [key] : [])]),
    extra: service.extra?.flatMap(item => item.account !== account || item.ended ? [item] : removed ? [] : [{ ...item, ended: why }]) };
}

/**
 * Section 99, slice 2: the Accounts register with what the last read of Google and RingCentral says of leavers' accounts. The
 * register is read once; the reads come from the same pass as the two compare pages, so a row still on here is a row there. It
 * decides each row's list, state and button, and what the alert counts; the page only words them. Nothing is stored.
 */
@Injectable()
export class RegisterSaysService {
  constructor(private readonly register: AccountsRegisterService, private readonly google: GoogleChecksService, private readonly ringcentral: RingCentralCompareService,
    private readonly db: DataSource, private readonly config: ConfigService) {}
  async says(user: User, now = new Date()) {
    const { google, rc, answer, work, leftOn } = await this.read(user, now);
    const [places, people] = await Promise.all([this.places(answer, google, rc), this.people(answer, { work, leftOn })]);
    // Someone's own company is on the list too when no account is there: that is where one who has none is looked for.
    const companies = sorted([...places.companies, ...people.flatMap(({ company, companyKey }) => company && companyKey ? [{ key: companyKey, name: company }] : [])]);
    return { ...answer, says: { ...answer.says, ...places, companies, people } };
  }
  /** Slices 6 and 7: everyone working here, and whoever else the register names. */
  private people({ accounts, seats, says: { extras } }: Listed & { says: { extras: RegisterExtra[] } }, known: KnownWork) {
    const named = [...new Set([...accounts.flatMap(account => [...account.holders, ...account.users, ...('keptFor' in account ? account.keptFor : [])]), ...seats, ...extras].map(person => person.memberId))];
    return readPeople(this.db, named, accounts.map(account => ({ ...account, id: idOf(account) })), known);
  }
  /** Slice 5: each row's companies and extension, the companies there are, and the accounts that aren't in the workspace. rc is null for the emergency administrator: then the records and the email domains say alone. */
  private async places(list: Listed & { says: { extras: RegisterExtra[] } }, google: ServiceSays, rc: ServiceSays | null) {
    const recorded = await readCompanies(this.db, list, this.config.get<string>('GOOGLE_WORKSPACE_DOMAIN') ?? null, key => rc?.companies?.get(key) ?? []);
    const at = (service: ServiceSays, account: string | null): RegisterCompany => { const mc = service.mcOf(account); return mc ? ofMc(mc) : MAIN; };
    const rows = [...list.accounts.map(account => ({ id: idOf(account), companies: recorded.of(account), extension: recorded.extension(account) })), ...list.boards.map(board => ({ id: board.id, companies: recorded.board(board.id), extension: null })),
      ...list.says.extras.map(extra => ({ id: extra.id, companies: [at(rc!, extra.account)], extension: extra.extension }))];
    const found = ([['GOOGLE', google], ['RINGCENTRAL', rc]] as const).flatMap(([service, answer]) => (answer?.outside ?? []).map(one => ({ service, ...one, company: at(answer!, one.account) })));
    return { companies: [...rows.flatMap(row => row.companies), ...found.map(one => one.company)], places: rows.map(row => ({ ...row, companies: row.companies.map(company => company.key) })),
      // Who used to work in the office first: their sign-in here is off, and the account isn't.
      outside: found.map((one): RegisterOutside => ({ ...one, company: one.company.key })).sort((a, b) => Number(!!b.former) - Number(!!a.former)) };
  }
  /**
   * Slice 4: Needs you on IT's home, from the same one read, so each number is the one its page then shows. google: the emails in
   * Still on; ringcentral: the rows of Compared with RingCentral's own list, a leaver's own user once; byHand: that list.
   * What is marked as known isn't counted.
   */
  async needsYou(user: User, now = new Date()): Promise<{ google: number; ringcentral: number; byHand: number; leaving: { google: number; ringcentral: number } }> {
    const { rc, early, answer: { says } } = await this.read(user, now), emails = says.lines.filter(line => line.list === 'STILL_ON' && line.id.startsWith('EMAIL:') && !line.known), users = (rc?.extra ?? []).filter(item => !item.ended && !item.known);
    // leaving: how many of them IT turned off before the last day, so their holder hasn't left yet (slice 8).
    return { google: emails.length, ringcentral: users.length, byHand: says.counts.byHand, leaving: { google: emails.filter(early).length, ringcentral: users.filter(item => early({ id: `NUMBER:${item.key}` })).length } };
  }
  private async inputs(user: User) {
    const [read, work, leftOn] = await Promise.all([this.register.register(), openItWork(this.db), leftDays(this.db)]);
    // MCs' RingCentral isn't the emergency administrator's to see: nothing of it is asked for, so nothing can be answered.
    const rcShown = !user.emergency;
    const [list, google, rc] = await Promise.all([this.register.list(user, read, true, { work, leftOn }), this.google.registerSays(user, read), rcShown ? this.ringcentral.registerSays(user, read) : null]);
    return { read, list, google, rc, rcShown, work, leftOn };
  }
  /** Each leaver's row, and every one still on in the order that matters: the one rule, for the page and for what turning a connection off would change. */
  private pass({ read, list, google, rc, rcShown, leftOn }: Awaited<ReturnType<RegisterSaysService['inputs']>>, now: Date) {
    const raw = new Map(read.accounts.map(account => [idOf(account), account]));
    const of = (kind: AccountKind): ServiceSays | null => kind === 'EMAIL' ? google : rc;
    const said = (kind: AccountKind, value: string) => of(kind)?.said.get(keyOf(kind, value));
    const boardName = new Map(list.boards.map(board => [board.id, board.name]));
    // The other half of an account at another company: one someone here holds or uses, or the company's own, stays on, and closing the record leaves it.
    const half = (value: { kind: AccountKind; value: string }): HalfSays => { const row = raw.get(idOf(value)); return row?.users.length || row?.holders.some(holder => holder.status !== 'LEFT') ? 'SOMEONE_ELSE' : row?.state === 'MAILBOX' ? 'MAILBOX' : said(value.kind, value.value)?.says ?? null; };
    const others = (own: string, values: { kind: AccountKind; value: string }[]): Half[] => values.filter(value => idOf(value) !== own).map(value => ({ kind: value.kind, says: half(value), ownUser: !!said(value.kind, value.value)?.ownUser }));
    const lines = list.accounts.flatMap(account => {
      const key = keyOf(account.kind, account.value), service = of(account.kind);
      const line = lineOf({ account, raw: raw.get(idOf(account)), said: said(account.kind, account.value), unread: service?.unread(key) ?? { why: 'NO_ACCOUNT', mcName: null }, seenOn: !!service?.seenOn.has(key), ownSeen: !!service?.ownSeen?.has(key),
        others: others(idOf(account), account.closing?.companies.length ? account.closing.values : []),
        signsIn: account.kind === 'EMAIL' ? list.seats.filter(seat => seat.memberStatus !== 'LEFT' && seat.signInEmail?.toLowerCase() === key).map(seat => ({ name: seat.name, board: boardName.get(seat.accountId) ?? 'a load board account' })) : [],
        canChange: list.canChange, shown: account.kind === 'EMAIL' || rcShown, now });
      return line ? [line] : [];
    });
    const lineBy = new Map(lines.map(line => [line.id, line]));
    // A leaver's user that is on, whose number has no leaver's row here: a row of its own, so every red one on the compare page is here too.
    // The number's own row speaks for it in every account that has it, and for the one own user it names.
    // One a copy that has ended saw on: its number's row asks IT to check it, or already says it is on.
    type Extra = NonNullable<ServiceSays['extra']>[number];
    const spoken = (item: Extra) => { const line = lineBy.get(`NUMBER:${item.key}`); return item.ended ? line?.state === 'ON' || line?.list === 'BY_HAND' : line?.state === 'ON' && (!item.ownUser || rc?.said.get(item.key)?.row === item.id); };
    const extras: RegisterExtra[] = (rc?.extra ?? []).filter(item => !spoken(item)).map(item => {
      const recorded = raw.get(`NUMBER:${item.key}`), names = recorded ? [...recorded.holders.filter(holder => holder.status !== 'LEFT'), ...recorded.users].map(person => person.name) : [];
      return { id: `EXTRA:${item.id}`, memberId: item.memberId, number: item.number, extension: item.extension, name: item.name, leftOn: item.leftOn, removalId: recorded?.holders.find(holder => holder.memberId === item.memberId)?.removalId ?? null, state: item.state, since: !item.ended && old(item.readAt, now) ? item.readAt : null, known: item.known, account: item.account,
        unread: item.ended && { ...item.ended, service: 'RINGCENTRAL', since: null },
        why: item.ownUser ? 'MOVED' : names.length ? 'RECORDED_HERE' : recorded?.holders.length ? 'RECORDED' : 'NO_RECORD', names: [...new Set(names)] };
    });

    // Who left longest ago, by the last day each row shows.
    const day = (value: string | null | undefined) => value ? Date.parse(value) : 0, lastDays = new Map(list.accounts.flatMap(account => account.holders.map(holder => [holder.memberId, day(holder.leftOn)] as const)));
    const byId = new Map(list.accounts.map(account => [idOf(account), account])), at = (line: RegisterLine) => Math.max(0, ...byId.get(line.id)!.holders.map(holder => day(holder.leftOn)));
    // One turned off early comes after everyone who has left: its holder still works here.
    const early = (line: { id: string }) => raw.get(line.id)?.aside?.why === 'TURNED_OFF';
    const inList = (which: RegisterList) => lines.filter(line => line.list === which);
    const ref = (type: Ref['type']) => (item: { id: string }): Ref => ({ type, id: item.id });
    const stillOn = [...inList('STILL_ON').map(line => ({ ref: ref('ACCOUNT')(line), known: !!line.known, after: !!line.read?.signedInAfter, at: early(line) ? Number.MAX_SAFE_INTEGER : at(line) })), ...extras.filter(extra => !extra.unread).map(extra => ({ ref: ref('EXTRA')(extra), known: !!extra.known, after: false, at: day(extra.leftOn) }))]
      .sort((a, b) => Number(a.known) - Number(b.known) || Number(b.after) - Number(a.after) || a.at - b.at);
    // Slice 8: a seat of someone here that signs in with an email only people who left have; not a company mailbox, kept open for them, shared with them, or a colleague's sign-in by now.
    const signIns: RegisterSignIn[] = list.seats.flatMap(seat => {
      const row = seat.memberStatus !== 'LEFT' && seat.signInEmail ? raw.get(idOf({ kind: 'EMAIL', value: seat.signInEmail })) : undefined;
      if (!row?.holders.length || row.holders.some(holder => holder.status !== 'LEFT') || row.state === 'MAILBOX' || [...row.users, ...row.keptFor].some(person => person.memberId === seat.memberId) || said('EMAIL', row.value)?.says === 'SOMEONE_ELSE') return [];
      return [{ id: seat.id, left: row.holders.map(holder => ({ name: holder.name, leftOn: leftOn.get(holder.memberId) ?? null })) }];
    });
    return { lines, lineBy, extras, others, half, said, byId, lastDays, day, at, inList, ref, stillOn, signIns, early };
  }
  private async read(user: User, now = new Date()) {
    const inputs = await this.inputs(user), { list, google, rc } = inputs, { lines, lineBy, extras, others, half, said, lastDays, day, at, inList, ref, stillOn, signIns, early } = this.pass(inputs, now);
    const byHand = [...inList('BY_HAND').map(line => ({ ref: ref('ACCOUNT')(line), at: at(line) })), ...extras.filter(extra => extra.unread).map(extra => ({ ref: ref('EXTRA')(extra), at: day(extra.leftOn) })), ...list.seats.filter(seat => seat.memberStatus === 'LEFT').map(seat => ({ ref: ref('SEAT')(seat), at: lastDays.get(seat.memberId) ?? 0 }))].sort((a, b) => a.at - b.at);
    // No owner, then held by two people, a load board account over its seats, a sign-in with the email of someone who left, and a replaced account still on.
    const replaced = list.accounts.filter(account => account.aside && lineBy.get(idOf(account))?.list === 'FIX');
    const noOwner = list.accounts.filter(account => !account.aside && lineBy.get(idOf(account))?.list === 'FIX' || (!lineBy.has(idOf(account)) && account.state === 'NO_OWNER'));
    const two = list.accounts.filter(account => account.heldBy?.counted), over = list.boards.filter(board => board.paidSeats !== null && board.used > board.paidSeats);
    const fix = [...[...noOwner, ...two].map(account => ref('ACCOUNT')({ id: idOf(account) })), ...over.map(ref('BOARD')), ...signIns.map(ref('SEAT')), ...replaced.map(account => ref('ACCOUNT')({ id: idOf(account) }))];
    const lists = [{ key: 'STILL_ON' as const, rows: stillOn.map(row => row.ref) }, { key: 'NUMBERS_OPEN' as const, rows: inList('NUMBERS_OPEN').sort((a, b) => at(a) - at(b)).map(ref('ACCOUNT')) },
      { key: 'BY_HAND' as const, rows: byHand.map(row => row.ref) }, { key: 'FIX' as const, rows: fix }].filter(entry => entry.rows.length);
    const marked = stillOn.filter(row => row.known).length;

    // When each was last read: the oldest of its accounts, and every account that isn't as it should be on a line of its own.
    const services = ([['GOOGLE', google], ['RINGCENTRAL', rc]] as const).flatMap(([service, answer]) => answer ? [{ service, answer }] : []);
    const reads = services.flatMap(({ service, answer }) => {
      const good = answer.reads.flatMap(one => one.on && one.goodAt ? [one.goodAt] : []);
      return good.length ? [{ service, at: new Date(Math.min(...good.map(time => time.getTime()))), several: good.length > 1 }] : [];
    });
    const exceptions = services.flatMap(({ service, answer }) => answer.reads.flatMap(({ mcName, on, goodAt, failing }) => {
      const why = !on ? 'CHECKS_OFF' as const : !goodAt ? 'NOT_READ' as const : failing ? 'FAILING' as const : null;
      return why ? [{ service, mcName, why, since: why === 'FAILING' ? goodAt : null }] : [];
    }));
    // Nothing flagged, but an "off" rests on a read more than 24 hours old: the accounts whose read that is.
    const resting = lines.filter(line => line.read && line.state !== 'ON' && line.read.since), oldReads = services.flatMap(({ service, answer }) => {
      const mcs = new Set(resting.filter(line => line.read!.service === service).map(line => said(service === 'GOOGLE' ? 'EMAIL' : 'NUMBER', line.id.slice(line.id.indexOf(':') + 1))?.mcName ?? null));
      return answer.reads.filter(one => one.on && one.goodAt && mcs.has(one.mcName) && old(one.goodAt, now)).map(one => ({ service, mcName: one.mcName, since: one.goodAt! }));
    });
    // What the dialog needs says which numbers RingCentral's read has: not the emergency administrator's. A row closed already is confirmed again only where the page offers it.
    const accounts = list.accounts.map(account => !list.canChange || account.state === 'CLOSED' && !['CLOSE', 'CLOSE_RECORD'].includes(lineBy.get(idOf(account))?.button ?? '') ? { ...account, closing: null }
      // What the reads say of each email or number a window names: only that it is off, and how.
      : { ...account, closing: account.closing && { ...account.closing, values: account.closing.values.map(value => { const says = half(value); return { ...value, read: says, state: says === 'OFF' ? said(value.kind, value.value)?.state ?? null : null }; }) } });
    return { others, google, rc, early, work: inputs.work, leftOn: inputs.leftOn, answer: { ...list, accounts, says: { lists, lines, extras, signIns, counts: { stillOn: stillOn.length - marked, leaving: stillOn.filter(row => !row.known && early(row.ref)).length, marked, numbersOpen: inList('NUMBERS_OPEN').length, byHand: byHand.length, fix: fix.length }, reads, exceptions, oldReads } } };
  }
  /**
   * Before a connection's checks go off, or it is removed: whose accounts it read are still on, and how many the register then moves to
   * Check by hand. The register's own rows, worked out again without that read, so the window and the register can't differ. Nothing is stored.
   */
  async turningOff(user: User, service: Service, connection: string | null, removed: boolean, now = new Date()): Promise<TurningOff> {
    // MCs' connections, and RingCentral, aren't the emergency administrator's to see.
    if (user.role !== Role.SYSTEM_ADMIN || (user.emergency && (service === 'RINGCENTRAL' || connection))) throw new NotFoundException();
    const inputs = await this.inputs(user), account = connection ?? 'main', google = service === 'GOOGLE', of = google ? inputs.google : inputs.rc!, kind: AccountKind = google ? 'EMAIL' : 'NUMBER';
    const before = this.pass(inputs, now), after = this.pass({ ...inputs, [google ? 'google' : 'rc']: without(of, account, removed) }, now);
    const byHand = (pass: typeof before) => new Set([...pass.inList('BY_HAND').map(line => line.id), ...pass.extras.filter(extra => extra.unread).map(extra => extra.id)]);
    const was = byHand(before), goes = [...byHand(after)].filter(id => !was.has(id)), mine = new Map([...of.said].filter(([, said]) => said.account === account).map(([key, said]) => [`${kind}:${key}`, said]));
    const extras = new Map(before.extras.filter(extra => extra.account === account && !extra.unread).map(extra => [extra.id, extra]));
    const on = before.stillOn.map(row => row.ref.id).filter(id => mine.has(id) || extras.has(id)), onNow = new Set(on);
    // A leaver's own user, which its number's row spoke for while on, can go to Check by hand as a row of its own: still the same account.
    const same = new Set(after.extras.flatMap(extra => { const id = `NUMBER:${keyOf('NUMBER', extra.number)}`; return goes.includes(extra.id) && !onNow.has(extra.id) && onNow.has(id) ? [extra.id, id] : []; })), rest = goes.filter(id => !onNow.has(id) && !same.has(id));
    const stillOn = on.slice(0, NAMED).map((id): TurningOffRow => {
      const extra = extras.get(id), then = goes.includes(id) || same.has(id) ? 'BY_HAND' as const : null;
      // Its number's own row can speak for it from here on.
      if (extra) return { kind, value: extra.number, people: [{ name: extra.name, leftOn: extra.leftOn }], users: [], signsIn: [], ownUser: extra.why === 'MOVED', known: !!extra.known, after: then ?? (after.lineBy.get(`NUMBER:${keyOf('NUMBER', extra.number)}`)?.list === 'BY_HAND' && !removed ? 'BY_HAND' : 'GONE'), why: null };
      const line = before.lineBy.get(id)!, row = before.byId.get(id)!, left = after.lineBy.get(id);
      return { kind, value: row.value, people: row.holders.filter(holder => row.aside || holder.status === 'LEFT').map(holder => ({ name: holder.name, leftOn: holder.leftOn ?? null })), users: row.users.map(person => person.name), signsIn: line.signsIn, ownUser: !!line.read?.ownUser, known: !!line.known,
        after: then ?? (!left ? 'KEPT' : left.list === 'FIX' ? 'FIX' : 'OFF'), why: row.aside ? 'EARLY' : row.reason === 'CLOSED_BY_REMOVAL' ? 'REMOVAL' : row.reason === 'CHECKED' ? 'CONFIRMED' : row.reason === 'CLOSED_ELSEWHERE' ? 'CLOSED' : null };
    });
    const someoneElse = rest.filter(id => before.lineBy.get(id)?.state === 'SOMEONE_ELSE').length;
    const readAt = Math.max(0, ...[...mine.values()].map(said => said.readAt.getTime()), ...(of.extra ?? []).filter(item => item.account === account && !item.ended).map(item => item.readAt.getTime()));
    return { stillOn, counts: { stillOn: on.length, leaving: on.filter(id => before.early({ id })).length, off: rest.length - someoneElse, someoneElse, byHand: goes.length, untilRead: goes.filter(id => id.startsWith('EXTRA:') || before.early({ id })).length }, since: readAt && old(new Date(readAt), now) ? new Date(readAt) : null };
  }
  /** Confirm it's off and Close the record (slice 3): the records' own refusals first, then what the last read says of every part of the account, whatever page asked. */
  async close(user: User, dto: ClosureDto) {
    const { answer, others } = await this.read(user), id = idOf(dto), line = answer.says.lines.find(one => one.id === id);
    return this.register.recordClosed(user, dto, mine => {
      const values = mine.flatMap(record => [...(record.email ? [{ kind: 'EMAIL' as const, value: record.email }] : []), ...(record.number ? [{ kind: 'NUMBER' as const, value: record.number }] : [])]);
      return readRefusal(dto.kind, line, otherOf(others(id, values)), !!dto.recordOnly);
    });
  }
  /** Slice 9: the service that says the account is on works its row out again, refuses one that changed, and keeps the mark. */
  keepOn(user: User, { kind, value, note, seen }: KeepOnDto) { return (kind === 'EMAIL' ? this.google : this.ringcentral).keepOn(user, keyOf(kind, value), seen, note); }
  notKeptOn(user: User, { kind, value }: NotKeptDto) { return (kind === 'EMAIL' ? this.google : this.ringcentral).notKeptOn(user, keyOf(kind, value)); }
}

@Controller('accounts-register')
export class RegisterSaysController {
  constructor(private readonly service: RegisterSaysService) {}
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Get('says') says(@Req() req: AuthRequest) { return this.service.says(req.currentUser); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Get('needs-you') needsYou(@Req() req: AuthRequest) { return this.service.needsYou(req.currentUser); }
  /** Asked when the switch goes off or Remove opens, never with the Settings page. main: the main company's Google. */
  @Roles(Role.SYSTEM_ADMIN) @Get('turning-off/:service/:connection/:how') turningOff(@Req() req: AuthRequest, @Param('service') service: string, @Param('connection') connection: string, @Param('how') how: string) {
    const main = service === 'google' && connection === 'main' && how === 'checks';
    if (!['google', 'ringcentral'].includes(service) || !['checks', 'remove'].includes(how) || !(main || CONNECTION.test(connection))) throw new NotFoundException();
    return this.service.turningOff(req.currentUser, service === 'google' ? 'GOOGLE' : 'RINGCENTRAL', main ? null : connection, how === 'remove');
  }
  /** Here, not in ItModule: the refusal needs both reads. */
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('closures') @HttpCode(200) close(@Req() req: AuthRequest, @Body() dto: ClosureDto) { return this.service.close(req.currentUser, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('kept-on') @HttpCode(200) keepOn(@Req() req: AuthRequest, @Body() dto: KeepOnDto) { return this.service.keepOn(req.currentUser, dto); }
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Post('kept-on/remove') @HttpCode(200) notKeptOn(@Req() req: AuthRequest, @Body() dto: NotKeptDto) { return this.service.notKeptOn(req.currentUser, dto); }
}

@Module({ imports: [ItModule, GoogleModule, RingCentralModule], controllers: [RegisterSaysController], providers: [RegisterSaysService] })
export class RegisterSaysModule {}
