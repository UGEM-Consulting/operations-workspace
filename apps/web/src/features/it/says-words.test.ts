import assert from 'node:assert/strict';
import test from 'node:test';
import { asideBadge, readCompareFrom } from './compare-link.ts';
import type { Account } from './register-words.ts';
import { alertOf, badgeOf, compareHref, extraWords, knownWords, lineMatches, lineWords, listsOf, listText, listTitle, saysCell, signInWords, readsLines, readWords, saysId, type Extra, type Line, type Words } from './says-words.ts';

const AT = '2026-12-27T15:00:00.000Z', text = (words: Words | null | undefined) => (words ?? []).map(part => typeof part === 'string' ? part : `<${part.at.slice(0, 10)}>`).join('');
const account = (over: object = {}) => ({ kind: 'EMAIL', value: 'casey.hart@example.test', state: 'LEFT_OPEN', reason: 'NO_REMOVAL', holders: [{ memberId: 'm1', name: 'Casey Hart', status: 'LEFT', leftOn: '2026-12-20', sources: [], closed: false }], users: [], closure: null, removalId: null, ...over }) as unknown as Account;
const read = (over: object = {}) => ({ service: 'GOOGLE', state: 'ACTIVE', main: null, signedIn: null, signedInAfter: false, since: null, at: AT, ownUser: null, now: null, ...over });
const line = (over: object = {}) => ({ id: 'x', list: 'STILL_ON', state: 'ON', read: read(), unread: null, known: null, usedOff: false, signsIn: [], half: null, openAt: null, button: null, menu: [], account: null, ...over }) as unknown as Line;
const says = (counts: object, over: object = {}) => ({ lists: [], lines: [], extras: [], counts: { stillOn: 0, marked: 0, numbersOpen: 0, byHand: 0, fix: 0, ...counts }, reads: [], exceptions: [], oldReads: [], ...over }) as unknown as Parameters<typeof alertOf>[0];

