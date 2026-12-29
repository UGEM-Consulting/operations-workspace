import type { LeftHolder } from '../src/modules/it/last-read';
import { lineOf, type RegisterLine } from '../src/modules/register-says/register-says';

// Section 99, slice 2: every state of the register against every state a read can find: the list, the badge and the button.
type Ask = Parameters<typeof lineOf>[0];
const NOW = new Date('2026-12-29T12:00:00Z'), READ = new Date('2026-12-29T09:00:00Z'), EMAIL = 'casey.hart@example.test';
const holder = (over: object = {}) => ({ memberId: 'm1', name: 'Casey Hart', status: 'LEFT', leftOn: '2026-12-20', closed: false, ...over });
const base = { kind: 'EMAIL', value: EMAIL, state: 'LEFT_OPEN', reason: 'NO_REMOVAL', holders: [holder()], users: [], removalId: null, closure: null, closing: { companies: [], values: [{ kind: 'EMAIL', value: EMAIL }] }, canRecordMailbox: true };
const REGISTER: Record<string, object> = {
  'nothing recorded': base,
  'on an open removal': { ...base, reason: 'ON_REMOVAL', removalId: 'r1', closing: null, canRecordMailbox: false },
  'closed by a removal': { ...base, state: 'CLOSED', reason: 'CLOSED_BY_REMOVAL', closing: null, canRecordMailbox: false, holders: [holder({ closed: true })] },
  'confirmed off': { ...base, state: 'CLOSED', reason: 'CHECKED', closing: null, canRecordMailbox: false, closure: { id: 'c1', version: 1, by: 'Taylor Brooks', on: '2026-12-21', note: null } },
  'closed at another company': { ...base, state: 'CLOSED', reason: 'CLOSED_ELSEWHERE', closing: null, canRecordMailbox: false, closure: { by: 'Taylor Brooks', on: '2026-12-21' } },
  'people here use it': { ...base, state: 'NO_OWNER', reason: 'NO_OWNER', closing: null, users: [{ memberId: 'm2', name: 'Riley Stone', status: 'ACTIVE' }] },
};
const said = (says: string, state: string, over: object = {}) => ({ says, state, readAt: READ, mcName: null, account: 'main', ...over });
const READS: Record<string, object | undefined> = { on: said('ON', 'ACTIVE'), suspended: said('OFF', 'SUSPENDED'), 'someone else’s': said('SOMEONE_ELSE', 'ACTIVE', { now: { name: 'Riley Stone', by: 'ALIAS' } }), answered: said('ANSWERED', 'ACTIVE'), 'too old': said('NOT_CHECKED', 'NOT_FOUND'), 'no read': undefined };
const line = (register: string, read: string, over: Partial<Record<keyof Ask, unknown>> = {}) => {
  const account = REGISTER[register] as { holders: { status: string; closed: boolean }[] };
  const holders: (LeftHolder & { closed: boolean })[] = account.holders.map(one => ({ ...one, open: true, leftWhen: null, answeredAt: null, setupAt: null }));
  return lineOf({ account, raw: { holders }, said: READS[read], unread: { why: 'NO_ACCOUNT', mcName: null }, seenOn: false, others: [], signsIn: [], canChange: true, shown: true, now: NOW, ...over } as unknown as Ask);
};
const brief = (found: RegisterLine | null) => found && [found.list, found.state, found.button, found.menu.join()].map(part => part || '-').join(' ');

