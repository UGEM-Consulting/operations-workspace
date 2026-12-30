import { validate } from 'class-validator';
import { COMPARE_KINDS } from '../src/modules/google/google.service';
import { KEPT_ON, KeepOnDto } from '../src/modules/it/kept-on';
import type { LeftHolder } from '../src/modules/it/last-read';
import { RC_COMPARE_KINDS } from '../src/modules/ringcentral/ringcentral-compare';
import { lineOf, readRefusal, type RegisterLine } from '../src/modules/register-says/register-says';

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

  // Slice 8: accounts of someone working here that aren't theirs to use now.
  const ASIDE: Record<string, Record<string, string>> = {
    TURNED_OFF: { on: 'STILL_ON ON COMPARE -', suspended: '- SUSPENDED - -', 'someone else’s': '- SOMEONE_ELSE - -', answered: '- OFF - -', 'too old': '- OFF - -', 'no read': '- OFF - -' },
    REPLACED: { on: 'FIX ON COMPARE KEEP_ON,MAILBOX', suspended: '- SUSPENDED - -', 'someone else’s': '- SOMEONE_ELSE - -', answered: '- - - -', 'too old': '- - - -', 'no read': '- - - -' } };
  const aside = (why: string, read: string, over: Partial<Record<keyof Ask, unknown>> = {}) => {
    const people = [holder({ status: 'ACTIVE', leftOn: null, closed: why === 'TURNED_OFF' })], account = { ...base, state: 'IN_USE', reason: null, closing: null, canRecordMailbox: false, holders: people };
    return line('nothing recorded', read, { account, raw: { holders: people, aside: { why, people: [] } }, ...over });
  };
  for (const [why, reads] of Object.entries(ASIDE)) for (const [read, words] of Object.entries(reads)) it(`of someone working here, ${why}, ${read}`, () => expect(brief(aside(why, read))).toBe(words));
  it('a replaced one kept on leaves Needs attention, says why, and can be taken back; one turned off early that is marked stays listed', () => {
    const known = { note: 'Drivers still call it.', by: 'Taylor Brooks', at: NOW };
    expect(aside('REPLACED', '', { said: said('ON', 'ACTIVE', { keep: 'a'.repeat(64) }) })).toMatchObject({ list: 'FIX', known: null, keep: 'a'.repeat(64) });
    expect(aside('REPLACED', '', { said: said('ON', 'ACTIVE', { known, keep: 'a'.repeat(64) }) })).toMatchObject({ list: null, state: 'ON', known, keep: null, button: 'COMPARE', menu: ['NOT_KEPT_ON', 'MAILBOX'] });
    expect(aside('REPLACED', '', { said: said('ON', 'ACTIVE', { known, keep: 'a'.repeat(64) }), canChange: false })).toMatchObject({ list: null, known, keep: null, menu: [] });
    expect(aside('TURNED_OFF', '', { said: said('ON', 'ACTIVE', { known }) })).toMatchObject({ list: 'STILL_ON', known, menu: [] });
  });
  it('asks for a reason without an SSN, at most 500 characters, and the state the row showed', async () => {
    const good = { kind: 'NUMBER', value: '(202) 555-0118', note: 'Drivers still call it.', seen: 'a'.repeat(64) }, wrong = async (over: object) => (await validate(Object.assign(new KeepOnDto(), good, over))).map(error => error.property);
    expect(await wrong({})).toEqual([]);
    for (const over of [{ kind: 'SEAT' }, { note: 'SSN 123-45-6789' }, { note: 'x'.repeat(501) }, { note: undefined }, { seen: 'x' }, { value: 1 }]) expect(await wrong(over)).toEqual(Object.keys(over));
    // The compare pages' own requests never touch what was kept on here.
    expect(COMPARE_KINDS).not.toContain(KEPT_ON); expect(RC_COMPARE_KINDS).not.toContain(KEPT_ON);
  });
  it('one turned off early that a read which has ended saw on is to check by hand; a replaced one is never flagged without a read', () => {
    expect(aside('TURNED_OFF', 'no read', { seenOn: true })).toMatchObject({ list: 'BY_HAND', state: null, unread: { why: 'NO_ACCOUNT' }, button: null });
    expect(aside('TURNED_OFF', 'answered', { seenOn: true })).toMatchObject({ list: null, state: 'OFF', unread: null });
    expect(aside('REPLACED', 'no read', { seenOn: true })).toMatchObject({ list: null, unread: { why: 'NO_ACCOUNT' } });
  });
  it('a sign-in is never after the last day of someone who still works here, also when someone who left had it before', () => {
    const people = [holder({ leftOn: '2026-11-10', closed: true }), holder({ memberId: 'm2', name: 'Riley Stone', status: 'ACTIVE', leftOn: null, closed: true })], account = { ...base, state: 'IN_USE', reason: null, closing: null, canRecordMailbox: false, holders: people };
    for (const why of Object.keys(ASIDE)) expect(line('nothing recorded', '', { account, raw: { holders: people, aside: { why, people: [] } }, said: said('ON', 'ACTIVE', { signedIn: '2026-12-27' }) })!.read).toMatchObject({ signedIn: '2026-12-27', signedInAfter: false });
  });
  it('the emergency administrator learns nothing of RingCentral from either, and records nothing', () => {
    for (const why of Object.keys(ASIDE)) expect(aside(why, 'on', { shown: false, seenOn: true, canChange: false })).toMatchObject({ list: null, read: null, unread: null, button: null });
    expect(aside('REPLACED', 'on', { canChange: false })).toMatchObject({ button: 'COMPARE', menu: [] });
  });

  it('while it is on, no row offers to say it is off', () => {
    for (const register of Object.keys(REGISTER)) expect([line(register, 'on')!.button, ...line(register, 'on')!.menu]).not.toEqual(expect.arrayContaining([expect.stringMatching(/^CLOSE/)]));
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
    expect(of('suspended', 'OFF')).toMatchObject({ list: null, openAt: 'Bluebird Logistics', button: 'CLOSE_RECORD' });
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
describe('What the save refuses, by the row’s own rule (section 99, slice 3)', () => {
  const there = (state = 'LEFT_OPEN') => ({ ...base, state, holders: [holder({ closed: state === 'CLOSED' })], closing: { companies: [{ name: 'Casey Hart', company: 'Lakeside' }], values: [] } });
  const at = (read: string, other?: string | null, over: Partial<Record<keyof Ask, unknown>> = {}) => line('nothing recorded', read, { account: there(), others: other === undefined ? [] : [{ kind: 'NUMBER', says: other }], ...over });
  const refused = (read: string, other: string | null | undefined, recordOnly: boolean, over = {}) => { const row = at(read, other, over)!; return readRefusal('EMAIL', row, row.other, recordOnly); };
  const SETTLED = [undefined, 'OFF', 'SOMEONE_ELSE', 'MAILBOX'], CHANGED = 'This changed meanwhile. Check the row again.';
  it('both: while the account, or the other half of it, is on', () => {
    for (const recordOnly of [false, true]) {
      expect(refused('on', undefined, recordOnly)).toBe('Google says it is still on. Turn it off there first.');
      for (const read of ['no read', 'suspended']) expect(refused(read, 'ON', recordOnly)).toBe('RingCentral says its number is still on. Turn that off first.');
      expect(refused('no read', undefined, recordOnly, { others: [{ kind: 'NUMBER', says: 'ON', ownUser: true }] })).toBe('RingCentral says their own user is still on. Disable it there first.');
      // Closed by a removal, and its record opened again: asked by hand once a read that has ended saw it on, until the other half is on.
      expect(refused('no read', 'ON', recordOnly, { account: there('CLOSED'), seenOn: true })).toBe('RingCentral says its number is still on. Turn that off first.');
    }
    expect(readRefusal('NUMBER', { state: 'ON', button: 'COMPARE', read: { ownUser: { extension: '201' } } as never }, null, false)).toBe('RingCentral says their own user is still on. Disable it there first.');
  });
  it('Confirm it’s off: only where no read can check it', () => {
    for (const read of ['suspended', 'someone else’s']) expect(refused(read, undefined, false)).toBe('Google checks this account now. Close this window to see what it says.');
    for (const other of [...SETTLED, 'NOT_CHECKED', null]) expect(refused('no read', other, false)).toBeNull();
  });
  it('Close the record: only once the reads say everything on it is off', () => {
    for (const other of SETTLED) expect(refused('suspended', other, true)).toBeNull();
    for (const other of ['NOT_CHECKED', null]) expect(refused('suspended', other, true)).toBe('The workspace can’t check its number. Use Confirm it’s off on the number’s row.');
    expect(refused('no read', 'OFF', true)).toBe('The workspace can’t check it now. Use Confirm it’s off.');
    expect(refused('someone else’s', undefined, true)).toBe(CHANGED);
  });
  it('answered for meanwhile, or a company mailbox since: the last answer counts, unless the other half is on', () => {
    for (const row of [undefined, line('confirmed off', 'no read')!]) {
      expect(readRefusal('EMAIL', row, null, false)).toBeNull();
      expect(readRefusal('EMAIL', row, { kind: 'NUMBER', on: true, ownUser: false }, false)).toBe('RingCentral says its number is still on. Turn that off first.');
      expect(readRefusal('EMAIL', row, null, true)).toBe(CHANGED);
    }
  });
  it('Close the record is there too when a finished removal lists it and its record was opened again', () => {
    expect(at('suspended', 'OFF', { account: there('CLOSED') })).toMatchObject({ openAt: 'Lakeside', button: 'CLOSE_RECORD' });
  });
});
