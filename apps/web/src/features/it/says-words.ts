import type { AccountsRegister, RegisterSays } from '../../lib/api-schemas.ts';
import type { StatusTone } from '../../components/ui/status-badge.tsx';
import { dayLabel } from '../../lib/navigation.ts';
import { phoneKeyOf, phoneLabel } from '../../lib/phone.ts';
import { extensionMatches } from './outside-words.ts';
import { accountId, accountMatches, asideWords, leftOnWords, showAccount, stateOf, whose, whoWords, whyWords, type Account, type Board, type Seat } from './register-words.ts';

// Section 99, slice 2: the words of what Google and RingCentral say on the Accounts register. The API decides each row's list, state
// and button; this only words them, in the service's own words.
export type Line = RegisterSays['lines'][number];
export type Extra = RegisterSays['extras'][number];
export type SignIn = NonNullable<RegisterSays['signIns']>[number];
/** Text with the times in it, which show in the reader's own time. day: only the date. */
export type Words = (string | { at: string; day?: boolean })[];
/** One row of a list on Needs attention: an account with its line, a leaver's RingCentral user with no row of its own, a load board seat or account. */
export type ListRow = { id: string } & ({ type: 'ACCOUNT'; account: Account; line?: Line } | { type: 'EXTRA'; extra: Extra } | { type: 'SEAT'; seat: Seat; board?: Board; /** Someone here signs in with the email of these people, who left. */ left?: SignIn['left'] } | { type: 'BOARD'; board: Board });
/** Each kind of row and its id on the page: the lists, and one person's window, which leads to the row by it. */
export const accountRow = (account: Account, line?: Line): ListRow => ({ id: accountId(account), type: 'ACCOUNT', account, line });
export const extraRow = (extra: Extra): ListRow => ({ id: `reg-${extra.id}`, type: 'EXTRA', extra });
export const seatRow = (seat: Seat, board?: Board, says?: Pick<RegisterSays, 'signIns'>): ListRow => ({ id: `reg-seat-${seat.id}`, type: 'SEAT', seat, board, left: says?.signIns?.find(one => one.id === seat.id)?.left });
export interface RegisterListRows { key: string; rows: ListRow[] }

const list = (items: string[]) => new Intl.ListFormat('en-US').format(items), first = (name: string) => name.split(' ')[0];
const NAME: Record<string, string> = { GOOGLE: 'Google', RINGCENTRAL: 'RingCentral' };
const nameOf = (service: string) => NAME[service] ?? 'It';
/** "Bluebird's Google"; the main company's is only "Google". */
const ofMc = (service: string, mcName: string | null) => mcName ? `${whose(mcName)} ${nameOf(service)}` : nameOf(service);
const ON: Record<string, string> = { ACTIVE: 'Active in Google', ENABLED: 'Enabled in RingCentral', NOT_ACTIVATED: 'Not activated in RingCentral', UNKNOWN: 'In RingCentral, with a status the workspace doesn’t know' };
const OFF: Record<string, string> = { SUSPENDED: 'Suspended in Google', ARCHIVED: 'Archived in Google', DISABLED: 'Disabled in RingCentral', NO_USER: 'In RingCentral with no user', OFF: 'Off', SOMEONE_ELSE: 'Someone else’s now' };
const LEFT_OPEN: { label: string; tone: StatusTone } = { label: 'Still open for someone who left', tone: 'danger' };

/** As the API names a row: its kind, and the email in lower case or the number's digits. */
export const saysId = (account: { kind: string; value: string }) => `${account.kind}:${account.kind === 'EMAIL' ? account.value.trim().toLowerCase() : phoneKeyOf(account.value)}`;

/** Slice 9: IT keeps this replaced account on (Keep it on). */
const isKept = (account: Account, line?: Line) => account.aside?.why === 'REPLACED' && !!line?.known;

