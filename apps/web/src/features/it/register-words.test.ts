import assert from 'node:assert/strict';
import test from 'node:test';
import { accountMatches, boardMatches, closedWords, closeWords, flagged, heldWords, offersMailbox, olderAnswer, seatMatches, stateOf, unchecked, usedWords, whyWords, withoutMailbox, type Account, type Board, type Seat } from './register-words.ts';

const holder = { memberId: 'm', name: 'Casey Hart', status: 'LEFT', sources: ['IT'], closed: false, leftOn: '2026-12-19' };
const account = (over: Partial<Account> = {}): Account => ({ kind: 'NUMBER', value: '+1 202 555 0181', state: 'LEFT_OPEN', reason: 'ON_REMOVAL', removalId: 'r', mailbox: null, holders: [holder], users: [], ...over });
const board = (over: Partial<Board> = {}): Board => ({ id: 'b', provider: 'DAT', name: 'Bluebird DAT', placeholder: false, paidSeats: 11, billing: 'FIXED', version: 1, company: 'Bluebird Logistics', archived: false, used: 12, ...over });
const seat: Seat = { id: 's', accountId: 'b', signInEmail: 'loads@example.test', status: 'ACTIVE', memberId: 'm', name: 'Riley Stone', memberStatus: 'ACTIVE' };

