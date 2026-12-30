import type { AccountsNeedYou, AccountsRegisterSays, TurningOff } from '../lib/api-schemas.ts';
import { accountsRegister } from './admin.ts';
import { googleCompare, googleConnection, googleSettings } from './google.ts';
import { rcCompare } from './ringcentral.ts';
import { fullName, MCS, PEOPLE, TEAMS, uid } from './world.ts';

type Says = AccountsRegisterSays['says'];
type Line = Says['lines'][number];
const DAY = 86_400_000;

/** Slice 4: what IT's home counts, from the same records as the pages its rows open. */
export function accountsNeedYou(role: string): AccountsNeedYou {
  const { says } = accountsRegisterSays(role), google = googleCompare();
  return { google: says.lines.filter(line => line.list === 'STILL_ON' && line.id.startsWith('EMAIL:') && !line.known).length, ringcentral: rcCompare(role).rows.filter(row => row.kind === 'LEFT_ENABLED' && !row.known).length, byHand: says.counts.byHand,
    leaving: { google: google.rows.filter(row => row.aside === 'TURNED_OFF' && !row.known).length, ringcentral: 0 } };
}
/**
 * Section 99, slice 2: the register with what Google and RingCentral say. What is on, marked as known and signed in comes from the demo's
 * own two compare pages, so a red row here is a red row there; the rest has one row of each other state.
 */
