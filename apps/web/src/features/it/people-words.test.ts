import assert from 'node:assert/strict';
import test from 'node:test';
import type { AccountsRegister, RegisterSays } from '../../lib/api-schemas.ts';
import { emptyWords, everyone, missingShown, missingWords, moreWords, nobodyMissing, peopleEntries, peopleFound } from './people-words.ts';

const person = (memberId: string, name: string, over: object = {}) => ({ memberId, name, position: 'DISPATCHER', company: 'Lakeside Logistics', companyKey: 'lake', status: 'ACTIVE', leftOn: null, setupId: null, removalId: null, email: null, number: null, missing: [], ...over });
const holder = (memberId: string, name: string, over: object = {}) => ({ memberId, name, status: 'ACTIVE', sources: ['IT'], closed: false, leftOn: null, ...over });
const account = (value: string, holders: object[], over: object = {}) => ({ kind: value.includes('@') ? 'EMAIL' : 'NUMBER', value, state: 'IN_USE', mailbox: null, holders, users: [], ...over });
const LEFT = { status: 'LEFT' }, RILEY = holder('m1', 'Riley Stone'), CASEY = holder('m3', 'Casey Hart', LEFT), DREW = holder('m4', 'Drew Park', LEFT);
const data = { counts: {}, boards: [{ id: 'b1', name: 'Lakeside DAT', provider: 'DAT', company: null }, { id: 'b2', name: 'Blue Truckstop', provider: 'TRUCKSTOP', company: null }],
  accounts: [account('a.old@example.test', [RILEY]), account('riley@example.test', [RILEY]), account('(202) 555-0192', [RILEY]), account('casey@example.test', [CASEY], { state: 'LEFT_OPEN', keptFor: [{ memberId: 'm5', name: 'Taylor Lane' }] }), account('drew@example.test', [DREW], { state: 'CLOSED' })],
  seats: [{ id: 's1', accountId: 'b2', memberId: 'm1', name: 'Riley Stone', memberStatus: 'ACTIVE', status: 'ACTIVE', signInEmail: 'riley.loads@example.test' }, { id: 's2', accountId: 'b1', memberId: 'm1', name: 'Riley Stone', memberStatus: 'ACTIVE', status: 'ACTIVE', signInEmail: 'riley@example.test' }] } as unknown as AccountsRegister;
const says = { lists: [{ key: 'BY_HAND', rows: [{ type: 'ACCOUNT', id: 'EMAIL:casey@example.test' }] }], lines: [], extras: [], companies: [{ key: 'blue', name: 'Bluebird' }, { key: 'lake', name: 'Lakeside Logistics' }],
  places: [{ id: 'NUMBER:2025550192', extension: '204', companies: ['blue'] }, { id: 'EMAIL:casey@example.test', extension: null, companies: ['blue'] }],
  people: [person('m1', 'Riley Stone', { email: 'EMAIL:riley@example.test', number: 'NUMBER:2025550192' }), person('m2', 'Avery Cole', { missing: ['EMAIL', 'NUMBER'] }), person('m3', 'Casey Hart', { ...LEFT, company: null, companyKey: null, email: 'EMAIL:casey@example.test' }), person('m4', 'Drew Park', { ...LEFT, company: null, companyKey: null }), person('m5', 'Taylor Lane', { company: null, companyKey: null, missing: ['EMAIL'] })] } as unknown as RegisterSays;
const entries = peopleEntries(data, says), names = (search: string, company = 'all') => { const found = peopleFound(entries, says, search, company); return [found.all.map(entry => entry.person.name), found.missing.map(entry => entry.person.name)]; };

