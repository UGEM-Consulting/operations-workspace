import assert from 'node:assert/strict';
import test from 'node:test';
import type { TurningOff } from '../../lib/api-schemas.ts';
import { heardWords, partsWords, restWords, rowWords, stillOnText, stillOnTitle } from './turning-off-words.ts';

// Section 99, slice 3: the window before checks go off or a connection is removed (RegisterSaysChecksOffScreen).
const CASEY: TurningOff['stillOn'][number] = { kind: 'EMAIL', value: 'casey.moss@example.test', people: [{ name: 'Casey Moss', leftOn: '2026-12-19' }], users: [], signsIn: [], ownUser: false, known: false, after: 'BY_HAND', why: null };
const of = (counts: Partial<TurningOff['counts']>, over: Partial<TurningOff> = {}): TurningOff => ({ stillOn: [], counts: { stillOn: 0, off: 0, someoneElse: 0, byHand: 0, untilRead: 0, ...counts }, since: null, ...over });

test('says how many are still on, and what to do first', () => {
  const two = of({ stillOn: 2, off: 7, byHand: 9 }, { stillOn: [CASEY, { ...CASEY, users: ['Riley Stone'] }] });
  assert.equal(stillOnTitle(two), '2 accounts are still on for people who left'); assert.equal(stillOnTitle({ ...two, counts: { ...two.counts, leaving: 1 } }), '2 accounts are still on for people who left or are leaving');
  assert.equal(stillOnText('GOOGLE', two), 'Turn them off in Google first, unless a line below says someone here still uses it. After this, the workspace can’t see that they are on.');
  assert.deepEqual(restWords('GOOGLE', two, false), ['7 more were off at the last read. Without the checks, the workspace can’t be sure they stay off.', 'All 9 go to Check by hand on the Accounts register until IT confirms each one, or until the checks are on again.', 'Nothing changes in Google.']);
  assert.equal(stillOnText('RINGCENTRAL', of({ stillOn: 1, byHand: 1 }, { stillOn: [CASEY] })), 'Turn it off in RingCentral first. After this, the workspace can’t see that it is on.');
});
test('dates an old read, and never says the workspace sees it now', () => {
  const old = of({ stillOn: 1, off: 3, byHand: 3 }, { stillOn: [CASEY], since: '2026-12-10T15:00:00Z' });
  assert.equal(stillOnTitle(old), '1 account was still on for someone who left, at the last read, ');
  assert.equal(stillOnText('GOOGLE', old), 'The workspace can’t read this Google account now. Check it there first.');
  assert.deepEqual(restWords('GOOGLE', old, true), ['3 more were off at that read.', 'They go to Check by hand on the Accounts register until IT confirms each one.']);
});
test('each account says whose it was, who still uses it, and what the register does with it after', () => {
  assert.deepEqual(rowWords(CASEY, 2026), { value: 'casey.moss@example.test', who: 'Casey Moss, left Dec 19', lines: [] });
  assert.deepEqual(rowWords({ ...CASEY, users: ['Riley Stone'], signsIn: [{ name: 'Sam Rivera', board: 'Bluebird DAT' }], known: true }, 2026).lines, ['Riley Stone still uses it, so don’t turn it off.', 'Sam Rivera signs in to Bluebird DAT with it. Move that sign-in first.', 'Marked as known.']);
  assert.deepEqual((['REMOVAL', 'CONFIRMED', 'CLOSED'] as const).map(why => rowWords({ ...CASEY, after: 'OFF', why }, 2026).lines[0]), ['IT’s finished removal lists it, so after this the register shows it as Off.', 'IT confirmed it off, so after this the register shows it as Off.', 'Its record is closed, so after this the register shows it as Off.']);
  assert.deepEqual(rowWords({ ...CASEY, after: 'OFF', why: 'EARLY' }, 2026).lines, ['IT’s finished removal lists it, so after this the register shows it as Turned off by IT.']);
  assert.deepEqual((['FIX', 'GONE'] as const).map(after => rowWords({ ...CASEY, after }, 2026).lines[0]), ['After this it is under Records to correct on the register.', 'After this the register no longer lists it.']);
  // The leaver's own user is what is on: never "don't turn it off", and never the user with the number.
  assert.deepEqual(rowWords({ ...CASEY, kind: 'NUMBER', value: '(202) 555-0122', ownUser: true, users: ['Riley Stone'] }, 2026).lines, ['Casey’s own RingCentral user is on, without this number. Disable that user, not the one with this number. Riley Stone still uses the number.']);
  assert.deepEqual(rowWords({ ...CASEY, kind: 'NUMBER', value: '(202) 555-0122', ownUser: true }, 2026).lines, ['Casey’s own RingCentral user is on, without this number. Disable that user, not the one with this number.']);
  // Never a reason the API didn't give.
  assert.deepEqual(rowWords({ ...CASEY, after: 'OFF' }, 2026).lines, []); assert.deepEqual(rowWords({ ...CASEY, after: 'KEPT' }, 2026).lines, ['After this the register no longer asks about it.']);
});
test('more than five: the register says who still uses the others', () => {
  assert.match(stillOnText('GOOGLE', of({ stillOn: 9 }, { stillOn: [CASEY, CASEY, CASEY, CASEY, CASEY] })), /first, unless the Accounts register says someone here still uses it\./);
});
test('a user IT can’t confirm stays until the checks are on again', () => {
  assert.match(restWords('RINGCENTRAL', of({ stillOn: 1, byHand: 1, untilRead: 1 }), false)[0], /^It goes to Check by hand on the Accounts register until the checks are on again\.$/);
});
test('a screen reader hears what the window shows', () => {
  assert.equal(heardWords('GOOGLE', of({ stillOn: 1 }, { since: '2026-12-10T15:00:00Z' })), '1 account was still on for someone who left, at the last read.');
  assert.equal(heardWords('GOOGLE', of({ stillOn: 2 })), '2 accounts are still on for people who left'); assert.match(heardWords('GOOGLE', of({ off: 1, byHand: 1 })), /^1 account of someone who left was off/);
  assert.equal(heardWords('GOOGLE', of({})), 'This moves no account of someone who left to Check by hand.');
});
test('one, some and none', () => {
  assert.deepEqual(restWords('RINGCENTRAL', of({ off: 1, byHand: 1 }), false), ['1 account of someone who left was off at the last read. Without the checks, the workspace can’t be sure it stays off.', 'It goes to Check by hand on the Accounts register until IT confirms it, or until the checks are on again.', 'Nothing changes in RingCentral.']);
  assert.deepEqual(restWords('GOOGLE', of({ off: 2, someoneElse: 1, byHand: 3 }), true), ['2 accounts of people who left were off at the last read.', '1 more is someone else’s now, by the last read.', 'All 3 go to Check by hand on the Accounts register until IT confirms each one.']);
  assert.deepEqual(restWords('GOOGLE', of({ stillOn: 3, off: 2, byHand: 4 }), true).at(-1), '4 of these 5 accounts go to Check by hand on the Accounts register until IT confirms each one.');
  assert.match(restWords('GOOGLE', of({ stillOn: 1, someoneElse: 1, byHand: 2 }), true).at(-1)!, /^Both go to Check by hand/);
  assert.deepEqual(restWords('GOOGLE', of({ stillOn: 1 }), true), []);
});
test('names only the parts that are on now', () => {
  assert.equal(partsWords({ actions: true, signIn: true }, 'Lakeside Logistics'), 'One-click actions and Sign in with Google for Lakeside Logistics turn off too: its staff then sign in with their password.');
  assert.equal(partsWords({ actions: true, signIn: false }, null), 'One-click actions turn off too.');
  assert.equal(partsWords({ actions: false, signIn: true }, 'Lakeside Logistics'), 'Sign in with Google for Lakeside Logistics turns off too: its staff then sign in with their password.');
  assert.equal(partsWords({ actions: false, signIn: false }, 'Lakeside Logistics'), null);
  assert.equal(partsWords({ actions: true, signIn: true }, 'Lakeside Logistics', true), 'Its staff can’t sign in with Google any more, and one-click actions stop.');
});