export function accountsRegisterSays(role: string): AccountsRegisterSays {
  const data = accountsRegister(), google = googleCompare(), rc = rcCompare(role);
  const key = (value: string) => value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const old = (at: string | null | undefined) => at && Date.now() - Date.parse(at) > DAY ? at : null;
  const read = (service: string, state: string, account: string, over: Partial<NonNullable<Line['read']>> = {}): Line['read'] => {
    const at = (service === 'GOOGLE' ? google.accounts : rc.accounts)?.find(one => one.key === account)?.lastGoodReadAt ?? new Date().toISOString();
    return { service, state, main: null, signedIn: null, signedInAfter: false, since: old(at), at, ownUser: null, now: null, ...over };
  };
  const cedar = google.accounts!.find(one => one.mcName?.startsWith('Cedar'))!.key, bluebird = google.accounts!.find(one => one.mcName?.startsWith('Bluebird'))!.key, northwind = rc.accounts!.find(one => one.mcName.startsWith('Northwind'))!.key;
  const byHand = (service: string): Partial<Line> => ({ list: 'BY_HAND', unread: { service, why: 'NO_ACCOUNT', mcName: null, since: null } });
  const OFF: Record<string, Partial<Line>> = {
    '(202) 555-0182': { state: 'DISABLED', read: read('RINGCENTRAL', 'DISABLED', northwind) },
    '(202) 555-0181': byHand('RINGCENTRAL'), 'nights@harborline.example.test': byHand('GOOGLE'),
    '(202) 555-0183': { state: 'OFF', button: 'NOT_CLOSED' },
    'owen.price@cedar.example.test': { state: 'SUSPENDED', read: read('GOOGLE', 'SUSPENDED', cedar) },
    'owen.nights@bluebird.example.test': { state: 'SUSPENDED', read: read('GOOGLE', 'SUSPENDED', bluebird), openAt: 'Bluebird Logistics', button: 'CLOSE_RECORD' },
    'owen.loads@bluebird.example.test': { state: 'SOMEONE_ELSE', read: read('GOOGLE', 'ACTIVE', bluebird, { now: { name: 'Diego Alvarez', by: 'ALIAS' } }) } };
  const kept = data.accounts.flatMap((account): Line[] => {
    if (account.aside?.why !== 'REPLACED') return [];
    const row = rc.rows.find(one => one.aside && key(one.number) === key(account.value)), id = `${account.kind}:${account.kind === 'EMAIL' ? account.value : key(account.value)}`;
    const known = row?.known ?? null;
    return [{ id, list: row && !known ? 'FIX' : null, state: row ? 'ON' : 'SUSPENDED', read: row ? read('RINGCENTRAL', 'ENABLED', northwind) : read('GOOGLE', 'SUSPENDED', 'main'), unread: null, known, keep: row && !known ? '0'.repeat(64) : null, usedOff: false, signsIn: [], half: null, openAt: null, button: row ? 'COMPARE' : null, menu: row ? [known ? 'NOT_KEPT_ON' : 'KEEP_ON', 'MAILBOX'] : [], account: row?.account ?? null }];
  });
  const lines = [...kept, ...data.accounts.filter(account => account.aside?.why === 'TURNED_OFF' || account.holders.length && account.holders.every(holder => holder.status === 'LEFT') && account.state !== 'IN_USE').map((account): Line => {
    const early = !!account.aside;
    const id = `${account.kind}:${account.kind === 'EMAIL' ? account.value : key(account.value)}`, left = account.holders[0].leftOn ?? '';
    const base: Line = { id, list: null, state: null, read: null, unread: null, known: null, usedOff: false, signsIn: [], half: null, openAt: null, button: null, menu: [], account: null };
    const inGoogle = account.kind === 'EMAIL' ? google.rows.find(row => row.kind === 'LEFT_ACTIVE' && row.email === account.value) : undefined;
    const inRc = account.kind === 'NUMBER' ? rc.rows.find(row => row.kind === 'LEFT_ENABLED' && key(row.number) === key(account.value)) : undefined;
    const known = (inGoogle ?? inRc)?.known, found = (inGoogle ?? inRc)?.account ?? null;
    if (inGoogle || inRc) {
      const listed = account.reason === 'ON_REMOVAL', signedIn = inGoogle?.google?.lastLoginDay ?? null;
      return { ...base, list: 'STILL_ON', state: 'ON', known: known ?? null, account: found, button: listed ? 'REMOVAL' : 'COMPARE',
        menu: listed || early || account.state === 'CLOSED' ? [] : ['MAILBOX'],
        read: inGoogle ? read('GOOGLE', 'ACTIVE', found!, { main: inGoogle.google?.main ?? null, signedIn, signedInAfter: !!signedIn && !early && signedIn > left }) : read('RINGCENTRAL', inRc!.rc!.state, found!, { ownUser: inRc!.ownUser ? { extension: inRc!.rc!.extension } : null }) };
    }
    const over = OFF[account.value] ?? byHand(account.kind === 'EMAIL' ? 'GOOGLE' : 'RINGCENTRAL');
    return { ...base, ...over, ...(over.list === 'BY_HAND' ? { button: account.closing ? 'CLOSE' : 'MAILBOX', menu: account.closing && account.canRecordMailbox ? ['MAILBOX'] : [] } : {}) };
  })];
  const has = new Set(lines.filter(line => line.list === 'STILL_ON').map(line => line.id));
  const extras = rc.rows.filter(row => row.kind === 'LEFT_ENABLED' && !has.has(`NUMBER:${key(row.number)}`)).map(row => ({ id: `EXTRA:${row.account}:${row.key}`, memberId: row.here!.memberId ?? undefined, number: row.number, extension: row.rc!.extension, name: row.here!.name, leftOn: row.here!.leftOn ?? null,
    removalId: null, unread: null, state: row.rc!.state, since: null, known: row.known ? { note: row.known.note, by: row.known.by } : null, account: row.account ?? null, why: 'NO_RECORD', names: [] }));
  const leftOn = new Map(data.accounts.flatMap(account => account.holders.map(holder => [holder.memberId, holder.leftOn ?? ''] as const)));
  const leftOf = (line: Line) => data.accounts.find(account => `${account.kind}:${account.kind === 'EMAIL' ? account.value : key(account.value)}` === line.id)!.holders[0].leftOn ?? '9999';
  const stillOn = [...lines.filter(line => line.list === 'STILL_ON').map(line => ({ type: 'ACCOUNT', id: line.id, known: !!line.known, after: !!line.read?.signedInAfter, left: leftOf(line) })), ...extras.map(extra => ({ type: 'EXTRA', id: extra.id, known: !!extra.known, after: false, left: extra.leftOn ?? '' }))]
    .sort((a, b) => Number(a.known) - Number(b.known) || Number(b.after) - Number(a.after) || a.left.localeCompare(b.left));
  const hand = [...lines.filter(line => line.list === 'BY_HAND').map(line => ({ type: 'ACCOUNT', id: line.id, left: leftOf(line) })), ...data.seats.filter(seat => seat.memberStatus === 'LEFT').map(seat => ({ type: 'SEAT', id: seat.id, left: leftOn.get(seat.memberId) ?? '' }))].sort((a, b) => a.left.localeCompare(b.left));
  const signIns = data.seats.flatMap(seat => { const item = seat.memberStatus === 'LEFT' ? undefined : data.accounts.find(one => one.value === seat.signInEmail && one.holders.length && one.holders.every(holder => holder.status === 'LEFT')); return item ? [{ id: seat.id, left: item.holders.map(holder => ({ name: holder.name, leftOn: holder.leftOn ?? null })) }] : []; });
  const account = (item: { kind: string; value: string }) => ({ type: 'ACCOUNT', id: `${item.kind}:${item.kind === 'EMAIL' ? item.value : key(item.value)}` });
  const fix = [...data.accounts.filter(item => item.state === 'NO_OWNER').map(account), ...data.accounts.filter(item => item.heldBy?.counted).map(account), ...data.boards.filter(board => board.paidSeats !== null && board.used > board.paidSeats).map(board => ({ type: 'BOARD', id: board.id })), ...signIns.map(({ id }) => ({ type: 'SEAT', id })), ...kept.filter(line => line.list === 'FIX').map(({ id }) => ({ type: 'ACCOUNT', id }))];
  const ref = ({ type, id }: { type: string; id: string }) => ({ type, id }), marked = stillOn.filter(row => row.known).length;
  const services = [['GOOGLE', google.accounts!], ['RINGCENTRAL', rc.accounts!]] as const;
  // What a window is told of each email or number: that a read says it is off, and how.
  const accounts = data.accounts.map(item => { const line = lines.find(one => one.id === `${item.kind}:${item.kind === 'EMAIL' ? item.value : key(item.value)}`);
    return !item.closing || !line?.read || line.state === 'ON' ? item : { ...item, closing: { ...item.closing, values: item.closing.values.map(value => value.value === item.value ? { ...value, read: 'OFF', state: line.state } : value) } }; });
  return { ...data, accounts, says: { ...placesOf(data, google, rc, extras), people: peopleOf(data, extras), lines, extras, signIns, lists: [{ key: 'STILL_ON', rows: stillOn.map(ref) }, { key: 'BY_HAND', rows: hand.map(ref) }, { key: 'FIX', rows: fix.map(ref) }].filter(entry => entry.rows.length),
    counts: { stillOn: stillOn.length - marked, leaving: data.accounts.filter(item => item.aside?.why === 'TURNED_OFF').length, marked, numbersOpen: 0, byHand: hand.length, fix: fix.length },
    reads: services.map(([service, accounts]) => { const good = accounts.flatMap(one => one.lastGoodReadAt ?? []); return { service, at: [...good].sort()[0], several: good.length > 1 }; }),
    exceptions: services.flatMap(([service, accounts]) => accounts.flatMap((one): Says['exceptions'] => !one.lastGoodReadAt ? [{ service, mcName: one.mcName, why: 'NOT_READ', since: null }] : one.paused || one.failureCode ? [{ service, mcName: one.mcName, why: 'FAILING', since: one.lastGoodReadAt }] : [])),
    oldReads: [] } };
}