export function badgeOf(account: Account, line?: Line): { label: string; tone: StatusTone } {
  if (account.aside?.why === 'REPLACED') return line?.state === 'ON' ? { label: 'Replaced, still on', tone: line.known ? 'neutral' : 'warning' } : stateOf(account);
  if (account.aside && line?.state !== 'ON') return line?.list === 'BY_HAND' ? { label: 'Turned off by IT, check it', tone: 'warning' } : stateOf(account);
  if (line?.state === 'ON') return { label: 'Still on', tone: 'danger' };
  if (line?.state) return { label: line.state === 'NOT_FOUND' ? account.kind === 'EMAIL' ? 'Not in Google' : 'Not in RingCentral' : OFF[line.state] ?? 'Off', tone: 'neutral' };
  return line?.list === 'BY_HAND' || line?.list === 'NUMBERS_OPEN' ? LEFT_OPEN : stateOf(account);
}
/** The CSV’s column: what Google or RingCentral says of a leaver’s account, the state only. */
export function saysCell(line?: Line): string {
  const { read, unread } = line ?? {};
  if (read) return line!.state === 'ON' ? read.ownUser ? 'Their own RingCentral user is on' : ON[read.state] ?? 'On' : line!.state === 'SOMEONE_ELSE' ? 'Someone else’s now' : read.state === 'NOT_FOUND' ? `Not in ${nameOf(read.service)}` : OFF[read.state] ?? 'Off';
  return unread ? 'Not checked' : '';
}
/** What the read says of a row that is on, or why none does: the line under its badge. kept: on, and IT keeps it on. */
export function readWords(account: Account, line?: Line): { on: boolean; kept?: boolean; words: Words } | null {
  const { read, unread } = line ?? {}, kept = isKept(account, line);
  if (line?.state === 'ON' && read) {
    if (read.ownUser) return { on: true, words: ownUserWords(account.holders.find(holder => holder.status === 'LEFT')?.name ?? null, read.state, read.ownUser.extension, read.since) };
    return { on: true, ...(kept ? { kept } : {}), words: [...onWords(read.state, read.main, read.since), ...(read.signedIn ? [`. Signed in ${dayLabel(read.signedIn, !read.signedIn.startsWith(String(new Date().getFullYear())))}${read.signedInAfter ? ', after their last day' : ''}`] : [])] };
  }
  return unread ? { on: false, words: unreadWords(unread, account.kind) } : null;
}
function unreadWords(unread: NonNullable<Line['unread']>, kind: string): Words {
  const where = ofMc(unread.service, unread.mcName);
  switch (unread.why) {
    case 'CHECKS_OFF': return [`Not checked: ${where} checks are off`];
    case 'NOT_READ': return [`Not checked: ${where} hasn’t been read yet`];
    case 'NOT_AGAIN': return [`Not checked: ${where} hasn’t been read again yet`];
    case 'OLD': return [`Not checked: ${where} hasn’t been read since `, { at: unread.since ?? '' }];
    case 'TEST_USERS': return [`Not checked: only test users are read in ${where}`];
    default: return [`Not checked: no connected ${nameOf(unread.service)} account covers this ${kind === 'EMAIL' ? 'email' : 'number'}`];
  }
}
const onWords = (state: string, main: string | null, since: string | null): Words => [`${ON[state] ?? 'On'}${main ? ` as ${main}` : ''}`, ...(since ? [' on ', { at: since }, ', the last read'] : [])];
/** Their own user is on, and the number is off, on someone else's user or gone: only that it isn't on theirs is true of all three. */
const ownUserWords = (name: string | null, state: string, extension: string | null, since: string | null): Words => [`${name ? whose(first(name)) : 'Their'} RingCentral user is ${state === 'ENABLED' ? 'still enabled' : state === 'NOT_ACTIVATED' ? 'not activated, so not off' : 'still there'}${extension ? ` (ext. ${extension})` : ''}`,
  ...(since ? [' on ', { at: since }, ', the last read'] : []), '. This number isn’t on it'];

