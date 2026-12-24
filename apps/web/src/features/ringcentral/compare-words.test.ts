import assert from 'node:assert/strict';
import test from 'node:test';
import { compareAccounts, fromRingCentral, inAccount, readAllWords, RC_KIND, RC_TILES, rcFix, rcHere, rcMatches, rcNumber, rcSays } from './compare-words.ts';
import type { RcCompare, RcCompareRow } from './types.ts';

const row = (over: Partial<RcCompareRow> = {}): RcCompareRow => ({ kind: 'LEFT_ENABLED', key: '2025550177', number: '2025550177', extension: '231', extensionHas: null, reason: null, companyLine: false, usedBy: [], seen: '', known: null,
  here: { memberId: 'm', name: 'Casey Hart', status: 'LEFT', leftOn: '2026-12-19', removalId: 'r', setupId: null }, rc: { state: 'ENABLED', extension: '231', name: 'Casey Hart', email: 'casey.hart@example.test' }, ...over });

test('each row says who holds the number here and what RingCentral says', () => {
  assert.equal(rcNumber(row()), '(202) 555-0177 · ext. 231');
  assert.match(rcHere(row()), /^Casey Hart · left .*Dec 19.* · removal open$/);
  assert.equal(rcSays(row()), 'Enabled, ext. 231');
  assert.equal(rcSays(row({ kind: 'NOT_IN_RC', rc: null, extensionHas: '2025550136' })), 'No user has this number (ext. 231 has (202) 555-0136)');
  assert.equal(rcSays(row({ kind: 'NOT_IN_RC', rc: null })), 'No user has this number');
  assert.equal(rcSays(row({ kind: 'ON_OTHER_USER', rc: { state: 'ENABLED', extension: '224', name: 'Morgan Ash', email: 'morgan.ash@example.test' } })), 'On ext. 224, “Morgan Ash” (morgan.ash@example.test)');
  assert.equal(rcHere(row({ here: null })), 'No record');
  assert.equal(rcHere(row({ companyLine: true })), 'Company line');
  assert.match(rcSays(row({ kind: 'NOT_CHECKED', rc: null, reason: 'NO_EMAIL' })), /no company email/);
  assert.match(rcHere(row({ usedBy: ['Blake Ray'] })), /used by Blake Ray$/);
  assert.match(rcHere(row({ usedBy: ['Casey Hart', 'Blake Ray'] })), /also used by Blake Ray$/);
  // Only IT can put RingCentral right; the record is the manager's.
  assert.deepEqual((['LEFT_ENABLED', 'DISABLED_WORKING', 'ON_OTHER_USER', 'EXT_DIFFERS', 'NOT_IN_RC'] as const).map(kind => rcFix(row({ kind })).portal), [true, true, false, false, false]);
  assert.match(rcFix(row({ kind: 'NOBODY_HERE' })).text, /Admin Portal/);
  // A state a newer API adds is never shown as enabled.
  assert.match(rcSays(row({ rc: { state: 'SOMETHING' as never, extension: null, name: null, email: null } })), /^Status not clear, no extension$/);
});
test('each account says its own, a number two hold says both, and one checked in none shows under every account', () => {
  const accounts = [{ key: 'main', mcName: null }, { key: 'blue', mcName: 'Bluebird Logistics' }];
  const two = row({ kind: 'TWO_ACCOUNTS', account: 'main', sides: [{ account: 'main', rc: { state: 'ENABLED', extension: '260', name: null, email: null } }, { account: 'blue', rc: null }] });
  assert.equal(rcSays(two, accounts), 'Main company: ext. 260, enabled. Bluebird Logistics: on no user.'); assert.equal(rcFix(two).text, '');
  assert.deepEqual(['all', 'main', 'blue', 'cedar'].map(key => inAccount(two, key)), [true, true, true, false]);
  assert.deepEqual(['all', 'main', 'blue'].map(key => inAccount(row({ account: 'blue' }), key)), [true, false, true]);
  assert.equal(inAccount(row({ account: null, kind: 'NOT_CHECKED' }), 'blue'), true);
  // An older API names no account: the main company's, its state from the top of its answer.
  assert.equal(inAccount(row(), 'main'), true); assert.equal(inAccount(row(), 'blue'), false);
  assert.deepEqual(compareAccounts({ on: true, refusedCode: 'RC_TOKEN_400', lastReadAt: null, lastGoodReadAt: null, failureCode: null, users: 1, numbers: 1, onlyTestUsers: 0, canChange: true, canOpenMember: false, rows: [] } as RcCompare).map(one => [one.key, one.paused]), [['main', 'REFUSED']]);
  assert.equal(rcFix(row(), 'Bluebird Logistics').text, 'Disable the user in Bluebird Logistics’ Admin Portal');
  assert.equal(rcSays(row({ kind: 'NOT_CHECKED', reason: 'OTHER_COMPANY', mcName: 'Lakeside' })), 'Not checked: Lakeside’s RingCentral isn’t read');
  assert.match(rcSays(row({ kind: 'NOT_CHECKED', reason: 'NO_ACCOUNT' })), /don’t know which company/);
});
test('Read all now says what was read and why each other account was not', () => {
  assert.equal(readAllWords([{ account: 'main', mcName: null, read: true }, { account: 'a', mcName: 'Bluebird', read: true }, { account: 'b', mcName: 'Cedar Line', read: false, paused: 'REFUSED', refusedCode: 'RC_TOKEN_400' }]), 'Read Main company and Bluebird. Cedar Line skipped: RingCentral refused its JWT.');
  assert.equal(readAllWords([{ account: 'a', mcName: 'Bluebird', read: false, recent: true }]), 'Bluebird: read a moment ago, showing that read.');
  assert.match(readAllWords([{ account: 'a', mcName: 'Bluebird', read: false, failureCode: 'FAILED' }]), /^Couldn’t read Bluebird: \S/);
});
test('search finds a number however typed, an extension, and a person here or in RingCentral', () => {
  for (const query of ['(202) 555-0177', '+1 202 555 0177', '0177', '231', 'ext. 231', 'casey', 'CASEY.HART@', '']) assert.equal(rcMatches(row(), query), true, query);
  for (const query of ['999', 'jordan', 'ext 99']) assert.equal(rcMatches(row(), query), false, query);
});
test('every difference is counted on exactly one tile, and has a label', () => {
  const kinds = RC_TILES.flatMap(tile => tile.kinds);
  assert.equal(new Set(kinds).size, kinds.length);
  assert.deepEqual([...kinds, 'MATCHING', 'NOT_CHECKED'].sort(), Object.keys(RC_KIND).sort());
});
test('Use these covers each of that user’s numbers however typed, and nothing typed instead', () => {
  const filled = { number: '2025550142', others: ['2025550143'] };
  for (const typed of ['(202) 555-0142', '+1 202 555 0143', '202-555-0142']) assert.equal(fromRingCentral(filled, typed), true, typed);
  assert.equal(fromRingCentral(filled, '(202) 555-0199'), false); assert.equal(fromRingCentral(null, '(202) 555-0142'), false);
});
