import { Controller, Get, Injectable, Module, Req } from '@nestjs/common';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { GoogleModule } from '../google/google.module';
import { GoogleChecksService } from '../google/google.service';
import { AccountsRegisterService } from '../it/accounts-register';
import { keyOf, type AccountKind } from '../it/account-closures';
import { ItModule } from '../it/it.module';
import { askedAbout, type Said, type ServiceSays, type Unread } from '../it/last-read';
import { RingCentralCompareService } from '../ringcentral/ringcentral-compare';
import { RingCentralModule } from '../ringcentral/ringcentral.module';
import { Role, type User } from '../users/user.entity';

const DAY_MS = 86_400_000;
type Listed = Awaited<ReturnType<AccountsRegisterService['list']>>;
type ListedAccount = Listed['accounts'][number];
type RawAccount = Awaited<ReturnType<AccountsRegisterService['register']>>['accounts'][number];
export type Service = 'GOOGLE' | 'RINGCENTRAL';
/** NUMBERS_OPEN: the emergency administrator's own list, leavers' numbers by the workspace's records only. */
export type RegisterList = 'STILL_ON' | 'NUMBERS_OPEN' | 'BY_HAND' | 'FIX';
export type RowButton = 'REMOVAL' | 'COMPARE' | 'MAILBOX' | 'CLOSE' | 'NOT_CLOSED';
/** What the read says, as the page may show it: no two-step, unit, exact sign-in time, or name or email RingCentral has. */
interface Read {
  service: Service; state: Said['state']; /** The account's own address, when the row's is another one of it. */ main: string | null;
  /** The day of the last Google sign-in, and whether it was after their last day. */ signedIn: string | null; signedInAfter: boolean;
  /** When it was read, only once that is more than 24 hours ago: the state then keeps its date. */ since: Date | null; at: Date;
  /** The number is off, moved or gone, and their own RingCentral user is on: its extension. */ ownUser: { extension: string | null } | null;
  /** Someone else's now: whose, and what says so. */ now: Said['now'] | null;
}
/** One leaver's row. A row with no line keeps its own state, reason and button, as the register itself answers them. */
export interface RegisterLine {
  id: string; list: RegisterList | null;
  /** The badge: on, off by no read (OFF), or what the read calls it; null: the register's own state. */
  state: 'ON' | 'OFF' | 'SOMEONE_ELSE' | Said['state'] | null;
  read: Read | null; unread: (Omit<Unread, 'why'> & { why: Unread['why'] | 'OLD'; service: Service; since: Date | null }) | null;
  known: { note: string; by: string | null } | null;
  /** Check by hand: what a read that has ended saw on was only the leaver's own user, not this number. */ ownSeen: boolean;
  /** People here recorded as using an account that is off. */ usedOff: boolean;
  /** Load boards people working here sign in to with this email, while it is on. */ signsIn: { name: string; board: string }[];
  /** The other half of the same account at another company is still on: turn that off first. */ half: AccountKind | null;
  /** Off, while their account at this company is still open in the workspace. */ openAt: string | null;
  button: RowButton | null; menu: RowButton[];
  /** Which account to open on the compare page: its key there, never the email or number. */ account: string | null;
}
/** A leaver's RingCentral user that is on, with a number the register has no leaver's row for. removalId: their open removal, only when it lists this number. unread: set when only a copy that has ended saw it on (Check by hand). */
export interface RegisterExtra {
  id: string; number: string; extension: string | null; name: string; leftOn: string | null; removalId: string | null; state: Said['state']; since: Date | null; known: RegisterLine['known']; account: string | null; unread: RegisterLine['unread'];
  /** NO_RECORD: the workspace has no record of the number. RECORDED: it has, for people who left. RECORDED_HERE: it is recorded for others here (names), and still on the leaver's user. MOVED: it isn't on their user, which is still on. */
  why: 'NO_RECORD' | 'RECORDED' | 'RECORDED_HERE' | 'MOVED'; names: string[];
}
type Ref = { type: 'ACCOUNT' | 'EXTRA' | 'SEAT' | 'BOARD'; id: string };

export const idOf = (account: { kind: AccountKind; value: string }) => `${account.kind}:${keyOf(account.kind, account.value)}`;
const old = (at: Date, now: Date) => now.getTime() - at.getTime() > DAY_MS;