test('an API that names only who holds an account has no People tab', () => {
  assert.equal(everyone(undefined), null); assert.equal(everyone({ ...says, people: undefined }), null);
  assert.equal(everyone({ ...says, people: says.people!.map(one => ({ ...one, missing: undefined })) }), null); assert.equal(everyone(says)!.length, 5);
});
test('a row has the main email and number, how many more there are, and the load boards', () => {
  const { email, number, moreEmails, moreNumbers, boards, flagged } = entries[0];
  assert.deepEqual({ email, number, moreEmails, moreNumbers, boards, flagged }, { email: 'riley@example.test', number: '(202) 555-0192, ext. 204', moreEmails: 1, moreNumbers: 0, boards: ['DAT', 'Truckstop'], flagged: false });
  assert.deepEqual([entries[1].email, entries[1].number, entries[1].boards], [null, null, []]);
});
test('who left is there while something of theirs is in Needs attention, else only for a search', () => {
  assert.deepEqual(names('')[0], ['Riley Stone', 'Avery Cole', 'Casey Hart', 'Taylor Lane']); assert.deepEqual(names('drew')[0], ['Drew Park']);
});
test('a search finds a name, or an email, number, extension or sign-in of theirs', () => {
  for (const [search, who] of [['RILEY s', 'Riley Stone'], ['a.old', 'Riley Stone'], ['555-0192', 'Riley Stone'], ['204', 'Riley Stone'], ['riley.loads', 'Riley Stone'], ['blue truck', 'Riley Stone'], ['a.old@example', 'Riley Stone']] as const) assert.deepEqual(names(search)[0], [who], search);
  assert.deepEqual(names('nobody'), [[], []]); assert.deepEqual(names('avery'), [['Avery Cole'], ['Avery Cole']]);
});
test('a company has who works there and who has an account there; No email or number only who works there', () => {
  assert.deepEqual(names('', 'lake'), [['Riley Stone', 'Avery Cole'], ['Avery Cole']]); assert.deepEqual(names('', 'blue'), [['Riley Stone', 'Casey Hart'], []]);
  assert.deepEqual(names('', 'none'), [['Taylor Lane'], ['Taylor Lane']]);
});
test('what is missing, and who records it', () => {
  const words = (missing: string[]) => missingWords({ name: 'Avery Cole', missing });
  assert.deepEqual([words([]), words(['EMAIL']), words(['NUMBER']), words(['EMAIL', 'NUMBER'])], [null, 'Ask Avery Cole’s manager to record the email.', 'Ask Avery Cole’s manager to record the number.', 'Ask Avery Cole’s manager to record the email and number.']);
  const none = (over: object) => emptyWords({ missing: [], setupId: null, status: 'ACTIVE', ...over }, 'NUMBER');
  // IT is making it for a move: nobody is asked to record it.
  assert.deepEqual(none({ coming: ['NUMBER'] }), { text: 'Not yet', missing: false }); assert.deepEqual(none({ coming: ['EMAIL'] }), { text: 'None', missing: false });
  assert.deepEqual([none({ missing: ['NUMBER'] }), none({ setupId: 's' }), none({}), none({ status: 'LEFT', setupId: 's' })], [{ missing: true, text: 'Not recorded' }, { missing: false, text: 'Not yet' }, { missing: false, text: 'None' }, { missing: false, text: 'None' }]);
});
test('when nobody is missing one', () => assert.deepEqual([nobodyMissing('', 'all', ''), nobodyMissing('', 'lake', ' at Lakeside'), nobodyMissing('', 'none', ' where the company isn’t known'), nobodyMissing('harper', 'lake', ' at Lakeside')],
  ['Nobody is missing an email or number.', 'Nobody at Lakeside is missing an email or number.', 'Nobody is missing an email or number where the company isn’t known.', 'Nobody missing an email or number matches “harper” at Lakeside.']));

test('an email kept open for someone isn’t theirs, though a search finds it', () => {
  const taylor = entries.find(entry => entry.person.name === 'Taylor Lane')!;
  assert.deepEqual([taylor.email, taylor.moreEmails, taylor.rows.map(row => row.value), taylor.person.missing], [null, 0, ['casey@example.test'], ['EMAIL']]);
});
test('a row says which other email or number a search found', () => {
  const also = (search: string) => peopleFound(entries, says, search, 'all').all.find(entry => entry.person.memberId === 'm1')?.also;
  assert.deepEqual([also('a.old'), also('riley@'), also('riley'), also('204')], [{ EMAIL: 'a.old@example.test' }, {}, {}, {}]);
  assert.deepEqual([moreWords(0), moreWords(2), moreWords(1, 'a.old@example.test'), moreWords(4, 'ext. 218')], ['', '2 more', 'also a.old@example.test', 'also ext. 218 · 3 more']);
});
test('a search never goes by who else has it, and finds a number only RingCentral has', () => {
  const shared = { ...data, accounts: data.accounts.map(one => one.value === 'casey@example.test' ? { ...one, keptFor: [], users: [{ memberId: 'm2', name: 'Avery Cole' }] } : one) } as AccountsRegister;
  const extra = { ...says, extras: [{ id: 'EXTRA:c:2025550177', memberId: 'm4', name: 'Drew Park', number: '(202) 555-0177', extension: '377' }] } as unknown as RegisterSays, list = peopleEntries(shared, extra), who = (search: string) => peopleFound(list, extra, search, 'all').all.map(entry => entry.person.name);
  assert.deepEqual(who('casey hart'), ['Casey Hart']); assert.deepEqual(who('casey@'), ['Avery Cole', 'Casey Hart']);
  assert.match(list.find(entry => entry.person.name === 'Drew Park')!.number!, /0177/); assert.deepEqual(who('377'), ['Drew Park']);
});
test('No email or number is let go when a refresh brings no people', () => {
  const found = peopleFound(entries, says, '', 'all');
  assert.equal(missingShown(found, 'people', 'missing'), found.missing);
  for (const [people, tab, who] of [[null, 'people', 'missing'], [found, 'people', 'all'], [found, 'emails', 'missing']] as const) assert.equal(missingShown(people, tab, who), null);
});