/** Slices 6 and 7: everyone working here, and whoever else the register names. A support is at the company of whoever they help. */
function peopleOf(data: ReturnType<typeof accountsRegister>, extras: Says['extras']): Says['people'] {
  const left = new Map(data.accounts.flatMap(account => account.holders.filter(holder => holder.status === 'LEFT').map(holder => [holder.memberId, holder.leftOn ?? null] as const)));
  const ids = new Set([...data.accounts.flatMap(account => [...account.holders, ...account.users, ...(account.keptFor ?? [])]), ...data.seats, ...extras].map(one => one.memberId)), find = (id: string | undefined) => PEOPLE.find(person => person.id === id);
  const rowOf = (id: string, kind: string) => { const mine = data.accounts.filter(account => account.kind === kind && [...account.holders, ...account.users].some(one => one.memberId === id)), who = find(id), last = (value: string | undefined) => value?.replace(/\D/g, '').slice(-10), own = mine.find(account => kind === 'EMAIL' ? account.value === who?.companyEmail : last(account.value) === last(who?.ringCentral)) ?? mine.find(account => account.holders.some(one => one.memberId === id && !one.sources.every(source => source === 'OTHER_COMPANY'))) ?? mine[0];
    return own ? `${kind}:${kind === 'EMAIL' ? own.value : own.value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')}` : null; };
  const listed = PEOPLE.filter(person => ids.has(person.id) || person.status !== 'LEFT').map(person => ({ memberId: person.id, name: fullName(person), position: person.position === 'SUPPORT' ? person.supportType ?? 'SUPPORT' : 'DISPATCHER',
    company: left.has(person.id) ? null : (person.position === 'SUPPORT' ? TEAMS.find(team => team.id === person.assists?.teamId)?.mc ?? find(person.assists?.dispatcherId)?.mc : person.mc)?.name ?? null,
    status: left.has(person.id) ? 'LEFT' : person.status, leftOn: left.get(person.id) ?? null, setupId: person.status === 'ONBOARDING' ? uid(14, 6) : null, removalId: data.accounts.find(account => account.removalId && account.holders.some(holder => holder.memberId === person.id))?.removalId ?? null }));
  return listed.map(person => { const email = rowOf(person.memberId, 'EMAIL'), number = rowOf(person.memberId, 'NUMBER'), mc = MCS.find(one => one.name === person.company), asked = person.status !== 'LEFT' && !person.setupId;
    return { ...person, companyKey: mc?.id ?? null, email, number, missing: [...(asked && !email ? ['EMAIL'] : []), ...(asked && !number && person.position === 'DISPATCHER' ? ['NUMBER'] : [])] }; }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Slice 5: whose each account is, its extension, and what isn't in the workspace, from the same two compare pages. The demo's main company is Northwind's Google. */
function placesOf(data: ReturnType<typeof accountsRegister>, google: ReturnType<typeof googleCompare>, rc: ReturnType<typeof rcCompare>, extras: Says['extras']): Pick<Says, 'companies' | 'places' | 'outside'> {
  const key = (value: string) => value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''), MAIN = { key: 'main', name: 'UGEM Consulting' };
  const named = (name: string) => { const mc = MCS.find(one => one.name === name); return { key: mc?.id ?? `other:${name.toLowerCase()}`, name }; };
  const at = (accounts: readonly { key: string; mcName: string | null }[] | undefined, account: string | null | undefined) => { const one = accounts?.find(item => item.key === account); return !one ? null : one.mcName ? named(one.mcName) : MAIN; };
  const ofEmail = (email: string) => at(google.accounts, google.accounts?.find(one => email.endsWith(`@${one.domain}`))?.key) ?? (email.endsWith('@harborline.example.test') ? named('Harbor Line') : null);
  const inRc = (number: string) => rc.rows.find(row => key(row.number) === key(number) && row.account);
  const rows = [...data.accounts.map(account => { const row = account.kind === 'NUMBER' && account.value !== '(202) 555-0181' ? inRc(account.value) : undefined; // One no connected account covers.
    return { id: `${account.kind}:${account.kind === 'EMAIL' ? account.value : key(account.value)}`, extension: row?.extension ?? null, company: account.kind === 'EMAIL' ? ofEmail(account.value) : account.heldBy?.people.find(person => person.company)?.company ? named(account.heldBy.people.find(person => person.company)!.company!) : at(rc.accounts, row?.account) }; }),
  ...data.boards.map(board => ({ id: board.id, extension: null, company: board.company ? named(board.company) : null })), ...extras.map(extra => ({ id: extra.id, extension: extra.extension, company: at(rc.accounts, extra.account) }))];
  const outside = [...google.rows.filter(row => row.kind === 'NOBODY_HERE').map(row => ({ service: 'GOOGLE', value: row.email, state: row.google!.state as string, account: row.account!, company: at(google.accounts, row.account) ?? MAIN, known: !!row.known, former: row.here?.userId ? row.here.name : null, moved: null })),
    ...rc.rows.filter(row => row.kind === 'NOBODY_HERE').map(row => ({ service: 'RINGCENTRAL', value: row.number, state: row.rc!.state as string, account: row.account!, company: at(rc.accounts, row.account) ?? MAIN, known: !!row.known, former: null, moved: row.here?.name ?? null }))]
    .sort((a, b) => Number(!!b.former) - Number(!!a.former));
  const companies = [...new Map([...rows.flatMap(row => row.company ?? []), ...outside.map(one => one.company)].map(company => [company.key, company])).values()].sort((a, b) => Number(b.key === 'main') - Number(a.key === 'main') || a.name.localeCompare(b.name));
  return { companies, places: rows.map(({ company, ...row }) => ({ ...row, companies: company ? [company.key] : [] })), outside: outside.map(one => ({ ...one, company: one.company.key })) };
}

/** Section 99, slice 3: what turning a connection's checks off, or removing it, does to the leavers' accounts above. A finished removal's account shows as Off once the connection is removed. */
export function turningOff(service: string, connection: string, how: string): TurningOff | null {
  const google = service === 'google', domain = connection === 'main' ? googleSettings().domain : googleConnection(connection)?.domain, removed = how === 'remove';
  const { says, ...data } = accountsRegisterSays('SYSTEM_ADMIN'), id = (account: { kind: string; value: string }) => `${account.kind}:${account.kind === 'EMAIL' ? account.value : account.value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')}`;
  if (google && !domain) return null;
  // Every OFF number in the demo is in Northwind's account, the first one compared.
  const first = says.lines.find(line => line.state === 'ON' && line.read?.service === 'RINGCENTRAL' && !line.read.since)?.account;
  const mine = says.lines.filter(line => line.read && data.accounts.find(one => id(one) === line.id)!.aside?.why !== 'REPLACED' && (google ? line.read.service === 'GOOGLE' && line.id.endsWith(`@${domain}`) : line.read.service === 'RINGCENTRAL' && (line.account ?? first) === connection));
  const on = mine.filter(line => line.state === 'ON'), extras = google ? [] : says.extras.filter(extra => extra.account === connection), rest = mine.filter(line => line.state !== 'ON' && !line.openAt);
  const rows = [...on.map((line): TurningOff['stillOn'][number] => {
    const account = data.accounts.find(one => id(one) === line.id)!, closed = removed && account.state === 'CLOSED';
    return { kind: account.kind, value: account.value, people: account.holders.map(holder => ({ name: holder.name, leftOn: holder.leftOn ?? null })), users: account.users.map(user => user.name), signsIn: line.signsIn, ownUser: !!line.read!.ownUser, known: !!line.known,
      after: closed ? 'OFF' : 'BY_HAND', why: account.aside ? 'EARLY' : account.reason === 'CLOSED_BY_REMOVAL' ? 'REMOVAL' : null };
  }), ...extras.map((extra): TurningOff['stillOn'][number] => ({ kind: 'NUMBER', value: extra.number, people: [{ name: extra.name, leftOn: extra.leftOn }], users: [], signsIn: [], ownUser: false, known: !!extra.known, after: removed ? 'GONE' : 'BY_HAND', why: null }))].sort((a, b) => Number(a.known) - Number(b.known));
  const someoneElse = rest.filter(line => line.state === 'SOMEONE_ELSE').length;
  return { stillOn: rows.slice(0, 5), counts: { untilRead: removed ? 0 : extras.length, stillOn: rows.length, leaving: on.filter(line => data.accounts.find(one => id(one) === line.id)!.aside).length, off: rest.length - someoneElse, someoneElse, byHand: rows.filter(row => row.after === 'BY_HAND').length + rest.length }, since: on.find(line => line.read!.since)?.read!.since ?? null };
}