/** What one leaver's row says and offers. Pure, so every register state against every read state is one table in the tests. */
export function lineOf({ account, raw, said, unread, seenOn, ownSeen = false, others, signsIn, canChange, shown, now }: {
  account: ListedAccount; raw: RawAccount | undefined; said: Said | undefined; unread: Unread; /** A copy that has ended last saw it on. */ seenOn: boolean; ownSeen?: boolean;
  /** What the reads say of the other values of the same account at another company. */ others: { kind: AccountKind; says: Said['says'] | null }[];
  signsIn: { name: string; board: string }[]; canChange: boolean; /** false: a number, for the emergency administrator. */ shown: boolean; now: Date;
}): RegisterLine | null {
  const holders = raw?.holders ?? [], left = holders.filter(holder => holder.status === 'LEFT');
  if (holders.some(holder => holder.status !== 'LEFT') || !left.length) return null;
  const says = shown ? said?.says ?? 'NOT_CHECKED' : 'NOT_CHECKED', on = says === 'ON', service: Service = account.kind === 'EMAIL' ? 'GOOGLE' : 'RINGCENTRAL';
  // A company mailbox, or one IT kept open for someone here, is only ever a leaver's again when a compare page says so too.
  if (!on && !askedAbout(account.state)) return null;
  const users = account.users.length > 0, lastDay = account.holders.map(holder => holder.leftOn ?? '').sort().at(-1) || null;
  const line: RegisterLine = { id: idOf(account), list: null, state: null, read: null, unread: null, known: null, ownSeen: false, usedOff: false, signsIn: [], half: null, openAt: null, button: null, menu: [], account: null };
  // The open removal that lists it: IT finishes it there, whatever the read says.
  const listed = (account.reason === 'ON_REMOVAL' || account.reason === 'USED_HERE') && !!account.removalId, confirmed = !!account.closure?.id, removed = left.some(holder => holder.closed);
  if (said && shown && says !== 'NOT_CHECKED' && says !== 'ANSWERED') // The address and the sign-in day only while it is theirs and on: on someone else's account they are that person's.
    line.read = { service, state: said.state, main: on ? said.main ?? null : null, signedIn: on ? said.signedIn ?? null : null, signedInAfter: on && !!said.signedIn && !!lastDay && said.signedIn > lastDay,
    since: old(said.readAt, now) ? said.readAt : null, at: said.readAt, ownUser: said.ownUser ?? null, now: said.now ?? null };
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
    line.openAt = account.state === 'LEFT_OPEN' ? account.closing?.companies[0]?.company ?? null : null;
    // Its record at another company is still open. Only once the reads say everything on it is off: a half they can't check has its own row and button.
    if (line.openAt && others.every(other => other.says === 'OFF' || other.says === 'SOMEONE_ELSE')) offer('CLOSE');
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
  line.half = others.find(other => other.says === 'ON')?.kind ?? null;
  if (line.half) return line;
  offer(account.closing ? 'CLOSE' : account.canRecordMailbox && 'MAILBOX', !!account.removalId && 'REMOVAL', account.canRecordMailbox && 'MAILBOX', confirmed && 'NOT_CLOSED');
  return line;
}

/**
 * Section 99, slice 2: the Accounts register with what the last read of Google and RingCentral says of leavers' accounts. The
 * register is read once; the reads come from the same pass as the two compare pages, so a row still on here is a row there. It
 * decides each row's list, state and button, and what the alert counts; the page only words them. Nothing is stored.
 */