/** People here who use an account whose owner left: turning it off would stop their work. */
function stillUsed(users: { name: string }[]) {
  const one = users.length === 1;
  return `${list(users.map(user => user.name))} still ${one ? 'uses' : 'use'} it, so don’t turn it off. Change its password and sign out its other devices, then ask ${one ? `${whose(first(users[0].name))} manager to record it` : 'the manager of the person it belongs to now to record it'}.`;
}
const answered = (what: string, closure: Account['closure']) => `${what}${closure?.by ? ` by ${closure.by}` : ''}${closure?.on ? `${closure.by ? ',' : ''} ${dayLabel(closure.on)}` : ''}`;
/** One sentence for every mark, on the register and both compare pages: who, when and why. An older API sends the register no date. */
export function knownWords(known: { note: string; by: string | null; at?: string } | null, kept = false): Words {
  if (!known) return [];
  const who = `${kept ? 'Kept on' : 'Marked as known'}${known.by ? ` by ${known.by}` : ''}`;
  return known.at ? [`${who}${known.by ? ', ' : ' '}`, { at: known.at, day: true }, `: ${known.note}`] : [`${who}: ${known.note}`];
}
const then = (text: string, words: Words): Words => !words.length ? [text] : text ? [`${text} `, ...words] : words;
/** The leaver's own user is what is on: people here keep the number, whoever's user it is on. */
const disableTheirs = (users: { name: string }[], leaver: string | null) => `Disable ${leaver ? whose(first(leaver)) : 'their'} own user in RingCentral, not the one with this number. ${list(users.map(user => user.name))} still ${users.length === 1 ? 'uses' : 'use'} the number.`;
function nowWords({ read }: Line): string {
  const { now } = read ?? {};
  return !now ? 'Its user is someone else’s now.' : now.by === 'SIGN_IN' ? `Now ${whose(now.name)} staff sign-in.` : now.by === 'ALIAS' ? `Now another address of ${whose(now.name)} Google account.` : `Now on ${whose(now.name)} RingCentral user.`;
}
const signsIn = (line: Line) => line.signsIn.map(seat => `${seat.name} signs in to ${seat.board} with it.`), moveFirst = (line: Line) => signsIn(line).map(words => `${words} Move that sign-in first.`);
/** Slice 8: an account of someone here that isn't theirs to use now. What the read says of one that is off is said here, since the badge says only why it is off. */
function asideLine(account: Account, aside: NonNullable<Account['aside']>, line: Line): Words {
  const on = line.state === 'ON', off = line.state === 'SOMEONE_ELSE' ? nowWords(line) : !on && line.read ? `${line.read.state === 'NOT_FOUND' ? `Not in ${nameOf(line.read.service)}` : OFF[line.read.state] ?? 'Off'}.` : '';
  if (aside.why === 'REPLACED') return then([asideWords(account, aside), ...(!on ? [off] : line.known ? signsIn(line) : [...moveFirst(line), 'Turn it off if nobody needs it.'])].filter(Boolean).join(' '), on ? knownWords(line.known, true) : []);
  const lists = on ? 'IT’s finished removal lists it, but it is still on.' : line.list === 'BY_HAND' ? 'IT’s finished removal lists it, but it was still on when it was last read.' : undefined;
  return then([asideWords(account, aside, lists), off, ...(on ? moveFirst(line) : line.list === 'BY_HAND' ? [`Check it in ${account.kind === 'EMAIL' ? 'Google' : 'RingCentral'}. It leaves this list after the next read, or once they have left and you confirm it.`] : [])].filter(Boolean).join(' '), on ? knownWords(line.known) : []);
}
/** Someone here signs in to a load board with the email of someone who left: whose it is, and what puts it right. */
export const signInWords = (seat: Seat, board: Board | undefined, left: SignIn['left']) => `Signs in with ${seat.signInEmail}, the email of ${list(left.map(one => `${one.name}, who ${leftOnWords(one.leftOn).replace('Left', 'left')}`))}. Change the sign-in on ${board?.name ?? 'the load board'}, then record it.`;
/** Why a row is where it is, and what to do about it. */
export function lineWords(account: Account, line?: Line): Words | null {
  if (!line) return only(whyWords(account));
  // but: the account itself is on, not only the leaver's own user.
  if (account.aside) return asideLine(account, account.aside, line);
  const { read } = line, on = line.state === 'ON', but = on && !read?.ownUser, was = line.list === 'BY_HAND' && !line.ownSeen, leaver = account.holders.find(holder => holder.status === 'LEFT');
  if (line.state === 'SOMEONE_ELSE') return [nowWords(line)];
  if (line.usedOff) return [`${list(account.users.map(user => user.name))} ${account.users.length === 1 ? 'is' : 'are'} recorded as using it, but it is off. Ask ${account.users.length === 1 ? `${whose(first(account.users[0].name))} manager` : 'their managers'} to correct the record.`];
  const reason = account.reason === 'CLOSED_BY_REMOVAL' ? but ? 'IT’s finished removal lists it, but it is still on.' : was ? 'IT’s finished removal lists it, but it was still on when it was last read.' : on || line.ownSeen ? 'IT’s finished removal lists it.' : 'On IT’s finished removal.'
    : account.reason === 'CHECKED' ? `${answered('Confirmed off', account.closure)}${but ? ', but it is on' : was ? ', but it was still on when it was last read' : ''}.${account.closure?.note ? ` ${account.closure.note}` : ''}`
      : account.reason === 'CLOSED_ELSEWHERE' ? `${answered(leaver ? `Closed on ${whose(leaver.name)} page` : 'Closed', account.closure)}${but ? ', but it is on' : was ? ', but it was still on when it was last read' : ''}.${on || line.list ? '' : ' Only an administrator can open it again, there.'}`
        : whyWords(account);
  if (on) return then([account.users.length ? read?.ownUser ? disableTheirs(account.users, leaver?.name ?? null) : stillUsed(account.users) : reason, ...moveFirst(line)].filter(Boolean).join(' '), knownWords(line.known));
  if (line.half && line.other?.ownUser) return ['Their own RingCentral user is still on. Disable it there first, then confirm the email.'];
  if (line.half) return [`Its ${line.half === 'EMAIL' ? 'email is still on in Google' : 'number is still on in RingCentral'}. Turn that off first, then confirm the ${account.kind === 'EMAIL' ? 'email' : 'number'}.`];
  if (line.ownSeen) return [`${account.users.length ? '' : `${reason ?? ''} `}${leaver ? whose(first(leaver.name)) : 'Their'} own RingCentral user was still on when it was last read. This number wasn’t on it.${account.users.length ? ` ${list(account.users.map(user => user.name))} still ${account.users.length === 1 ? 'uses' : 'use'} the number.` : ''}`.trim()];
  if (line.list === 'BY_HAND' && account.users.length) return [stillUsed(account.users)];
  if (line.list || !read) return only(reason);
  // Off by a read: why nothing is asked, and its date once it is old.
  const dated: Words = read.since ? ['On ', { at: read.since }, ', the last read.'] : [];
  const said = line.openAt ? `Their account at ${line.openAt} is still open in the workspace.` : ['ON_REMOVAL', 'CLOSED_BY_REMOVAL', 'CHECKED', 'CLOSED_ELSEWHERE'].includes(account.reason ?? '') ? reason : null;
  return said ? dated.length ? [`${said} `, ...dated] : [said] : dated.length ? dated : ['Last read ', { at: read.at }, '.'];
}
const only = (text: string | null): Words | null => text ? [text] : null;
/** A leaver's RingCentral user with no row of its own. One only a copy that has ended saw on is to check by hand. */
export function extraWords(extra: Extra): { on: boolean; read: Words; why: Words } {
  const people = list(extra.names), theirs = whose(first(extra.name));
  if (extra.unread) return { on: false, read: unreadWords(extra.unread, 'NUMBER'), why: [`${extra.why === 'NO_RECORD' ? `${theirs} RingCentral user was still on when it was last read. The workspace has no record of this number.` : extra.why === 'RECORDED_HERE' ? `The number is recorded for ${people} now, but it was still on ${theirs} user when it was last read.` : extra.why === 'RECORDED' ? `The number was still on ${theirs} RingCentral user when it was last read.` : `${theirs} RingCentral user was still on when it was last read. This number wasn’t on it.`} Check it in ${ofMc('RINGCENTRAL', extra.unread.mcName)}. It stays here until RingCentral is read again.`] };
  const read: Words = extra.why === 'MOVED' ? ownUserWords(extra.name, extra.state, extra.extension, extra.since) : onWords(extra.state, null, extra.since);
  return { on: true, read, why: then(extra.why === 'NO_RECORD' ? 'The workspace has no record of this number.' : extra.why === 'RECORDED_HERE' ? `The number is recorded for ${people} now, but it is still on ${theirs} user.` : people ? `The number is recorded for ${people} now.` : '', knownWords(extra.known)) };
}

