import assert from 'node:assert/strict';
import test from 'node:test';
import type { AccountsRegister, RegisterSays } from '../../lib/api-schemas.ts';
import { clearedWords, personLine, personRows, personWork, type Person } from './person-words.ts';

const person = (over: object = {}) => ({ memberId: 'm1', name: 'Riley Stone', position: 'DISPATCHER', company: 'Lakeside Logistics', status: 'ACTIVE', leftOn: null, setupId: null, removalId: null, ...over }) as Person;
const holder = (memberId: string, name: string, sources: string[], over: object = {}) => ({ memberId, name, status: 'ACTIVE', sources, closed: false, leftOn: null, ...over });
const account = (value: string, over: object = {}) => ({ kind: value.includes('@') ? 'EMAIL' : 'NUMBER', value, state: 'IN_USE', mailbox: null, holders: [], users: [], ...over });
const RILEY = holder('m1', 'Riley Stone', ['IT']), JORDAN = holder('m2', 'Jordan Vale', ['RECORD']);
const data = (accounts: object[], seats: object[] = []) => ({ accounts, seats, boards: [{ id: 'b1', name: 'Lakeside DAT', provider: 'DAT' }], counts: {} }) as unknown as AccountsRegister;
const says = (over: object = {}) => ({ lists: [], lines: [], extras: [], companies: [{ key: 'mc', name: 'Lakeside Logistics' }], places: [], ...over }) as unknown as RegisterSays;
const kinds = (rows: ReturnType<typeof personRows>) => rows.map(row => [row.value, row.kind, row.flagged]);