@Injectable()
export class RegisterSaysService {
  constructor(private readonly register: AccountsRegisterService, private readonly google: GoogleChecksService, private readonly ringcentral: RingCentralCompareService) {}
  async says(user: User, now = new Date()) {
    const read = await this.register.register();
    // MCs' RingCentral isn't the emergency administrator's to see: nothing of it is asked for, so nothing can be answered.
    const rcShown = !user.emergency;
    const [list, google, rc] = await Promise.all([this.register.list(user, read, true), this.google.registerSays(user, read), rcShown ? this.ringcentral.registerSays(user, read) : null]);
    const raw = new Map(read.accounts.map(account => [idOf(account), account]));
    const of = (kind: AccountKind): ServiceSays | null => kind === 'EMAIL' ? google : rc;
    const said = (kind: AccountKind, value: string) => of(kind)?.said.get(keyOf(kind, value));
    const boardName = new Map(list.boards.map(board => [board.id, board.name]));
    // The other half of an account at another company: one someone here holds or uses, or the company's own, stays on, and closing the record leaves it.
    const half = (value: { kind: AccountKind; value: string; here: string[] }) => value.here.length || raw.get(idOf(value))?.state === 'MAILBOX' ? 'SOMEONE_ELSE' as const : said(value.kind, value.value)?.says ?? null;
    const lines = list.accounts.flatMap(account => {
      const key = keyOf(account.kind, account.value), service = of(account.kind);
      const line = lineOf({ account, raw: raw.get(idOf(account)), said: said(account.kind, account.value), unread: service?.unread(key) ?? { why: 'NO_ACCOUNT', mcName: null }, seenOn: !!service?.seenOn.has(key), ownSeen: !!service?.ownSeen?.has(key),
        others: (account.closing?.companies.length ? account.closing.values : []).filter(value => idOf(value) !== idOf(account)).map(value => ({ kind: value.kind, says: half(value) })),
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
      return { id: `EXTRA:${item.id}`, number: item.number, extension: item.extension, name: item.name, leftOn: item.leftOn, removalId: recorded?.holders.find(holder => holder.memberId === item.memberId)?.removalId ?? null, state: item.state, since: !item.ended && old(item.readAt, now) ? item.readAt : null, known: item.known, account: item.account,
        unread: item.ended && { ...item.ended, service: 'RINGCENTRAL', since: null },
        why: item.ownUser ? 'MOVED' : names.length ? 'RECORDED_HERE' : recorded?.holders.length ? 'RECORDED' : 'NO_RECORD', names: [...new Set(names)] };
    });

    // Who left longest ago, by the last day each row shows.
    const day = (value: string | null | undefined) => value ? Date.parse(value) : 0, lastDays = new Map(list.accounts.flatMap(account => account.holders.map(holder => [holder.memberId, day(holder.leftOn)] as const)));
    const byId = new Map(list.accounts.map(account => [idOf(account), account])), at = (line: RegisterLine) => Math.max(0, ...byId.get(line.id)!.holders.map(holder => day(holder.leftOn)));
    const inList = (which: RegisterList) => lines.filter(line => line.list === which);
    const ref = (type: Ref['type']) => (item: { id: string }): Ref => ({ type, id: item.id });
    const stillOn = [...inList('STILL_ON').map(line => ({ ref: ref('ACCOUNT')(line), known: !!line.known, after: !!line.read?.signedInAfter, at: at(line) })), ...extras.filter(extra => !extra.unread).map(extra => ({ ref: ref('EXTRA')(extra), known: !!extra.known, after: false, at: day(extra.leftOn) }))]
      .sort((a, b) => Number(a.known) - Number(b.known) || Number(b.after) - Number(a.after) || a.at - b.at);
    const byHand = [...inList('BY_HAND').map(line => ({ ref: ref('ACCOUNT')(line), at: at(line) })), ...extras.filter(extra => extra.unread).map(extra => ({ ref: ref('EXTRA')(extra), at: day(extra.leftOn) })), ...list.seats.filter(seat => seat.memberStatus === 'LEFT').map(seat => ({ ref: ref('SEAT')(seat), at: lastDays.get(seat.memberId) ?? 0 }))].sort((a, b) => a.at - b.at);
    // No owner, then held by two people, then a load board account over its seats.
    const noOwner = list.accounts.filter(account => lineBy.get(idOf(account))?.list === 'FIX' || (!lineBy.has(idOf(account)) && account.state === 'NO_OWNER'));
    const two = list.accounts.filter(account => account.heldBy?.counted), over = list.boards.filter(board => board.paidSeats !== null && board.used > board.paidSeats);
    const fix = [...[...noOwner, ...two].map(account => ref('ACCOUNT')({ id: idOf(account) })), ...over.map(ref('BOARD'))];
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
    const accounts = list.accounts.map(account => !list.canChange || account.state === 'CLOSED' && lineBy.get(idOf(account))?.button !== 'CLOSE' ? { ...account, closing: null } : account);
    return { ...list, accounts, says: { lists, lines, extras, counts: { stillOn: stillOn.length - marked, marked, numbersOpen: inList('NUMBERS_OPEN').length, byHand: byHand.length, fix: fix.length }, reads, exceptions, oldReads } };
  }
}

@Controller('accounts-register/says')
export class RegisterSaysController {
  constructor(private readonly service: RegisterSaysService) {}
  @Roles(Role.IT_SPECIALIST, Role.SYSTEM_ADMIN) @Get() says(@Req() req: AuthRequest) { return this.service.says(req.currentUser); }
}

@Module({ imports: [ItModule, GoogleModule, RingCentralModule], controllers: [RegisterSaysController], providers: [RegisterSaysService] })
export class RegisterSaysModule {}