const n = (count: number, one: string, many: string) => count === 1 ? `1 ${one}` : `${count} ${many}`;
/** The alert on top: the first that fits, and what else there is. emergency: RingCentral isn't theirs to see, so it isn't named. inAll: a company is chosen, and the alert still counts every one. */
export function alertOf(says: RegisterSays, emergency: boolean, inAll = false): ReturnType<typeof alertFor> {
  const alert = alertFor(says, emergency);
  return inAll ? { ...alert, words: [...alert.words, `${alert.words.length ? ' ' : ''}In all companies.`] } : alert;
}
function alertFor(says: RegisterSays, emergency: boolean): { tone: 'danger' | 'warning' | 'info' | 'success'; title: string; words: Words } {
  const { stillOn, leaving, marked, numbersOpen, byHand, fix } = says.counts;
  const rest = [{ key: 'numbersOpen', words: numbersOpen ? n(numbersOpen, 'number still open', 'numbers still open') : '' }, { key: 'byHand', words: byHand ? `${byHand} to check by hand` : '' }, { key: 'fix', words: fix ? n(fix, 'record to correct', 'records to correct') : '' }, { key: 'marked', words: marked ? `${marked} marked as known` : '' }];
  const also = (key: string) => { const others = rest.filter(item => item.words && item.key !== key).map(item => item.words); return others.length ? `Also: ${list(others)}.` : ''; };
  // "a, b and c", as the design writes it.
  const text = (key: string, before = '') => [[before, also(key).replace(/, and /, ' and ')].filter(Boolean).join(' ')].filter(Boolean);
  if (stillOn) return { tone: 'danger', title: `${n(stillOn, 'account is', 'accounts are')} still on for ${whoWords(stillOn, leaving)}`, words: text('stillOn') };
  if (numbersOpen) return { tone: 'warning', title: n(numbersOpen, 'number still open for someone who left', 'numbers still open for people who left'), words: text('numbersOpen', 'This goes by the workspace’s records only.') };
  if (byHand) return { tone: 'warning', title: n(byHand, 'account to check by hand', 'accounts to check by hand'), words: text('byHand') };
  if (fix) return { tone: 'warning', title: n(fix, 'record to correct', 'records to correct'), words: text('fix', 'A record is missing, wrong or out of date.') };
  if (marked) return { tone: 'info', title: n(marked, 'account is still on, marked as known', 'accounts are still on, marked as known'), words: ['Its row says who marked it, and why.'] };
  if (says.oldReads.length) return { tone: 'warning', title: 'Nothing flagged, but not everything was read', words: says.oldReads.flatMap((old, index) => [`${index ? ' ' : ''}${ofMc(old.service, old.mcName)} hasn’t been read since `, { at: old.since }, '.']) };
  const read = ['GOOGLE', ...(emergency ? [] : ['RINGCENTRAL'])], done = read.filter(service => says.reads.some(one => one.service === service)).map(nameOf), not = read.map(nameOf).filter(name => !done.includes(name));
  return { tone: 'success', title: 'Nothing flagged', words: [done.length ? `Nothing needs attention at the last read of ${list(done)}.${not.length ? ` ${not[0]} hasn’t been read.` : ''}` : `Nothing needs attention in the workspace’s records. ${list(not)} ${not.length > 1 ? 'haven’t' : 'hasn’t'} been read.`] };
}
/** When both were last read, with a line of its own for each account that isn't as it should be. */
export function readsLines(says: RegisterSays): Words[] {
  const several = says.reads.some(read => read.several);
  const last: Words = says.reads.length ? ['Last read: ', ...says.reads.flatMap((read, index): Words => [`${index ? ', ' : ''}${nameOf(read.service)} `, { at: read.at }]), `${several ? says.reads.length > 1 ? ' (the oldest of each)' : ' (the oldest)' : ''}. A change made there since then shows after the next read.`] : [];
  return [...(last.length ? [last] : []), ...says.exceptions.map(({ service, mcName, why, since }): Words => why === 'FAILING' ? [`Couldn’t read ${ofMc(service, mcName)} since `, { at: since ?? '' }, ', showing that read.'] : [`${ofMc(service, mcName)} ${why === 'CHECKS_OFF' ? 'checks are off' : 'hasn’t been read yet'}.`])];
}