test('under the name: what they do, and that they left, their open setup, or their company', () => {
  assert.equal(personLine(person()), 'Dispatcher · Lakeside Logistics');
  assert.equal(personLine(person({ position: 'UPDATER', company: null })), 'Updater · No MC yet');
  assert.equal(personLine(person({ status: 'ONBOARDING', setupId: 's1' })), 'Dispatcher · Setup open');
  assert.equal(personLine(person({ status: 'LEFT', leftOn: '2026-12-19', company: null }), 2026), 'Dispatcher · Left Dec 19');
  assert.equal(personLine(person({ status: 'LEFT', company: null, position: 'NEWER' })), 'Left');
});
test('an open removal comes before an open setup', () => {
  assert.equal(personWork(person()), null); assert.equal(personWork(person({ setupId: 's1' }))!.href, '/it/tasks/s1');
  assert.deepEqual(personWork(person({ setupId: 's1', removalId: 'r1' })), { label: 'Open removal', href: '/it/tasks/removals/r1' });
});
test('their own first, then at other companies, what they share, and their seats', () => {
  const rows = personRows(data([
    account('desk@example.test', { holders: [JORDAN], users: [{ memberId: 'm1', name: 'Riley Stone' }] }), account('kept@lakeside.example.test', { holders: [JORDAN], keptFor: [{ memberId: 'm1', name: 'Riley Stone' }] }),
    account('orphan@example.test', { users: [{ memberId: 'm1', name: 'Riley Stone' }] }), account('other@example.test', { holders: [JORDAN] }), account('riley@lakeside.example.test', { holders: [holder('m1', 'Riley Stone', ['OTHER_COMPANY'])] }), account('riley@example.test', { holders: [RILEY] }), account('(202) 555-0192', { holders: [RILEY] }),
  ], [{ id: 's1', accountId: 'b1', memberId: 'm1', name: 'Riley Stone', memberStatus: 'ACTIVE', status: 'ACTIVE', signInEmail: 'riley@example.test' }, { id: 's2', accountId: 'b1', memberId: 'm2', name: 'Jordan Vale', memberStatus: 'ACTIVE', status: 'ACTIVE', signInEmail: 'jordan@example.test' }]),
  says({ places: [{ id: 'EMAIL:riley@lakeside.example.test', extension: null, companies: ['mc'] }, { id: 'NUMBER:2025550192', extension: '204', companies: [] }] }), 'm1');
  assert.deepEqual(kinds(rows), [
    ['riley@example.test', 'Company email · IT setup', false], ['(202) 555-0192, ext. 204', 'RingCentral number · IT setup', false], ['riley@lakeside.example.test', 'Email at Lakeside Logistics', false],
    ['desk@example.test', 'Company email · Shared with them · held by Jordan Vale', false], ['kept@lakeside.example.test', 'Company email · Kept open for them · held by Jordan Vale', false], ['orphan@example.test', 'Company email · Shared with them', false],
    ['Lakeside DAT', 'Load board seat · signs in with riley@example.test', false]]);
});
test('one in Needs attention says so, also their own RingCentral user and a seat', () => {
  const left = holder('m1', 'Riley Stone', ['IT'], { status: 'LEFT' }), extra = { id: 'EXTRA:1', memberId: 'm1', number: '2025550171', extension: '119', name: 'Riley Stone', names: [], why: 'NO_RECORD' };
  const rows = personRows(data([account('riley@example.test', { holders: [left] }), account('old@example.test', { holders: [left] })], [{ id: 's1', accountId: 'gone', memberId: 'm1', name: 'Riley Stone', memberStatus: 'LEFT', status: 'ACTIVE', signInEmail: 'riley@example.test' }]),
    says({ extras: [extra, { ...extra, id: 'EXTRA:2', memberId: undefined }], lists: [{ key: 'STILL_ON', rows: [{ type: 'ACCOUNT', id: 'EMAIL:riley@example.test' }, { type: 'EXTRA', id: 'EXTRA:1' }] }, { key: 'BY_HAND', rows: [{ type: 'SEAT', id: 's1' }] }] }), 'm1');
  assert.deepEqual(rows.map(row => [row.value, row.row.id, row.flagged]), [['riley@example.test', 'reg-EMAIL-riley@example.test', true], ['old@example.test', 'reg-EMAIL-old@example.test', false], ['(202) 555-0171, ext. 119', 'reg-EXTRA:1', true], ['A load board account', 'reg-seat-s1', true]]);
});
test('someone with nothing recorded has no rows', () => assert.deepEqual(personRows(data([account('other@example.test', { holders: [JORDAN] })]), says(), 'm1'), []));
test('it says who else has it, and whose a leaver’s account is now', () => {
  const kind = (mine: object, others: object[], over: object = {}, places: object[] = []) => personRows(data([account('riley@example.test', { holders: [holder('m1', 'Riley Stone', ['IT'], mine), ...others], ...over })]), says({ places }), 'm1')[0].kind;
  const LEFT = { status: 'LEFT' }, NOA = holder('m3', 'Noa Birch', ['IT'], LEFT), there = [{ id: 'EMAIL:riley@example.test', extension: null, companies: ['mc'] }];
  assert.equal(kind({}, [JORDAN]), 'Company email · IT setup · also held by Jordan Vale'); assert.equal(kind({}, [JORDAN, { ...JORDAN, memberId: 'm4', name: 'Alex Kim' }]), 'Company email · IT setup · also held by Jordan Vale and Alex Kim');
  assert.equal(kind(LEFT, [JORDAN]), 'Company email · IT setup · held by Jordan Vale now'); assert.equal(kind({ ...LEFT, closed: true }, [JORDAN]), 'Company email · IT setup · IT removed access · held by Jordan Vale now');
  // Someone else who left has nothing to say of whose it is now, and an account that is off says so itself.
  assert.equal(kind({}, [NOA]), 'Company email · IT setup'); assert.equal(kind({ ...LEFT, closed: true }, [NOA], { state: 'CLOSED' }), 'Company email · IT setup');
  // Also at another company, and for one handed over to them.
  assert.equal(kind({ ...LEFT, sources: ['OTHER_COMPANY'] }, [JORDAN], {}, there), 'Email at Lakeside Logistics · held by Jordan Vale now'); assert.equal(kind({ sources: ['HANDED_OVER'] }, [NOA]), 'Company email · Handed over to them');
});
test('Show in Needs attention says what it cleared', () => assert.deepEqual([clearedWords(false, false, 'x'), clearedWords(true, false, 'x'), clearedWords(false, true, 'x'), clearedWords(true, true, 'x')], ['', 'The search was cleared to show x.', 'The company was cleared to show x.', 'The search and the company were cleared to show x.']));
