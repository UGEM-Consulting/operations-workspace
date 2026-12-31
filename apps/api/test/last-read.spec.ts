import { googleSays } from '../src/modules/google/google-says';
import type { LastRead, LeftHolder } from '../src/modules/it/last-read';
import { ownUserOn, ringCentralSays } from '../src/modules/ringcentral/ringcentral-says';

// Section 99, slice 1: what the last read says of an account, for every state of the register against every state a read can find.
const at = (hour: number) => new Date(Date.UTC(2026, 11, 28, hour)), READ = at(12);
const left = (over: Partial<LeftHolder> = {}): LeftHolder => ({ status: 'LEFT', open: true, leftWhen: at(8), answeredAt: null, setupAt: null, ...over });
const closed = (hour: number, over: Partial<LeftHolder> = {}) => left({ open: false, answeredAt: at(hour), ...over });
/** The register's side: its state, and the leavers named on it. */
const REGISTER: Record<string, LeftHolder[]> = {
  'LEFT_OPEN': [left()], 'LEFT_OPEN, left after the read': [left({ leftWhen: at(13) })], 'LEFT_OPEN, a setup finished after the read': [left({ setupAt: at(13) })],
  'LEFT_OPEN, never known when they left': [left({ leftWhen: null })], 'CLOSED before the read': [closed(10)], 'CLOSED after the read': [closed(13)],
  // The last answer counts, once everyone who held it is answered for.
  'CLOSED for two, one after the read': [closed(10), closed(13)], 'LEFT_OPEN for one of two': [closed(13), left()],
  'MAILBOX or NO_OWNER, nobody holds it': [], 'MAILBOX recorded after they left, after the read': [closed(13)],
};
const ANSWERED = ['CLOSED after the read', 'CLOSED for two, one after the read', 'MAILBOX recorded after they left, after the read'];
const TOO_OLD = ['LEFT_OPEN, left after the read', 'LEFT_OPEN, a setup finished after the read'];
/** On counts from any read, unless IT answered since. Whatever clears it needs a read from after they left. */
const expected = (register: string, clears: LastRead | null): LastRead => clears ? TOO_OLD.includes(register) ? 'NOT_CHECKED' : clears : ANSWERED.includes(register) ? 'ANSWERED' : 'ON';
const here = { staff: (email: string) => email === 'robin.office@example.test', holds: (email: string) => email === 'riley.here@example.test' };
const EMAIL = 'casey.hart@example.test';

describe('What the last read says of an account (section 99)', () => {
  const user = (primaryEmail: string, over: object = {}) => ({ primaryEmail, suspended: false, archived: false, ...over });
  const google: [string, string, ReturnType<typeof user> | null, LastRead | null, string | null][] = [
    ['active', EMAIL, user(EMAIL), null, null], ['suspended', EMAIL, user(EMAIL, { suspended: true }), 'OFF', null], ['archived', EMAIL, user(EMAIL, { archived: true }), 'OFF', null], ['not in Google', EMAIL, null, 'OFF', null],
    ['an alias of their own renamed account', EMAIL, user('casey.new@example.test'), null, null], ['an alias of their own renamed account, suspended', EMAIL, user('casey.new@example.test', { suspended: true }), 'OFF', null],
    ['an alias of someone working here', EMAIL, user('riley.here@example.test'), 'SOMEONE_ELSE', 'riley.here@example.test'], ['an alias of office staff', EMAIL, user('robin.office@example.test'), 'SOMEONE_ELSE', 'robin.office@example.test'],
    ['a staff sign-in kept from dispatch', 'robin.office@example.test', user('robin.office@example.test'), 'SOMEONE_ELSE', 'robin.office@example.test'],
  ];
  for (const [register, holders] of Object.entries(REGISTER)) {
    for (const [name, email, found, clears, now] of google) it(`Google, ${name}: ${register}`, () => {
      expect(googleSays(email, holders, { user: found, readAt: READ }, here)).toEqual({ says: expected(register, clears), now });
      expect(googleSays(email, holders, { user: found, readAt: null }, here).says).toBe('NOT_CHECKED');
    });
  }
  const phone: [string, Parameters<typeof ringCentralSays>[1]['user'], LastRead | null, 'STAFF' | 'HERE' | null][] = [
    ['enabled', { state: 'ENABLED', email: EMAIL }, null, null], ['not activated', { state: 'NOT_ACTIVATED', email: EMAIL }, null, null], ['a status we don’t know', { state: 'UNKNOWN', email: EMAIL }, null, null],
    ['disabled', { state: 'DISABLED', email: EMAIL }, 'OFF', null], ['on no user', null, 'OFF', null], ['on a user with no email', { state: 'ENABLED', email: null }, null, null],
    ['on a user whose email nobody here has', { state: 'ENABLED', email: 'front.desk@example.test' }, null, null],
    ['its user’s email was handed on', { state: 'ENABLED', email: 'riley.here@example.test' }, 'SOMEONE_ELSE', 'HERE'], ['on office staff’s user', { state: 'ENABLED', email: 'robin.office@example.test' }, 'SOMEONE_ELSE', 'STAFF'],
  ];
  for (const [register, holders] of Object.entries(REGISTER)) {
    for (const [name, found, clears, now] of phone) it(`RingCentral, ${name}: ${register}`, () => {
      expect(ringCentralSays(holders, { held: true, user: found, readAt: READ, complete: false }, here)).toEqual({ says: expected(register, clears), now });
      expect(ringCentralSays(holders, { held: true, user: found, readAt: null, complete: true }, here).says).toBe('NOT_CHECKED');
    });
    it(`RingCentral, missing: ${register}`, () => {
      expect(ringCentralSays(holders, { held: false, user: null, readAt: READ, complete: true }, here).says).toBe(expected(register, 'OFF'));
      // Not known whose account it is in, or only test users were read: missing proves nothing.
      expect(ringCentralSays(holders, { held: false, user: null, readAt: READ, complete: false }, here).says).toBe('NOT_CHECKED');
    });
  }
  it('an answer from the same moment as the read, or a leaving at that moment, is not after it', () => {
    expect(googleSays(EMAIL, [closed(12)], { user: user(EMAIL), readAt: READ }, here).says).toBe('ON');
    expect(googleSays(EMAIL, [left({ leftWhen: READ })], { user: null, readAt: READ }, here).says).toBe('NOT_CHECKED');
  });
  it('a leaver’s own user is theirs only while it can be used and its email is nobody’s here now', () => {
    const own = (state: 'ENABLED' | 'NOT_ACTIVATED' | 'UNKNOWN' | 'DISABLED', email: string | null, theirs = [EMAIL]) => ownUserOn({ state, email }, value => theirs.includes(value), here);
    expect([own('ENABLED', EMAIL), own('NOT_ACTIVATED', EMAIL), own('UNKNOWN', EMAIL)]).toEqual([true, true, true]);
    expect([own('DISABLED', EMAIL), own('ENABLED', null), own('ENABLED', 'other@example.test'), own('ENABLED', 'riley.here@example.test', ['riley.here@example.test']), own('ENABLED', 'robin.office@example.test', ['robin.office@example.test'])]).toEqual([false, false, false, false, false]);
  });
});