test('a row is named as the API names it', () => {
  assert.equal(saysId({ kind: 'EMAIL', value: ' Casey.Hart@Example.test' }), 'EMAIL:casey.hart@example.test'); assert.equal(saysId({ kind: 'NUMBER', value: '+1 (555) 010-0144' }), 'NUMBER:5550100144');
});
test('the badge is what the service calls it, and an unknown state is never called on', () => {
  const badge = (state: string | null, kind = 'EMAIL', list: string | null = null) => badgeOf(account({ kind }), line({ state, list })).label;
  assert.deepEqual([badge('ON'), badge('SUSPENDED'), badge('NOT_FOUND'), badge('NOT_FOUND', 'NUMBER'), badge('OFF'), badge('SOMEONE_ELSE'), badge('NEWER')], ['Still on', 'Suspended in Google', 'Not in Google', 'Not in RingCentral', 'Off', 'Someone else’s now', 'Off']);
  assert.equal(badge(null, 'EMAIL', 'BY_HAND'), 'Still open for someone who left');
});
test('what is on: the sign-in, the renamed address and the date of an old read', () => {
  const words = (over: object, kind = 'EMAIL') => text(readWords(account({ kind }), line({ read: read(over) }))?.words);
  assert.equal(words({ main: 'casey.h@example.test' }), 'Active in Google as casey.h@example.test');
  assert.match(words({ signedIn: '2025-12-22', signedInAfter: true }), /^Active in Google\. Signed in Dec 22, 2025, after their last day$/);
  assert.equal(words({ since: AT }), 'Active in Google on <2026-12-27>, the last read');
  assert.equal(words({ service: 'RINGCENTRAL', state: 'ENABLED', ownUser: { extension: '241' } }, 'NUMBER'), 'Casey’s RingCentral user is still enabled (ext. 241). This number isn’t on it');
});
test('the leaver’s own user is on: no row says the number is off or on, nor to leave that user on', () => {
  const own = line({ read: read({ service: 'RINGCENTRAL', state: 'ENABLED', ownUser: { extension: '241' } }) }), users = [{ name: 'Riley Stone' }], closure = { by: 'Taylor Brooks', on: '2025-12-22', note: null };
  for (const [reason, state] of [['NO_REMOVAL', 'LEFT_OPEN'], ['CLOSED_BY_REMOVAL', 'CLOSED'], ['CHECKED', 'CLOSED'], ['CLOSED_ELSEWHERE', 'CLOSED'], ['USED_HERE', 'LEFT_OPEN'], ['NO_OWNER', 'NO_OWNER']]) for (const people of [[], users]) {
    const row = account({ kind: 'NUMBER', value: '5550100144', state, reason, closure, users: people }), said = `${text(readWords(row, own)?.words)}. ${text(lineWords(row, own))}`;
    assert.match(said, /still enabled/); assert.doesNotMatch(said, /The number is off|but it is on\.|still on\.|don’t turn it off/, `${reason}: ${said}`);
    if (people.length) assert.match(said, /Disable Casey’s own user in RingCentral, not the one with this number\. Riley Stone still uses the number\./);
  }
});
test('after RingCentral’s copy has ended: only their own user was on, and people here keep the number', () => {
  const own = line({ list: 'BY_HAND', state: null, read: null, ownSeen: true, unread: { service: 'RINGCENTRAL', why: 'CHECKS_OFF', mcName: 'Cedar Line', since: null } }), row = (over: object) => account({ kind: 'NUMBER', value: '5550100144', ...over });
  assert.equal(text(lineWords(row({ state: 'CLOSED', reason: 'CHECKED', closure: { by: 'Taylor Brooks', on: '2025-12-22', note: null } }), own)), 'Confirmed off by Taylor Brooks, Dec 22, 2025. Casey’s own RingCentral user was still on when it was last read. This number wasn’t on it.');
  assert.equal(text(lineWords(row({ state: 'CLOSED', reason: 'CLOSED_BY_REMOVAL' }), own)), 'IT’s finished removal lists it. Casey’s own RingCentral user was still on when it was last read. This number wasn’t on it.');
  assert.equal(text(lineWords(row({ state: 'NO_OWNER', reason: 'NO_OWNER', users: [{ name: 'Riley Stone' }] }), own)), 'Casey’s own RingCentral user was still on when it was last read. This number wasn’t on it. Riley Stone still uses the number.');
});
test('lists: a row the page doesn’t know is left out, and a found one keeps its order', () => {
  const data = { accounts: [account()], seats: [], boards: [] } as unknown as Parameters<typeof listsOf>[0], id = 'EMAIL:casey.hart@example.test';
  const lists = listsOf(data, says({}, { lines: [{ ...line(), id }], lists: [{ key: 'STILL_ON', rows: [{ type: 'NEWER', id }, { type: 'ACCOUNT', id: 'EMAIL:gone@example.test' }, { type: 'ACCOUNT', id }] }, { key: 'NEWER', rows: [{ type: 'SEAT', id: 'x' }] }] }));
  assert.deepEqual(lists.map(entry => [entry.key, entry.rows.length]), [['STILL_ON', 1]]);
});
test('an account is found by the address its row shows it under', () => {
  const renamed = line({ read: read({ main: 'casey.new@example.test' }) });
  assert.equal(lineMatches(account(), renamed, 'Casey.New@'), true); assert.equal(lineMatches(account(), line(), 'casey.new@'), false);
});
test('the compare page opens as usual on an address it doesn’t know', () => {
  assert.equal(readCompareFrom({ list: ['left'] })?.list, undefined); assert.equal(readCompareFrom({ list: 'x' })?.list, undefined); assert.equal(readCompareFrom({ list: 'left' })?.list, 'left');
});
test('why nothing was read', () => {
  const words = (why: string, mcName: string | null = null) => text(readWords(account(), line({ state: null, read: null, unread: { why, service: 'GOOGLE', mcName, since: AT } }))?.words);
  assert.equal(words('CHECKS_OFF', 'Bluebird Logistics'), 'Not checked: Bluebird Logistics’ Google checks are off'); assert.equal(words('NO_ACCOUNT'), 'Not checked: no connected Google account covers this email'); assert.equal(words('OLD'), 'Not checked: Google hasn’t been read since <2026-12-27>');
});
test('an answer that a read contradicts says so, and people here who use it are named first', () => {
  const removed = account({ state: 'CLOSED', reason: 'CLOSED_BY_REMOVAL' });
  assert.equal(text(lineWords(removed, line())), 'IT’s finished removal lists it, but it is still on.');
  assert.equal(text(lineWords(removed, line({ list: 'BY_HAND', state: null }))), 'IT’s finished removal lists it, but it was still on when it was last read.');
  assert.equal(text(lineWords(removed, line({ list: null, state: 'SUSPENDED', read: read({ state: 'SUSPENDED' }) }))), 'On IT’s finished removal.');
  assert.match(text(lineWords(account({ state: 'NO_OWNER', users: [{ name: 'Riley Stone' }] }), line())), /^Riley Stone still uses it, so don’t turn it off\./);
  assert.match(text(lineWords(account(), line({ known: { note: 'Kept for a vendor.', by: 'Morgan Ellis' } }))), /Marked as known by Morgan Ellis: Kept for a vendor\.$/);
  assert.equal(text(lineWords(account(), line({ list: null, state: 'SOMEONE_ELSE', read: read({ now: { name: 'Riley Stone', by: 'ALIAS' } }) }))), 'Now another address of Riley Stone’s Google account.');
});
test('a leaver’s user with no row of its own says what the workspace has of the number', () => {
  const extra = (over: object) => ({ id: 'e', number: '5550100199', extension: '205', name: 'Casey Hart', state: 'ENABLED', since: null, known: null, why: 'NO_RECORD', names: [], ...over }) as unknown as Extra;
  const ended = (why: string) => extraWords(extra({ why, names: ['Riley Stone'], unread: { why: 'NOT_AGAIN', service: 'RINGCENTRAL', mcName: 'Cedar Line', since: null } }));
  assert.equal(text(ended('NO_RECORD').read), 'Not checked: Cedar Line’s RingCentral hasn’t been read again yet'); assert.equal(ended('NO_RECORD').on, false);
  assert.doesNotMatch(text(ended('RECORDED').why), /no record/);
  for (const why of ['NO_RECORD', 'RECORDED', 'RECORDED_HERE', 'MOVED']) assert.match(text(ended(why).why), /was still on .*when it was last read\. .*Check it in Cedar Line’s RingCentral\. It stays here until RingCentral is read again\.$/);
  assert.equal(text(extraWords(extra({})).why), 'The workspace has no record of this number.'); assert.equal(text(extraWords(extra({ why: 'RECORDED_HERE', names: ['Riley Stone'] })).why), 'The number is recorded for Riley Stone now, but it is still on Casey’s user.');
});
test('the alert shows the worst first, counts the rest, and names no RingCentral to the emergency administrator', () => {
  assert.deepEqual([alertOf(says({ stillOn: 1, byHand: 2, fix: 1, marked: 1 }), false).title, text(alertOf(says({ stillOn: 1, byHand: 2, fix: 1, marked: 1 }), false).words)], ['1 account is still on for someone who left', 'Also: 2 to check by hand, 1 record to correct and 1 marked as known.']);
  assert.equal(alertOf(says({ byHand: 3 }), false).tone, 'warning'); assert.equal(alertOf(says({ marked: 1 }), false).tone, 'info');
  assert.equal(alertOf(says({}, { oldReads: [{ service: 'GOOGLE', mcName: null, since: AT }] }), false).tone, 'warning');
  assert.equal(alertOf(says({}, { reads: [{ service: 'GOOGLE', at: AT, several: false }] }), false).title, 'Nothing flagged');
  const clear = alertOf(says({}), true); assert.equal(clear.tone, 'success'); assert.doesNotMatch(clear.title + text(clear.words), /RingCentral/);
  const mark = (known: object | null) => ({ id: 'x', type: 'EXTRA', extra: { known } }) as never;
  assert.match(listText({ key: 'STILL_ON', rows: [mark(null), mark({ note: '', by: null })] }, false), /^2 numbers, 1 of them marked as known\. They may/); assert.match(listText({ key: 'STILL_ON', rows: [mark(null)] }, false), /^1 number\. They may/); assert.match(listText({ key: 'STILL_ON', rows: [mark({ note: '', by: null }), { id: 'y', type: 'ACCOUNT', account: { kind: 'EMAIL' }, line: { known: { note: '', by: null } } } as never] }, false), /^1 email and 1 number, 2 of them marked as known\. They may/);
  assert.doesNotMatch(listText({ key: 'STILL_ON', rows: [] }, true), /RingCentral|call/); assert.doesNotMatch(listText({ key: 'BY_HAND', rows: [] }, true), /RingCentral/); assert.match(listText({ key: 'BY_HAND', rows: [] }, false), /Google, RingCentral or/);
  const open = alertOf(says({ numbersOpen: 2 }), true); assert.deepEqual([open.tone, open.title, text(open.words)], ['warning', '2 numbers still open for people who left', 'This goes by the workspace’s records only.']);
});
test('the reads: the oldest, and each account that isn’t as it should be', () => {
  assert.deepEqual(readsLines(says({}, { reads: [{ service: 'GOOGLE', at: AT, several: true }], exceptions: [{ service: 'GOOGLE', mcName: 'Cedar Line', why: 'FAILING', since: AT }, { service: 'RINGCENTRAL', mcName: 'Bluebird Logistics', why: 'CHECKS_OFF', since: null }] })).map(text),
    ['Last read: Google <2026-12-27> (the oldest). A change made there since then shows after the next read.', 'Couldn’t read Cedar Line’s Google since <2026-12-27>, showing that read.', 'Bluebird Logistics’ RingCentral checks are off.']);
});
test('an extension finds its row, and with a company chosen the alert says it counts all of them', () => {
  assert.equal(lineMatches(account(), undefined, 'ext. 231', '231'), true); assert.equal(lineMatches(account(), undefined, 'ext. 231', null), false);
  const here = alertOf(says({ stillOn: 1 }), false)!, inAll = alertOf(says({ stillOn: 1 }), false, true)!;
  assert.equal(inAll.title, here.title); assert.match(JSON.stringify(inAll), /In all companies\./); assert.doesNotMatch(JSON.stringify(here), /In all companies/);
});
test('the link to the compare page never holds the email or number', () => {
  assert.equal(compareHref('EMAIL', 'main', false), '/it/accounts-register/google?list=left&account=main'); assert.equal(compareHref('NUMBER', null, true), '/it/accounts-register/ringcentral?list=known');
});
test('the CSV’s column: only the state, and nothing for who works here', () => {
  const at = '2026-12-28T12:00:00Z', read = (service: string, state: string, over = {}) => ({ service, state, main: 'casey.new@example.test', signedIn: '2026-12-27', signedInAfter: true, since: null, at, ownUser: null, now: null, ...over });
  const cells = [line({ state: 'ON', read: read('GOOGLE', 'ACTIVE') }), line({ state: 'ON', read: read('RINGCENTRAL', 'ENABLED', { ownUser: { extension: '201' } }) }), line({ state: 'SUSPENDED', read: read('GOOGLE', 'SUSPENDED') }), line({ state: 'NOT_FOUND', read: read('RINGCENTRAL', 'NOT_FOUND') }),
    line({ state: 'SOMEONE_ELSE', read: read('GOOGLE', 'ACTIVE', { now: { name: 'Riley Stone', by: 'ALIAS' } }) }), line({ state: null, read: null, unread: { service: 'GOOGLE', why: 'CHECKS_OFF', mcName: 'Bluebird', since: null } }), line({ state: 'OFF', read: null, unread: null }), undefined];
  assert.deepEqual(cells.map(saysCell), ['Active in Google', 'Their own RingCentral user is on', 'Suspended in Google', 'Not in RingCentral', 'Someone else’s now', 'Not checked', '', '']);
});
test('one replaced: whose main one it isn’t, which is, and what to do only while it is on', () => {
  const riley = (over: object = {}, main: string | null = '2025550192') => account({ kind: 'NUMBER', value: '(202) 555-0118', state: 'IN_USE', reason: null, holders: [{ memberId: 'm2', name: 'Riley Stone', status: 'ACTIVE', sources: ['IT'], closed: false }], aside: { why: 'REPLACED', people: [{ name: 'Riley Stone', main, lastDay: null }] }, ...over });
  const on = line({ list: 'FIX', read: read({ service: 'RINGCENTRAL', state: 'ENABLED' }) }), off = line({ list: null, state: 'DISABLED', read: read({ service: 'RINGCENTRAL', state: 'DISABLED' }) }), unread = line({ list: null, state: null, read: null, unread: { service: 'RINGCENTRAL', why: 'CHECKS_OFF', mcName: null, since: null } });
  assert.deepEqual([on, off, unread, undefined].map(one => Object.values(badgeOf(riley(), one)).join()), ['Replaced, still on,warning', 'Replaced,neutral', 'Replaced,neutral', 'Replaced,neutral']);
  assert.equal(text(readWords(riley(), on)?.words), 'Enabled in RingCentral'); assert.equal(text(readWords(riley(), unread)?.words), 'Not checked: RingCentral checks are off');
  assert.equal(text(lineWords(riley(), on)), 'Not Riley’s main number now: (202) 555-0192 is. Turn it off if nobody needs it.');
  assert.equal(text(lineWords(riley(), line({ list: 'FIX', signsIn: [{ name: 'Alex Kim', board: 'Bluebird DAT' }] }))), 'Not Riley’s main number now: (202) 555-0192 is. Alex Kim signs in to Bluebird DAT with it. Move that sign-in first. Turn it off if nobody needs it.');
  assert.equal(text(lineWords(riley(), off)), 'Not Riley’s main number now: (202) 555-0192 is. Disabled in RingCentral.');
  assert.equal(text(lineWords(riley(), unread)), 'Not Riley’s main number now: (202) 555-0192 is.'); assert.equal(text(lineWords(riley())), 'Not Riley’s main number now: (202) 555-0192 is.');
  assert.equal(text(lineWords(riley({}, null), line({ list: null, state: 'SOMEONE_ELSE', read: read({ now: { name: 'Riley Stone', by: 'USER' } }) }))), 'Not Riley’s main number now. Now on Riley Stone’s RingCentral user.');
  assert.equal(compareHref('NUMBER', 'a', false, true), '/it/accounts-register/ringcentral?list=matching&account=a'); assert.deepEqual(readCompareFrom({ list: 'matching', account: 'a' }), { list: 'matching', account: 'a' });
});
test('one IT keeps on: grey, with who, when and why, and nothing to do', () => {
  const riley = account({ kind: 'NUMBER', value: '(202) 555-0118', state: 'IN_USE', reason: null, holders: [{ memberId: 'm2', name: 'Riley Stone', status: 'ACTIVE', sources: ['IT'], closed: false }], aside: { why: 'REPLACED', people: [{ name: 'Riley Stone', main: '2025550192', lastDay: null }] } });
  const known = { note: 'Drivers still call it', by: 'Taylor Brooks', at: '2026-12-30T18:00:00Z' }, kept = (over: object = {}) => line({ list: null, known, read: read({ service: 'RINGCENTRAL', state: 'ENABLED' }), ...over });
  assert.deepEqual(badgeOf(riley, kept()), { label: 'Replaced, still on', tone: 'neutral' }); assert.equal(readWords(riley, kept())?.kept, true); assert.equal(readWords(riley, kept({ known: null }))?.kept, undefined);
  assert.equal(text(lineWords(riley, kept())), 'Not Riley’s main number now: (202) 555-0192 is. Kept on by Taylor Brooks, <2026-12-30>: Drivers still call it');
  assert.equal(text(lineWords(riley, kept({ signsIn: [{ name: 'Riley Stone', board: 'Bluebird DAT' }] }))), 'Not Riley’s main number now: (202) 555-0192 is. Riley Stone signs in to Bluebird DAT with it. Kept on by Taylor Brooks, <2026-12-30>: Drivers still call it');
  // Every mark reads the same: with nobody's name, and with no date from an older API.
  assert.deepEqual([knownWords(known), knownWords({ ...known, by: null }), knownWords({ ...known, by: null }, true), knownWords({ note: 'A vendor.', by: 'Morgan Ellis' }), knownWords(null)].map(text), ['Marked as known by Taylor Brooks, <2026-12-30>: Drivers still call it', 'Marked as known <2026-12-30>: Drivers still call it', 'Kept on <2026-12-30>: Drivers still call it', 'Marked as known by Morgan Ellis: A vendor.', '']);
  assert.deepEqual([asideBadge({ aside: 'REPLACED' }, 'active')?.[1], asideBadge({ aside: 'REPLACED', known }, 'active')?.[1], asideBadge({ aside: 'TURNED_OFF', known }, 'active')?.[1]], ['warning', 'neutral', 'danger']);
});
test('one turned off before the last day: never of someone who left, on again or not', () => {
  const casey = (lastDay: string | null) => account({ state: 'IN_USE', reason: null, holders: [{ memberId: 'm1', name: 'Casey Hart', status: 'ACTIVE', sources: ['IT'], closed: true }], aside: { why: 'TURNED_OFF', people: [{ name: 'Casey Hart', main: null, lastDay }] } });
  const byHand = line({ list: 'BY_HAND', state: null, read: null, unread: { service: 'GOOGLE', why: 'CHECKS_OFF', mcName: null, since: null } }), off = line({ list: null, state: 'OFF', read: null });
  assert.deepEqual([line(), byHand, off, undefined].map(one => Object.values(badgeOf(casey(null), one)).join()), ['Still on,danger', 'Turned off by IT, check it,warning', 'Turned off by IT,neutral', 'Turned off by IT,neutral']);
  assert.equal(text(lineWords(casey('2099-12-31'), line())), 'IT’s finished removal lists it, but it is still on. Their last day is Dec 31, 2099.'); assert.equal(text(lineWords(casey('2020-01-02'), off)), 'On IT’s finished removal. Their last day was Jan 2, 2020.');
  assert.equal(text(lineWords(casey(null), byHand)), 'IT’s finished removal lists it, but it was still on when it was last read. Check it in Google. It leaves this list after the next read, or once they have left and you confirm it.');
  assert.deepEqual([1, 3].map(count => alertOf(says({ byHand: count }), false).title), ['1 account to check by hand', '3 accounts to check by hand']);
  assert.equal(text(lineWords(casey(null), line({ list: null, state: 'SUSPENDED', read: read({ state: 'SUSPENDED' }) }))), 'On IT’s finished removal. Suspended in Google.');
  assert.match(text(lineWords(casey(null), line({ known: { note: 'Kept for a vendor.', by: null } }))), /Marked as known: Kept for a vendor\.$/);
  const early = { id: 'a', type: 'ACCOUNT', account: casey(null) } as never, left = { id: 'b', type: 'ACCOUNT', account: account() } as never;
  assert.deepEqual([[early], [early, left], [left], []].map(rows => listTitle('STILL_ON', rows)), ['Still on for people who are leaving', 'Still on for people who left or are leaving', 'Still on for people who left', 'Still on for people who left']);
  assert.deepEqual([[1, 1], [2, 1], [2, 2], [2, 0]].map(([stillOn, leaving]) => alertOf(says({ stillOn, leaving }), false).title), ['1 account is still on for someone who is leaving', '2 accounts are still on for people who left or are leaving', '2 accounts are still on for people who are leaving', '2 accounts are still on for people who left']);
});
test('a sign-in with the email of someone who left names them, the load board and what puts it right', () => {
  const seat = { signInEmail: 'casey.hart@example.test' } as never, year = new Date().getFullYear();
  assert.equal(signInWords(seat, { name: 'Bluebird DAT' } as never, [{ name: 'Casey Hart', leftOn: `${year}-12-19` }]), 'Signs in with casey.hart@example.test, the email of Casey Hart, who left Dec 19. Change the sign-in on Bluebird DAT, then record it.');
  assert.equal(signInWords(seat, undefined, [{ name: 'Casey Hart', leftOn: null }]), 'Signs in with casey.hart@example.test, the email of Casey Hart, who left. Change the sign-in on the load board, then record it.');
});