test('every reason has its words, and an API that sends none shows nothing', () => {
  assert.deepEqual(['ON_REMOVAL', 'NOT_ON_REMOVAL', 'MISSED_BY_REMOVAL', 'NO_REMOVAL', 'NO_OWNER', 'CLOSED_BY_REMOVAL'].map(reason => whyWords(account({ reason }))), ['On their open removal.', 'Their open removal doesn’t list it.',
    'IT’s finished removal didn’t list it.', 'No removal lists it.', 'People here use it, but it is on nobody’s record.', 'On IT’s finished removal.']);
  assert.equal(whyWords(account({ reason: undefined })), null);
  // Section 88: an email at another company IT kept open for someone here.
  assert.deepEqual([whyWords(account({ reason: 'KEPT_OPEN' })), whyWords(account({ reason: 'KEPT_FOR' })), whyWords(account({ reason: 'KEPT_FOR', keptFor: [{ memberId: 'a', name: 'Jordan Vale' }, { memberId: 'b', name: 'Alex Kim' }] }))],
    ['IT kept it open, but nobody here needs it now.', 'IT kept it open for someone here.', 'Kept for Jordan Vale and Alex Kim.']);
  assert.equal(offersMailbox(account({ state: 'IN_USE', reason: 'KEPT_FOR', canRecordMailbox: false })), false);
  const closure = { id: 'c', version: 1, note: 'number released', by: 'Taylor Brooks', on: '2026-12-22' };
  assert.equal(whyWords(account({ reason: 'CHECKED', closure })), 'Checked by Taylor Brooks, Dec 22, 2026 · number released');
  assert.deepEqual([closure, { ...closure, by: null }, { ...closure, by: null, on: null }].map(item => whyWords(account({ reason: 'CLOSED_ELSEWHERE', closure: { ...item, id: null, note: null } }))),
    ['Recorded as closed by Taylor Brooks, Dec 22, 2026', 'Recorded as closed Dec 22, 2026', 'Recorded as closed']);
  assert.match(whyWords(account({ reason: 'USED_HERE', users: [{ memberId: 'a', name: 'Riley Stone' }] }))!, /^Riley Stone still uses it\. If it is Riley’s now, ask Riley’s manager/);
  assert.match(whyWords(account({ reason: 'USED_HERE', users: [{ memberId: 'a', name: 'Riley Stone' }, { memberId: 'b', name: 'Alex Kim' }] }))!, /^Riley Stone and Alex Kim still use it\./);
});
test('two people here with the same number: who corrects it, and whether it needs attention', () => {
  const riley = { memberId: 'a', name: 'Riley Stone', company: null, setupId: null }, chris = { memberId: 'b', name: 'Chris Banks', company: null, setupId: null };
  const held = (over: Partial<NonNullable<Account['heldBy']>>) => account({ state: 'IN_USE', reason: null, heldBy: { count: 2, fix: 'RECORD', counted: true, people: [chris], ...over } });
  assert.deepEqual([held({}), held({ fix: 'SETUP', people: [{ ...chris, setupId: 's' }] }), held({ fix: 'OTHER_COMPANY', people: [{ ...riley, company: 'Lakeside Logistics' }] }), held({ fix: 'IT' }), held({ fix: 'IT', count: 3 })].map(whyWords), [
    'Ask Chris Banks’ manager to remove it from Chris’ record. If Chris uses it too, they then add it again as shared.', 'Correct it on Chris Banks’ setup.', 'Ask Riley Stone’s manager to correct the account at Lakeside Logistics.',
    'IT set up both. It can’t be corrected here yet.', 'IT set up all of them. It can’t be corrected here yet.']);
  // On both managers' records nobody can tell whose it is: neither is named as the wrong one.
  assert.equal(whyWords(held({ people: [riley, chris] })), 'Ask the managers of Riley Stone and Chris Banks whose it is. If it isn’t their person’s, they remove it from the record. If that person uses it too, they then add it again as shared.');
  assert.equal(whyWords(held({ fix: 'SETUP', people: [riley, chris] })), 'It is on the open setups of Riley Stone and Chris Banks. Correct the wrong one.');
  assert.equal(whyWords(held({ fix: 'OTHER_COMPANY', people: [{ ...riley, company: 'Lakeside' }, { ...chris, company: 'Cedar' }] })), 'Ask Riley Stone’s manager to correct the account at Lakeside, or Chris Banks’ manager the one at Cedar.');
  assert.deepEqual(stateOf(held({ count: 3 })), { label: 'Held by 3 people', tone: 'warning' });
  // Shown and not counted when nobody can correct it; an older API sends nothing, and a newer place has no words yet.
  assert.deepEqual([held({}), held({ counted: false }), account({ state: 'IN_USE' })].map(flagged), [true, false, false]);
  assert.equal(whyWords(held({ fix: 'NEW_PLACE' })), null);
  // Never offered as a company mailbox, also by an older API's rule: people here hold it.
  assert.equal(offersMailbox(held({})), false);
  const setup = held({ fix: 'SETUP', people: [{ ...riley, memberId: 'm' }] });
  assert.deepEqual([heldWords({ ...holder, status: 'ACTIVE' }, setup), heldWords({ ...holder, status: 'ACTIVE', memberId: 'x' }, setup)], ['IT setup, open', 'IT setup']);
});
test('a company mailbox is never offered while an open removal lists the account', () => {
  assert.deepEqual([false, true].map(canRecordMailbox => offersMailbox(account({ canRecordMailbox }))), [false, true]);
  // An older API doesn't say: today's button stays on flagged rows.
  assert.deepEqual([offersMailbox(account()), offersMailbox(account({ state: 'IN_USE' }))], [true, false]);
});
test('says what Not a mailbox does to the row, as the API tells it', () => {
  const box = (without?: string | null, kind = 'NUMBER') => withoutMailbox(account({ kind, state: 'MAILBOX', mailbox: { id: 'm', note: null, without } }));
  assert.match(box(null).says, /^Nobody here holds or uses this number, so it leaves the register\.$/);
  assert.deepEqual([box('NO_OWNER'), box('LEFT_OPEN'), box('CLOSED'), box('IN_USE', 'EMAIL')].map(words => words.then), ['It is under Needs attention.', 'It is under Needs attention.', 'It is under RingCentral numbers.', 'It is under Company emails.']);
  // An older API doesn't say: no promise about where it goes.
  assert.equal(box().then, '');
});
test('Record as closed asks to check what it closes, and says what a read covers', () => {
  type Closing = NonNullable<Account['closing']>;
  const words = (closing: Partial<Closing>, over: Partial<Account> = {}) => closeWords(account({ reason: 'NO_REMOVAL', ...over }), { seen: 's', note: true, companies: [], values: [{ kind: 'NUMBER', value: '+1 202 555 0181', covered: true, here: [], seats: [], closes: true }], ...closing }, 2026);
  assert.deepEqual(words({}), { title: 'Record (202) 555-0181 as closed?', description: 'RingCentral number · Casey Hart, left Dec 19', signsIn: [], unchecked: null,
    lines: ['First check in RingCentral that the user is disabled or deleted, or that the number was released. This only changes the register, not RingCentral.', 'If it is still on, Compared with RingCentral keeps showing it.'] });
  assert.deepEqual(words({ values: [{ kind: 'NUMBER', value: '+1 202 555 0181', covered: false, here: [], seats: [], closes: true }] }).unchecked, { title: 'The workspace can’t check this account', text: 'Once closed here, nothing else will flag it.' });
  // Only an account at another company: its email and number close together, on the person's page too.
  const email = { kind: 'EMAIL', value: 'casey@lakeside.example.test', covered: false, here: [] as string[], seats: [] as string[], closes: true }, number = { kind: 'NUMBER', value: '+1 202 555 0122', covered: false, here: [] as string[], seats: [] as string[], closes: true }, companies = [{ name: 'Casey Hart', company: 'Lakeside Logistics' }];
  const elsewhere = words({ note: false, values: [email, number], companies }, { kind: 'EMAIL', value: email.value });
  assert.deepEqual([elsewhere.title, elsewhere.description], ['Record Casey Hart’s account at Lakeside Logistics as closed?', 'casey@lakeside.example.test · (202) 555-0122 · left Dec 19']);
  assert.deepEqual(elsewhere.lines, ['This closes the email and the number together, here and on Casey’s page.', 'Only an administrator can open it again, on Casey’s page.',
    'First check that the email is suspended, archived or deleted in Lakeside Logistics’ Google, and that the user in Lakeside Logistics’ RingCentral is disabled or deleted, or the number was released. This only changes the workspace, not Google or RingCentral.']);
  assert.equal(elsewhere.unchecked?.title, 'The workspace can’t check this account');
  // One of them is someone's here now: it stays on, and IT isn't asked to close it. One covered, one not: each says so.
  const reused = words({ note: false, values: [email, { ...number, here: ['Riley Stone'], closes: false }], companies }, { kind: 'EMAIL', value: email.value });
  assert.equal(reused.lines[0], 'This closes Casey’s record of the email and the number, here and on Casey’s page.');
  assert.ok(reused.lines.includes('Riley Stone holds or uses (202) 555-0122 now, so leave it on in RingCentral.') && !reused.lines.some(line => line.includes('or the number was released')));
  // A seat that still signs in with the email; one already in use here isn't IT's to end.
  assert.deepEqual(words({ note: false, values: [{ ...email, seats: ['Northwind DAT'] }, number], companies }, { kind: 'EMAIL', value: email.value }).signsIn, ['casey@lakeside.example.test still signs in to Northwind DAT. Move or end that seat first if someone still needs it.']);
  // The saved line names what is closed now, and only that.
  const saved = (second: typeof number) => closedWords(account({ kind: 'EMAIL', value: email.value }), { seen: 's', note: false, companies, values: [email, second] });
  assert.equal(saved(number), 'casey@lakeside.example.test and (202) 555-0122: recorded as closed. They are under Company emails and RingCentral numbers.');
  assert.equal(saved({ ...number, closes: false }), 'casey@lakeside.example.test: recorded as closed. It is under Company emails.');
  const half = words({ note: false, values: [{ ...email, covered: true }, number], companies }, { kind: 'EMAIL', value: email.value });
  assert.ok(half.lines.includes('If the email is still on, Compared with Google keeps showing it.'));
  assert.equal(half.unchecked?.title, 'The workspace can’t check the number');
  // On the manager's record too: both are named.
  assert.equal(words({ values: [email, number], companies }, { kind: 'EMAIL', value: email.value }).lines[0], 'This also closes Casey Hart’s account at Lakeside Logistics, with (202) 555-0122.');
  // The number stays flagged on another record: it isn't said to close, nor that nothing else will flag it.
  const kept = words({ values: [email, { ...number, closes: false }], companies }, { kind: 'EMAIL', value: email.value });
  assert.deepEqual([kept.lines[0], kept.unchecked?.title], ['This also closes Casey Hart’s account at Lakeside Logistics.', 'The workspace can’t check the email']);
});
test('says when someone left, where it is recorded and who uses it', () => {
  assert.equal(heldWords(holder, { state: 'LEFT_OPEN' }, 2026), 'Left Dec 19 · IT setup');
  assert.equal(heldWords(holder, { state: 'LEFT_OPEN' }, 2028), 'Left Dec 19, 2026 · IT setup');
  assert.equal(heldWords({ ...holder, leftOn: null }, { state: 'LEFT_OPEN' }), 'Left · IT setup');
  assert.equal(heldWords({ ...holder, closed: true }, { state: 'IN_USE' }, 2026), 'Left Dec 19, IT removed access · IT setup');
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
test('a row closed already, recorded as closed again: both windows name who left, and taking it back leaves the older answer', () => {
  const gone = { memberId: 'm9', name: 'Casey Hart', status: 'LEFT', sources: ['IT'], closed: true, leftOn: '2026-12-20' };
  for (const reason of ['CLOSED_BY_REMOVAL', 'CLOSED_ELSEWHERE', 'CHECKED']) {
    const row = account({ state: 'CLOSED', reason, holders: [gone] } as unknown as Partial<Account>);
    assert.match(closeWords(row, { seen: 's', note: true, companies: [], values: [{ kind: 'NUMBER', value: '5550100144', covered: false, here: [], seats: [], closes: true }] }).description, /Casey Hart, left Dec 20/);
    assert.equal(olderAnswer(row), true);
  }
  assert.equal(olderAnswer(account({ state: 'CLOSED', reason: 'CHECKED', holders: [{ ...gone, closed: false }] } as unknown as Partial<Account>)), false);
});
