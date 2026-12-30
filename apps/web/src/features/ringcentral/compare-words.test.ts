import assert from 'node:assert/strict';
import test from 'node:test';
import { accountName, compareAccounts, fromRingCentral, inAccount, rcBadge, readAllWords, readOneWords, RC_KIND, RC_TILES, rcFix, rcHere, rcMatches, rcNumber, rcSays } from './compare-words.ts';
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
  // Section 99: a leaver's own user, still on without the number recorded for them; its extension isn't the number's.
  const own = row({ ownUser: true, key: '62000000241', extension: null, rc: { state: 'ENABLED', extension: '241', name: 'Casey Hart', email: 'casey.hart@example.test' } });
  assert.equal(rcSays(own), 'Their own user: enabled, ext. 241. This number isn’t on it'); assert.equal(rcNumber(own), '(202) 555-0177');
  assert.equal(rcMatches(own, '555-0177'), true); assert.equal(rcMatches(own, '620000'), false);
  assert.equal(rcFix(own, 'Bluebird Logistics').text, 'Disable their own user (ext. 241) in Bluebird Logistics’ Admin Portal, not the one with this number');
  assert.equal(rcFix({ ...own, rc: { ...own.rc!, extension: null } }).text, 'Disable their own user in the Admin Portal, not the one with this number');
  // Only IT can put RingCentral right; the record is the manager's.
  assert.deepEqual((['LEFT_ENABLED', 'DISABLED_WORKING', 'ON_OTHER_USER', 'EXT_DIFFERS', 'NOT_IN_RC'] as const).map(kind => rcFix(row({ kind })).portal), [true, true, false, false, false]);
  assert.match(rcFix(row({ kind: 'NOBODY_HERE' })).text, /Admin Portal/);
  // A state a newer API adds is never shown as enabled.
  assert.match(rcSays(row({ rc: { state: 'SOMETHING' as never, extension: null, name: null, email: null } })), /^Status not clear, no extension$/);
});
test('each account says its own, a number two hold says both, and one checked in none shows under every account', () => {
  const accounts = [{ key: 'lake', mcName: 'Lakeside' }, { key: 'blue', mcName: 'Bluebird Logistics' }];
  const two = row({ kind: 'TWO_ACCOUNTS', account: 'lake', sides: [{ account: 'lake', rc: { state: 'ENABLED', extension: '260', name: null, email: null } }, { account: 'blue', rc: null }] });
  assert.equal(rcSays(two, accounts), 'Lakeside: ext. 260, enabled. Bluebird Logistics: on no user.'); assert.equal(rcFix(two).text, '');
  assert.deepEqual(['all', 'lake', 'blue', 'cedar'].map(key => inAccount(two, key)), [true, true, true, false]);
  assert.deepEqual(['all', 'lake', 'blue'].map(key => inAccount(row({ account: 'blue' }), key)), [true, false, true]);
  assert.equal(inAccount(row({ account: null, kind: 'NOT_CHECKED' }), 'blue'), true);
  // An older API names no account: nothing to choose.
  assert.deepEqual(compareAccounts({ on: true, rows: [] } as unknown as RcCompare), []);
  assert.equal(rcFix(row(), 'Bluebird Logistics').text, 'Disable the user in Bluebird Logistics’ Admin Portal');
  assert.equal(rcSays(row({ kind: 'NOT_CHECKED', reason: 'OTHER_COMPANY', mcName: 'Lakeside' })), 'Not checked: Lakeside’s RingCentral isn’t read');
  assert.match(rcSays(row({ kind: 'NOT_CHECKED', reason: 'NO_ACCOUNT' })), /don’t know which company/);
});
test('Read all now says what was read and why each other account was not', () => {
  assert.equal(readAllWords([{ account: 'l', mcName: 'Lakeside', read: true }, { account: 'a', mcName: 'Bluebird', read: true }, { account: 'b', mcName: 'Cedar Line', read: false, paused: 'REFUSED', refusedCode: 'RC_TOKEN_400' }]), 'Read Lakeside and Bluebird. Cedar Line skipped: RingCentral refused its JWT.');
  assert.equal(readAllWords([{ account: 'a', mcName: 'Bluebird', read: false, recent: true }]), 'Bluebird: read a moment ago, showing that read.');
  assert.match(readAllWords([{ account: 'a', mcName: 'Bluebird', read: false, failureCode: 'FAILED' }]), /^Couldn’t read Bluebird: \S/);
});
test('one account’s read names it when there are others, with an MC’s own advice when it failed', () => {
  const blue = { mcName: 'Bluebird' };
  assert.equal(readOneWords({ read: true, users: 23, numbers: 1 }, blue, true), 'Read Bluebird: 23 users, 1 number.');
  assert.equal(readOneWords({ read: true, users: 23, numbers: 1 }, blue, false), 'Read 23 users, 1 number.');
  // An older API sends no counts.
  assert.equal(readOneWords({ read: true }, blue, false), 'RingCentral was read. The list below is up to date.');
  assert.equal(readOneWords({ read: false, recent: true }, blue, true), 'Bluebird: read a moment ago, showing that read.');
  assert.match(readOneWords({ read: false, reading: true }, blue, true), /^Bluebird: being read now/);
  assert.match(readOneWords({ read: false, failureCode: 'RC_404' }, blue, true), /^Couldn’t read Bluebird: \S/);
  for (const code of ['RC_404', 'RC_TOKEN_400', 'RC_TOKEN_401', 'FILTER_IGNORED', 'NEW_CODE', undefined]) for (const words of [readOneWords({ read: false, failureCode: code }, blue, true), readAllWords([{ account: 'a', ...blue, read: false, failureCode: code ?? 'FAILED' }])]) assert.doesNotMatch(words, /server’s settings|main company|null/, String(code));
  assert.equal(accountName(undefined), 'Another account');
});
test('search finds a number however typed, an extension, and a person here or in RingCentral', () => {
  for (const query of ['(202) 555-0177', '+1 202 555 0177', '0177', '231', 'ext. 231', 'casey', 'CASEY.HART@', '']) assert.equal(rcMatches(row(), query), true, query);
  for (const query of ['999', 'jordan', 'ext 99']) assert.equal(rcMatches(row(), query), false, query);
});
test('every difference is counted on exactly one tile, and has a label', () => {
  const kinds = RC_TILES.flatMap(tile => tile.kinds);
  assert.equal(new Set(kinds).size, kinds.length);
  // The register's See N in RingCentral opens this tile with its own count.
  assert.deepEqual(RC_TILES.find(tile => tile.what === 'nobody')?.kinds, ['NOBODY_HERE']);
  assert.deepEqual([rcBadge(row({ kind: 'NOBODY_HERE', here: null }))[0], rcBadge(row({ kind: 'NOBODY_HERE' }))[0], rcBadge(row({ kind: 'NEWER' as never }))[0]], ['Not in the workspace', 'Closed here, still enabled', 'Difference']);
  // Section 99, slice 8: of someone working here, and not theirs to use now.
  assert.deepEqual([rcBadge(row({ aside: 'TURNED_OFF' })), rcBadge(row({ kind: 'MATCHING', aside: 'REPLACED' }))], [['Removal done, still enabled', 'danger'], ['Replaced, still on', 'warning']]);
  assert.deepEqual([...kinds, 'MATCHING', 'NOT_CHECKED'].sort(), Object.keys(RC_KIND).sort());
});
test('Use these covers each of that user’s numbers however typed, and nothing typed instead', () => {
  const filled = { number: '2025550142', others: ['2025550143'] };
  for (const typed of ['(202) 555-0142', '+1 202 555 0143', '202-555-0142']) assert.equal(fromRingCentral(filled, typed), true, typed);
  assert.equal(fromRingCentral(filled, '(202) 555-0199'), false); assert.equal(fromRingCentral(null, '(202) 555-0142'), false);
});
