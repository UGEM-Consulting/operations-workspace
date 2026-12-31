import assert from 'node:assert/strict';
import test from 'node:test';
import { accountMatches, asideWords, boardMatches, closedWords, closeWords, flagged, heldWords, keepWords, offersMailbox, olderAnswer, recordWords, seatMatches, stateOf, unchecked, usedWords, whyWords, withoutMailbox, type Account, type Board, type Seat } from './register-words.ts';

const holder = { memberId: 'm', name: 'Casey Hart', status: 'LEFT', sources: ['IT'], closed: false, leftOn: '2026-12-19' };
const account = (over: Partial<Account> = {}): Account => ({ kind: 'NUMBER', value: '+1 202 555 0181', state: 'LEFT_OPEN', reason: 'ON_REMOVAL', removalId: 'r', mailbox: null, holders: [holder], users: [], ...over });
const board = (over: Partial<Board> = {}): Board => ({ id: 'b', provider: 'DAT', name: 'Bluebird DAT', placeholder: false, paidSeats: 11, billing: 'FIXED', version: 1, company: 'Bluebird Logistics', archived: false, used: 12, ...over });
const seat: Seat = { id: 's', accountId: 'b', signInEmail: 'loads@example.test', status: 'ACTIVE', memberId: 'm', name: 'Riley Stone', memberStatus: 'ACTIVE' };

