import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { devicesShown, HISTORY_TABS, historyFilters, historyPage, historyQuery, securityView } from './history-address.ts';

const id = '00000000-0000-4000-8000-000300000013';
test('an address the API would refuse shows everyone, on All, from the first page', () => {
  assert.deepEqual(historyFilters({ kind: 'NOPE', person: 'riley', devices: 'yes', search: ['a', 'b'] }), { view: 'history', kind: 'ALL', search: '', person: '', devices: '' });
  assert.equal(historyFilters({ search: ` ${'x'.repeat(200)}` }).search.length, 100);
  assert.deepEqual(['0', '-1', 'x', undefined, '12'].map(page => historyPage({ page })), ['1', '1', '1', '1', '12']);
  assert.deepEqual([securityView({}), securityView({ view: 'history' }), securityView({ view: 'other' })], ['people', 'history', 'people']);
});
test('sign-ins on trusted devices are left out of the full history, shown for one person, until the tick is changed', () => {
  assert.deepEqual([{}, { person: id }, { devices: '1' }, { person: id, devices: '0' }].map(query => devicesShown(historyFilters(query))), [false, true, true, false]);
  assert.equal(historyQuery(historyFilters({ person: id, kind: 'SIGN_INS' }), '2'), `tab=SIGN_INS&person=${id}&devices=true&page=2`);
});
test('one person’s history has no name search', () => {
  assert.equal(historyFilters({ person: id, search: 'sam' }).search, '');
});
test('the tabs are the API’s', () => {
  const source = readFileSync(new URL('../../../../api/src/modules/auth/security-history.ts', import.meta.url), 'utf8').match(/export enum HistoryTab \{([^}]*)\}/)![1];
  assert.deepEqual(HISTORY_TABS.map(tab => tab.key), [...source.matchAll(/= '(\w+)'/g)].map(match => match[1]));
});
