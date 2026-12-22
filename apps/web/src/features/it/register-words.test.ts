import assert from 'node:assert/strict';
import test from 'node:test';
import { accountMatches, boardMatches, heldWords, offersMailbox, seatMatches, stateOf, unchecked, usedWords, whyWords, withoutMailbox, type Account, type Board, type Seat } from './register-words.ts';

const holder = { memberId: 'm', name: 'Casey Hart', status: 'LEFT', sources: ['IT'], closed: false, leftOn: '2026-12-19' };
const account = (over: Partial<Account> = {}): Account => ({ kind: 'NUMBER', value: '+1 202 555 0181', state: 'LEFT_OPEN', reason: 'ON_REMOVAL', removalId: 'r', mailbox: null, holders: [holder], users: [], ...over });
const board = (over: Partial<Board> = {}): Board => ({ id: 'b', provider: 'DAT', name: 'Bluebird DAT', placeholder: false, paidSeats: 11, billing: 'FIXED', version: 1, company: 'Bluebird Logistics', archived: false, used: 12, ...over });
const seat: Seat = { id: 's', accountId: 'b', signInEmail: 'loads@example.test', status: 'ACTIVE', memberId: 'm', name: 'Riley Stone', memberStatus: 'ACTIVE' };

test('every reason has its words, and an API that sends none shows nothing', () => {
  assert.deepEqual(['ON_REMOVAL', 'NOT_ON_REMOVAL', 'MISSED_BY_REMOVAL', 'NO_REMOVAL', 'NO_OWNER', 'CLOSED_BY_REMOVAL'].map(reason => whyWords(account({ reason }))), ['On their open removal.', 'Their open removal doesn’t list it.',
    'IT’s finished removal didn’t list it.', 'No removal lists it.', 'People here use it, but it is on nobody’s record.', 'On IT’s finished removal.']);
  assert.equal(whyWords(account({ reason: undefined })), null);
  // Section 88: an email at another company IT closed, or kept open for someone here.
  assert.deepEqual([whyWords(account({ reason: 'CLOSED_ACCOUNT' })), whyWords(account({ reason: 'KEPT_OPEN' })), whyWords(account({ reason: 'KEPT_FOR' })), whyWords(account({ reason: 'KEPT_FOR', keptFor: [{ memberId: 'a', name: 'Jordan Vale' }, { memberId: 'b', name: 'Alex Kim' }] }))],
    ['Their account there is closed.', 'IT kept it open, but nobody here needs it now.', 'IT kept it open for someone here.', 'Kept for Jordan Vale and Alex Kim.']);
  assert.equal(offersMailbox(account({ state: 'IN_USE', reason: 'KEPT_FOR', canRecordMailbox: false })), false);
  assert.match(whyWords(account({ reason: 'USED_HERE', users: [{ memberId: 'a', name: 'Riley Stone' }] }))!, /^Riley Stone still uses it\. If it is Riley’s now, ask Riley’s manager/);
  assert.match(whyWords(account({ reason: 'USED_HERE', users: [{ memberId: 'a', name: 'Riley Stone' }, { memberId: 'b', name: 'Alex Kim' }] }))!, /^Riley Stone and Alex Kim still use it\./);
});
test('a company mailbox is never offered while an open removal lists the account', () => {
  assert.deepEqual([false, true].map(canRecordMailbox => offersMailbox(account({ canRecordMailbox }))), [false, true]);
  // An older API doesn't say: today's button stays on flagged rows.
  assert.deepEqual([offersMailbox(account()), offersMailbox(account({ state: 'IN_USE' }))], [true, false]);
});
test('says what Not a mailbox does to the row', () => {
  const box = (over: Partial<Account>) => withoutMailbox(account({ state: 'MAILBOX', holders: [], ...over }));
  assert.match(box({}).says, /^Nobody here holds or uses this number, so it leaves the register\.$/);
  assert.equal(box({ users: [{ memberId: 'a', name: 'Riley Stone' }] }).then, 'It is under Needs attention.');
  assert.equal(box({ holders: [holder] }).then, 'It is under Needs attention.');
  assert.equal(box({ holders: [{ ...holder, closed: true }] }).then, 'It is under RingCentral numbers.');
  assert.equal(box({ kind: 'EMAIL', holders: [{ ...holder, status: 'ACTIVE' }], users: [{ memberId: 'a', name: 'Riley Stone' }] }).then, 'It is under Company emails.');
});
test('says when someone left, where it is recorded and who uses it', () => {
  assert.equal(heldWords(holder, 'LEFT_OPEN', 2026), 'Left Dec 19 · IT setup');
  assert.equal(heldWords(holder, 'LEFT_OPEN', 2028), 'Left Dec 19, 2026 · IT setup');
  assert.equal(heldWords({ ...holder, leftOn: null }, 'LEFT_OPEN'), 'Left · IT setup');
  assert.equal(heldWords({ ...holder, closed: true }, 'IN_USE', 2026), 'Left Dec 19, IT removed access · IT setup');
  assert.equal(usedWords(account({ holders: [], users: [{ memberId: 'a', name: 'Riley Stone' }] })), 'Used by Riley Stone');
  assert.equal(usedWords(account({ users: [{ memberId: 'a', name: 'Riley Stone' }] })), 'Also used by Riley Stone');
  assert.equal(stateOf(account({ state: 'MAILBOX' })).label, 'Company line');
});
test('search finds numbers by digits, and load boards by account, company, person and sign-in', () => {
  for (const q of ['(202) 555-0181', '5550181', 'casey', '']) assert.ok(accountMatches(account(), q), q);
  assert.ok(accountMatches(account({ value: '(202) 555-0181' }), '+1 202 555 0181'));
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