test('Keep it on says what it is for, how long it lasts and that nothing changes there', () => {
  const people = (...names: string[]) => ({ why: 'REPLACED' as const, people: names.map(name => ({ name, main: null, lastDay: null })) });
  assert.deepEqual(keepWords(account({ aside: people('Riley Stone') }), '(202) 555-0118, ext. 204'), { title: 'Keep (202) 555-0118, ext. 204 on?', description: 'RingCentral number · Riley Stone',
    text: 'Use this when someone still needs it, such as drivers who call it. It leaves Needs attention until RingCentral or Riley’s record changes, and stays on the RingCentral numbers tab. Nothing changes in RingCentral.' });
  const both = keepWords(account({ kind: 'EMAIL', aside: people('Riley Stone', 'Alex Kim') }), 'loads@example.test'); assert.equal(both.description, 'Company email · Riley Stone and Alex Kim');
  assert.equal(both.text, 'Use this when someone still needs it, such as for a load board sign-in. It leaves Needs attention until Google or Riley’s or Alex’s record changes, and stays on the Company emails tab. Nothing changes in Google.');
});
test('every reason has its words, and an API that sends none shows nothing', () => {
  assert.deepEqual(['ON_REMOVAL', 'NOT_ON_REMOVAL', 'MISSED_BY_REMOVAL', 'NO_REMOVAL', 'NO_OWNER', 'CLOSED_BY_REMOVAL'].map(reason => whyWords(account({ reason }))), ['On their open removal.', 'Their open removal doesn’t list it.',
    'IT’s finished removal didn’t list it.', 'No removal lists it.', 'People here use it, but it is on nobody’s record.', 'On IT’s finished removal.']);
  assert.equal(whyWords(account({ reason: undefined })), null);
  // Section 88: an email at another company IT kept open for someone here.
  assert.deepEqual([whyWords(account({ reason: 'KEPT_OPEN' })), whyWords(account({ reason: 'KEPT_FOR' })), whyWords(account({ reason: 'KEPT_FOR', keptFor: [{ memberId: 'a', name: 'Jordan Vale' }, { memberId: 'b', name: 'Alex Kim' }] }))],
    ['IT kept it open, but nobody here needs it now.', 'IT kept it open for someone here.', 'Kept for Jordan Vale and Alex Kim.']);
  assert.equal(offersMailbox(account({ state: 'IN_USE', reason: 'KEPT_FOR', canRecordMailbox: false })), false);
  const closure = { id: 'c', version: 1, note: 'number released', by: 'Taylor Brooks', on: '2026-12-22' };
  assert.equal(whyWords(account({ reason: 'CHECKED', closure })), 'Confirmed off by Taylor Brooks, Dec 22, 2026 · number released');
  assert.deepEqual([closure, { ...closure, by: null }, { ...closure, by: null, on: null }].map(item => whyWords(account({ reason: 'CLOSED_ELSEWHERE', closure: { ...item, id: null, note: null } }))),
    ['Closed on their page by Taylor Brooks, Dec 22, 2026', 'Closed on their page Dec 22, 2026', 'Closed on their page']);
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
test('a last day is or was by the US Eastern date, wherever the page is drawn', t => {
  // 8 PM Eastern on Dec 31: already Jan 1 in UTC.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-01T01:00:00Z') });
  assert.equal(asideWords({ kind: 'EMAIL' }, { why: 'TURNED_OFF', people: [{ name: 'Casey Hart', main: null, lastDay: '2026-12-31' }] }), 'On IT’s finished removal. Their last day is Dec 31.');
});
test('says what Not a mailbox does to the row, as the API tells it', () => {
  const box = (without?: string | null, kind = 'NUMBER') => withoutMailbox(account({ kind, state: 'MAILBOX', mailbox: { id: 'm', note: null, without } }));
  assert.match(box(null).says, /^Nobody here holds or uses this number, so it leaves the register\.$/);
  assert.deepEqual([box('NO_OWNER'), box('LEFT_OPEN'), box('CLOSED'), box('IN_USE', 'EMAIL')].map(words => words.then), ['It is under Needs attention.', 'It is under Needs attention.', 'It is under RingCentral numbers.', 'It is under Company emails.']);
  assert.match(box('IN_USE').says, /flags it if it was replaced and is still on\.$/);
  // Someone here still has it: what was recorded shows, unless two people hold it.
  assert.deepEqual([['NUMBER', {}], ['EMAIL', {}], ['EMAIL', { mailbox: null }]].map(([kind, over]) => stateOf(account({ kind: kind as string, state: 'IN_USE', mailbox: { id: 'm', note: null }, ...(over as object) })).label), ['Company line', 'Company mailbox', 'In use']);
  // An older API doesn't say: no promise about where it goes.
  assert.equal(box().then, '');
});
type Closing = NonNullable<Account['closing']>;
const part = (kind: string, value: string, over: Partial<Closing['values'][number]> = {}): Closing['values'][number] => ({ kind, value, covered: false, here: [], seats: [], closes: true, read: null, state: null, ...over });
const EMAIL = part('EMAIL', 'casey@lakeside.example.test'), NUMBER = part('NUMBER', '+1 202 555 0122'), LAKESIDE = [{ name: 'Casey Hart', company: 'Lakeside Logistics' }];
const closingOf = (values: Closing['values'], over: Partial<Closing> = {}): Closing => ({ seen: 's', note: true, companies: [], values, ...over }), ofEmail = (over: Partial<Account> = {}) => account({ kind: 'EMAIL', value: EMAIL.value, reason: 'NO_REMOVAL', ...over });
const PAGE = 'On Casey’s page, the account at Lakeside Logistics then shows as Closed. Only an administrator can undo that, with Open again on that page.';
test('Confirm it’s off says where to look, and what the answer does', () => {
  const own = part('NUMBER', '+1 202 555 0181');
  assert.deepEqual(closeWords(account({ reason: 'NO_REMOVAL' }), closingOf([own]), { mcName: 'Bluebird' }, 2026), { title: 'Confirm (202) 555-0181 is off?', description: 'RingCentral number · Casey Hart, left Dec 19', signsIn: [],
    unchecked: { title: 'The workspace can’t check this account', text: 'Nothing flags it again while that is so.' },
    lines: ['Look in Bluebird’s RingCentral first: it counts as off if the user is disabled or deleted, or the number was released.', 'This saves your answer in the workspace and changes nothing in RingCentral.'] });
  assert.equal(closeWords(ofEmail(), closingOf([EMAIL]), {}, 2026).lines[0], 'Look in Google first: suspended, archived or deleted all count as off.');
  // An account at another company: one answer for both, naming both, and what it does on their page.
  const both = closeWords(ofEmail(), closingOf([EMAIL, NUMBER], { note: false, companies: LAKESIDE }), {}, 2026);
  assert.deepEqual([both.title, both.description, both.unchecked.title], ['Confirm casey@lakeside.example.test and (202) 555-0122 are off?', 'Company email and RingCentral number · Casey Hart, left Dec 19', 'The workspace can’t check these accounts']);
  assert.deepEqual(both.lines, ['Look in Lakeside Logistics’ Google first: casey@lakeside.example.test counts as off if it is suspended, archived or deleted.', 'Then look in Lakeside Logistics’ RingCentral: (202) 555-0122 counts as off if its user is disabled or deleted, or the number was released.',
    `This saves your answer in the workspace and changes nothing in Google or RingCentral. ${PAGE}`]);
});
test('Confirm it’s off asks only about what no read and nobody here answers', () => {
  const words = (number: Partial<typeof NUMBER>) => closeWords(ofEmail(), closingOf([EMAIL, { ...NUMBER, ...number }], { companies: LAKESIDE }), {}, 2026);
  for (const [number, line] of [[{ read: 'OFF', state: 'DISABLED' }, 'RingCentral says (202) 555-0122 is off already.'], [{ read: 'SOMEONE_ELSE', closes: false }, 'RingCentral says (202) 555-0122 is someone else’s now.'], [{ read: 'MAILBOX', closes: false }, '(202) 555-0122 is recorded as a company line, so leave it on in RingCentral.'],
    [{ here: ['Riley Stone'], closes: false }, 'Riley Stone holds or uses (202) 555-0122 now, so leave it on in RingCentral.']] as const) {
    const { title, lines } = words(number as Partial<typeof NUMBER>);
    assert.equal(title, 'Confirm casey@lakeside.example.test is off?'); assert.ok(lines.includes(line), line);
    assert.equal(lines.some(text => text.includes('the number was released')), false); assert.ok(lines.at(-1)!.startsWith('This saves your answer in the workspace and changes nothing in Google. '));
  }
  assert.deepEqual(closeWords(ofEmail(), closingOf([{ ...EMAIL, seats: ['Northwind DAT'] }, NUMBER], { companies: LAKESIDE })).signsIn, ['casey@lakeside.example.test still signs in to Northwind DAT. Move or end that seat first if someone still needs it.']);
  // The saved line names what was answered, and only that.
  const saved = (number: Partial<typeof NUMBER>) => closedWords(ofEmail(), closingOf([EMAIL, { ...NUMBER, ...number }], { companies: LAKESIDE }));
  assert.equal(saved({}), 'casey@lakeside.example.test and (202) 555-0122 are confirmed off. They are under Company emails and RingCentral numbers.');
  for (const number of [{ closes: false }, { read: 'OFF' }]) assert.equal(saved(number), 'casey@lakeside.example.test is confirmed off. It is under Company emails.');
});
test('Confirm it’s off: a number released isn’t enough while their own user was still on', () => {
  const { lines } = closeWords(account({ value: NUMBER.value, reason: 'NO_REMOVAL' }), closingOf([NUMBER]), { mcName: 'Bluebird', ownSeen: () => true }, 2026);
  assert.equal(lines[0], 'Look in Bluebird’s RingCentral first: Casey’s own user must be disabled or deleted. It isn’t enough that this number was released.');
  // One answer for both halves: said from the email's row too.
  const both = closeWords(ofEmail(), closingOf([EMAIL, NUMBER], { companies: LAKESIDE }), { ownSeen: value => value.kind === 'NUMBER' }, 2026);
  assert.equal(both.lines[1], 'Then look in Lakeside Logistics’ RingCentral: Casey’s own user must be disabled or deleted. It isn’t enough that (202) 555-0122 was released.');
});
test('Confirm it’s off names every account it closes, on one page or two', () => {
  const last = (companies: Closing['companies']) => closeWords(ofEmail(), closingOf([EMAIL], { companies }), {}, 2026).lines.at(-1)!;
  assert.ok(last([...LAKESIDE, { name: 'Casey Hart', company: 'Bluebird' }]).endsWith('On Casey’s page, the accounts at Lakeside Logistics and Bluebird then show as Closed. Only an administrator can undo that, with Open again on that page.'));
  assert.ok(last([...LAKESIDE, { name: 'Drew Park', company: 'Bluebird' }]).endsWith('On their pages, Casey Hart’s account at Lakeside Logistics and Drew Park’s account at Bluebird then show as Closed. Only an administrator can undo that, with Open again there.'));
});
test('Close the record says what the read says, and what closing the record is for', () => {
  const words = (state: string) => recordWords(ofEmail(), closingOf([{ ...EMAIL, read: 'OFF', state }], { companies: LAKESIDE }), 2026);
  assert.deepEqual(words('SUSPENDED'), { title: 'Close the record of casey@lakeside.example.test?', description: 'Casey Hart, left Dec 19 · Account at Lakeside Logistics', signsIn: [],
    lines: ['Google says it is suspended. This closes the workspace’s record of the account at Lakeside Logistics. Its email can then be given to someone else.', `It changes nothing in Google. ${PAGE}`] });
  assert.match(words('NOT_FOUND').lines[0], /^Google says it isn’t there\. /);
  // From its number's row, the email is named.
  assert.match(recordWords(account({ value: NUMBER.value }), closingOf([{ ...NUMBER, read: 'OFF', state: 'DISABLED' }, { ...EMAIL, read: 'OFF', state: 'SUSPENDED' }], { companies: LAKESIDE })).lines[0], /^RingCentral says it is disabled\. .* casey@lakeside\.example\.test can then be given to someone else\.$/);
  // One record holds both; an email that is someone else's now, or the company's own, isn't free to give.
  const row = (read: string) => recordWords(account({ value: NUMBER.value }), closingOf([{ ...NUMBER, read: 'OFF', state: 'DISABLED' }, { ...EMAIL, read, closes: read !== 'MAILBOX' }], { companies: LAKESIDE })).lines;
  assert.equal(row('OFF')[1], 'Google says casey@lakeside.example.test is off already. The record holds both, so both are closed.'); assert.match(row('OFF')[2], /^It changes nothing in Google or RingCentral\. /);
  assert.equal(row('SOMEONE_ELSE')[1], 'Google says casey@lakeside.example.test is someone else’s now. The record holds both, so both are closed.');
  for (const read of ['SOMEONE_ELSE', 'MAILBOX']) assert.equal(row(read).some(line => line.includes('given to someone else') || line.includes('off already')), false, read);
  assert.equal(closedWords(ofEmail(), closingOf([{ ...EMAIL, read: 'OFF' }], { companies: LAKESIDE }), true), 'The record of casey@lakeside.example.test is closed. It is under Company emails.');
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
    assert.match(closeWords(row, { seen: 's', note: true, companies: [], values: [{ kind: 'NUMBER', value: '5550100144', covered: false, here: [], seats: [], closes: true }] }, {}, 2026).description, /Casey Hart, left Dec 20/);
    assert.equal(olderAnswer(row), true);
  }
  assert.equal(olderAnswer(account({ state: 'CLOSED', reason: 'CHECKED', holders: [{ ...gone, closed: false }] } as unknown as Partial<Account>)), false);
});
