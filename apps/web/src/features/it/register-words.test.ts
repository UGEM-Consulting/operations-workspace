import assert from 'node:assert/strict';
import test from 'node:test';
import { accountMatches, boardMatches, heldWords, offersMailbox, seatMatches, stateOf, unchecked, usedWords, whyWords, type Account, type Board, type Seat } from './register-words.ts';

const holder = { memberId: 'm', name: 'Casey Hart', status: 'LEFT', sources: ['IT'], closed: false, leftOn: '2026-12-19' };
const account = (over: Partial<Account> = {}): Account => ({ kind: 'NUMBER', value: '+1 202 555 0181', state: 'LEFT_OPEN', reason: 'ON_REMOVAL', removalId: 'r', mailbox: null, holders: [holder], users: [], ...over });
const board = (over: Partial<Board> = {}): Board => ({ id: 'b', provider: 'DAT', name: 'Bluebird DAT', placeholder: false, paidSeats: 11, billing: 'FIXED', version: 1, company: 'Bluebird Logistics', archived: false, used: 12, ...over });
const seat: Seat = { id: 's', accountId: 'b', signInEmail: 'loads@example.test', status: 'ACTIVE', memberId: 'm', name: 'Riley Stone', memberStatus: 'ACTIVE' };

test('every reason has its words, and an API that sends none shows nothing', () => {
  for (const reason of ['ON_REMOVAL', 'NOT_ON_REMOVAL', 'MISSED_BY_REMOVAL', 'NO_REMOVAL', 'NO_OWNER', 'CLOSED_BY_REMOVAL']) assert.ok(whyWords(account({ reason })), reason);
  assert.equal(whyWords(account({ reason: undefined })), null);
  assert.match(whyWords(account({ reason: 'USED_HERE', users: [{ memberId: 'a', name: 'Riley Stone' }] }))!, /^Riley Stone still uses it\./);
  assert.match(whyWords(account({ reason: 'USED_HERE', users: [{ memberId: 'a', name: 'Riley Stone' }, { memberId: 'b', name: 'Alex Kim' }] }))!, /^Riley Stone and Alex Kim still use it\./);
});
test('a company mailbox is never offered while an open removal lists the account', () => {
  assert.equal(offersMailbox(account()), false);
  assert.equal(offersMailbox(account({ reason: 'USED_HERE' })), false);
  assert.equal(offersMailbox(account({ reason: 'USED_HERE', removalId: null })), true);
  assert.equal(offersMailbox(account({ reason: 'NOT_ON_REMOVAL' })), true);
  assert.equal(offersMailbox(account({ state: 'IN_USE', reason: null })), false);
  // An older API sends no reason: today's button stays.
  assert.equal(offersMailbox(account({ reason: undefined, removalId: undefined })), true);
});
test('says when someone left, where it is recorded and who uses it', () => {
  assert.equal(heldWords(holder, 'LEFT_OPEN'), 'Left Dec 19 · IT setup');
  assert.equal(heldWords({ ...holder, leftOn: null }, 'LEFT_OPEN'), 'Left · IT setup');
  assert.equal(heldWords({ ...holder, closed: true }, 'IN_USE'), 'Left Dec 19, IT removed access · IT setup');
  assert.equal(usedWords(account({ holders: [], users: [{ memberId: 'a', name: 'Riley Stone' }] })), 'Used by Riley Stone');
  assert.equal(usedWords(account({ users: [{ memberId: 'a', name: 'Riley Stone' }] })), 'Also used by Riley Stone');
  assert.equal(stateOf(account({ state: 'MAILBOX' })).label, 'Company line');
});
test('search finds numbers by digits, and load boards by account, company, person and sign-in', () => {
  for (const q of ['(202) 555-0181', '5550181', 'casey', '']) assert.ok(accountMatches(account(), q), q);
  assert.equal(accountMatches(account(), 'dat 181'), false);
  for (const q of ['bluebird', 'logistics', 'riley', 'loads@']) assert.ok(boardMatches(board(), [seat], q), q);
  assert.equal(boardMatches(board(), [{ ...seat, accountId: 'other' }], 'riley'), false);
  assert.ok(seatMatches(seat, board(), 'bluebird'));
  assert.equal(seatMatches(seat, undefined, 'bluebird'), false);
});
test('lists what the register can’t check', () => {
  const none = board({ id: 'n', paidSeats: null }), unknown = board({ id: 'u', placeholder: true, paidSeats: null, used: 2 });
  const truckstop = board({ id: 't', provider: 'TRUCKSTOP', paidSeats: null, billing: 'PER_SEAT' });
  assert.deepEqual(unchecked([board(), none, unknown, truckstop, { ...unknown, id: 'e', used: 0 }]), { noSeats: [none], unknown: [unknown] });
});