const LISTS: Record<string, [string, string]> = {
  STILL_ON: ['Still on for people who left', 'They may still be able to sign in or call. Turn each one off in Google or RingCentral, unless its row says people here still use it. It leaves this list after the next read.'],
  NUMBERS_OPEN: ['Numbers still open for people who left', 'These go by the workspace’s records only. RingCentral isn’t shown to the emergency administrator.'],
  BY_HAND: ['Check by hand', 'The workspace can’t see whether these are off. Check each one in Google, RingCentral or the load board.'],
  FIX: ['Records to correct', 'A record is missing, wrong or out of date.'] };
/** rows: with someone in it who hasn't left yet, Still on says so. */
export const listTitle = (key: string, rows: ListRow[] = []) => key === 'STILL_ON' && rows.some(isEarly) ? `Still on for ${whoWords(2, rows.every(isEarly) ? 2 : 1)}` : LISTS[key]?.[0] ?? 'More to check';
const isEarly = (row: ListRow) => row.type === 'ACCOUNT' && row.account.aside?.why === 'TURNED_OFF';
/** What a list is; Still on says how many of each it holds, and how many are marked as known, which the home page doesn't count. */
export function listText({ key, rows }: RegisterListRows, emergency: boolean): string {
  const text = LISTS[key]?.[1] ?? '';
  if (key !== 'STILL_ON') return emergency ? text.replace('Google, RingCentral or', 'Google or') : text;
  const emails = rows.filter(row => row.type === 'ACCOUNT' && row.account.kind === 'EMAIL').length, numbers = rows.length - emails, marked = rows.filter(row => row.type === 'ACCOUNT' ? row.line?.known : row.type === 'EXTRA' && row.extra.known).length;
  return `${list([emails ? n(emails, 'email', 'emails') : '', numbers ? n(numbers, 'number', 'numbers') : ''].filter(Boolean))}${marked ? `, ${marked} of them marked as known` : ''}. ${emergency ? text.replace(' or call', '').replace('Google or RingCentral', 'Google') : text}`;
}
/** An account found by who holds it, its email, number or extension, or the address its row shows it under in Google. */
export const lineMatches = (account: Account, line: Line | undefined, search: string, extension?: string | null) => accountMatches(account, search) || extensionMatches(account.value, extension, search) || !!line?.read?.main?.toLowerCase().includes(search.trim().toLowerCase());
/** The API's lists, each row found; one the page doesn't have (a newer kind) is left out. */
export function listsOf(data: AccountsRegister, says: RegisterSays): RegisterListRows[] {
  const accounts = new Map(data.accounts.map(account => [saysId(account), account])), lines = new Map(says.lines.map(line => [line.id, line]));
  return says.lists.map(({ key, rows }) => ({ key, rows: rows.flatMap(({ type, id }): ListRow[] => {
    const account = accounts.get(id), extra = says.extras.find(item => item.id === id), seat = data.seats.find(item => item.id === id), board = data.boards.find(item => item.id === id);
    if (type === 'ACCOUNT') return account ? [accountRow(account, lines.get(id))] : [];
    if (type === 'EXTRA') return extra ? [extraRow(extra)] : [];
    if (type === 'SEAT') return seat ? [seatRow(seat, data.boards.find(item => item.id === seat.accountId), says)] : [];
    return type === 'BOARD' && board ? [{ id: `reg-over-${id}`, type, board }] : [];
  }) })).filter(entry => entry.rows.length);
}
/** The compare page, at the account and the list that hold this row; never the email or number in the address. replaced: on and allowed to be, so it is in Matching. */
export const compareHref = (kind: string, account: string | null, known: boolean, replaced = false) => `/it/accounts-register/${kind === 'EMAIL' ? 'google' : 'ringcentral'}?list=${replaced ? 'matching' : known ? 'known' : 'left'}${account ? `&account=${encodeURIComponent(account)}` : ''}`;
export const showNumber = (extra: Extra) => `${phoneLabel(extra.number)}${extra.extension && extra.why !== 'MOVED' ? `, ext. ${extra.extension}` : ''}`;
export const rowName = (row: ListRow) => row.type === 'ACCOUNT' ? showAccount(row.account) : row.type === 'EXTRA' ? showNumber(row.extra) : row.type === 'SEAT' ? `${whose(row.seat.name)} seat on ${row.board?.name ?? 'a load board account'}` : row.board.name;