describe('A leaver’s row on the Accounts register (section 99)', () => {
  // list, badge, button, menu
  const expected: Record<string, Record<string, string>> = {
    'nothing recorded': { on: 'STILL_ON ON COMPARE MAILBOX', suspended: '- SUSPENDED - -', 'someone else’s': '- SOMEONE_ELSE - -', answered: 'BY_HAND - CLOSE MAILBOX', 'too old': 'BY_HAND - CLOSE MAILBOX', 'no read': 'BY_HAND - CLOSE MAILBOX' },
    'on an open removal': { on: 'STILL_ON ON REMOVAL -', suspended: '- SUSPENDED REMOVAL -', 'someone else’s': '- SOMEONE_ELSE REMOVAL -', answered: 'BY_HAND - REMOVAL -', 'too old': 'BY_HAND - REMOVAL -', 'no read': 'BY_HAND - REMOVAL -' },
    'closed by a removal': { on: 'STILL_ON ON COMPARE -', suspended: '- SUSPENDED - -', 'someone else’s': '- SOMEONE_ELSE - -', answered: '- OFF - -', 'too old': '- OFF - -', 'no read': '- OFF - -' },
    'confirmed off': { on: 'STILL_ON ON COMPARE NOT_CLOSED,MAILBOX', suspended: '- SUSPENDED - -', 'someone else’s': '- SOMEONE_ELSE - -', answered: '- OFF NOT_CLOSED -', 'too old': '- OFF NOT_CLOSED -', 'no read': '- OFF NOT_CLOSED -' },
    'closed at another company': { on: 'STILL_ON ON COMPARE -', suspended: '- SUSPENDED - -', 'someone else’s': '- SOMEONE_ELSE - -', answered: '- OFF - -', 'too old': '- OFF - -', 'no read': '- OFF - -' },
    'people here use it': { on: 'STILL_ON ON COMPARE MAILBOX', suspended: 'FIX SUSPENDED - -', 'someone else’s': '- SOMEONE_ELSE - -', answered: 'FIX - MAILBOX -', 'too old': 'FIX - MAILBOX -', 'no read': 'FIX - MAILBOX -' },
  };
  for (const [register, reads] of Object.entries(expected)) for (const [read, words] of Object.entries(reads)) it(`${register}, ${read}`, () => expect(brief(line(register, read))).toBe(words));

  it('while it is on, no row offers to say it is off', () => {
    for (const register of Object.keys(REGISTER)) expect([line(register, 'on')!.button, ...line(register, 'on')!.menu]).not.toContain('CLOSE');
  });
  it('a read that has ended and saw it on undoes an earlier answer, but not a later one', () => {
    for (const register of ['closed by a removal', 'confirmed off', 'closed at another company']) {
      expect(line(register, 'no read', { seenOn: true, account: { ...REGISTER[register], closing: { companies: [], values: [] } } })).toMatchObject({ list: 'BY_HAND', state: null, button: 'CLOSE', openAt: null });
      expect(line(register, 'answered', { seenOn: true })).toMatchObject({ list: null, state: 'OFF' });
    }
    expect(line('people here use it', 'no read', { seenOn: true })).toMatchObject({ list: 'BY_HAND', button: 'MAILBOX' });
  });
  it('keeps the date of a state read more than 24 hours ago, and only then', () => {
    const at = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
    expect(line('nothing recorded', '', { said: said('OFF', 'SUSPENDED', { readAt: at(24) }) })!.read!.since).toBeNull();
    expect(line('nothing recorded', '', { said: said('OFF', 'SUSPENDED', { readAt: at(25) }) })!.read!.since).toEqual(at(25));
  });
  it('someone else’s account never answers their address or sign-in day', () => {
    expect(line('nothing recorded', '', { said: said('SOMEONE_ELSE', 'ACTIVE', { main: 'riley@example.test', signedIn: '2026-12-28' }) })!.read).toMatchObject({ main: null, signedIn: null, signedInAfter: false });
  });
  it('a sign-in on their last day is not after it', () => {
    const on = (signedIn: string | null) => line('nothing recorded', '', { said: said('ON', 'ACTIVE', { signedIn }) })!.read!.signedInAfter;
    expect([on('2026-12-20'), on('2026-12-21'), on(null)]).toEqual([false, true, false]);
  });
  it('an account at another company: one half still on is turned off first, and its record closes once everything is off', () => {
    const shared = { ...(REGISTER['nothing recorded'] as object), closing: { companies: [{ name: 'Casey Hart', company: 'Bluebird Logistics' }], values: [] } };
    const others = (...says: (string | null)[]) => says.map(one => ({ kind: 'NUMBER', says: one }));
    const of = (read: string, other: string | null) => line('nothing recorded', read, { account: shared, others: others(other) })!;
    expect(of('no read', 'ON')).toMatchObject({ half: 'NUMBER', button: null }); expect(of('no read', 'OFF')).toMatchObject({ half: null, button: 'CLOSE' });
    expect(of('suspended', 'OFF')).toMatchObject({ list: null, openAt: 'Bluebird Logistics', button: 'CLOSE' });
    for (const other of ['ON', 'NOT_CHECKED', null]) expect(of('suspended', other)).toMatchObject({ list: null, button: null });
  });
  it('the emergency administrator: a number by the records only, and no button that changes anything', () => {
    const number = { ...(REGISTER['nothing recorded'] as object), kind: 'NUMBER', value: '(555) 010-0144' }, seen = line('nothing recorded', 'on', { account: number, shown: false, canChange: false, seenOn: true })!;
    expect(seen).toMatchObject({ id: 'NUMBER:5550100144', list: 'NUMBERS_OPEN', state: null, read: null, unread: null, known: null, account: null, button: null, menu: [] });
    for (const register of Object.keys(REGISTER)) for (const read of Object.keys(READS)) { const { button, menu } = line(register, read, { canChange: false })!; expect([button, ...menu].filter(item => item && item !== 'REMOVAL' && item !== 'COMPARE')).toEqual([]); }
  });
  it('leaves an account someone here holds, and one nobody held, to the register', () => {
    expect(line('nothing recorded', 'on', { raw: { holders: [{ status: 'LEFT' }, { status: 'ACTIVE' }] } })).toBeNull(); expect(line('nothing recorded', 'on', { raw: { holders: [] } })).toBeNull();
    // A company mailbox is a leaver's again only when the read, by the compare page's own rule, says so.
    expect(line('nothing recorded', 'suspended', { account: { ...(REGISTER['nothing recorded'] as object), state: 'MAILBOX' } })).toBeNull();
  });
});
