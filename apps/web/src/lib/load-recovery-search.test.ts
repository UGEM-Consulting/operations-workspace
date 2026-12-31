import assert from 'node:assert/strict';
import { it } from 'node:test';
import { loadRecoverySearch } from './load-recovery-search.ts';

it('keeps only a tab, a page and a search the API takes from the load recovery list’s address', () => {
  assert.deepEqual(loadRecoverySearch({}), { filters: { status: 'OPEN', search: '' }, query: 'status=OPEN&page=1' });
  assert.deepEqual(loadRecoverySearch({ status: 'FINISHED', page: '3', search: 'Sam & Co' }), { filters: { status: 'FINISHED', search: 'Sam & Co' }, query: 'status=FINISHED&page=3&search=Sam+%26+Co' });
  for (const bad of ['0', '-1', '2.5', '99999', 'x']) assert.equal(loadRecoverySearch({ page: bad }).query, 'status=OPEN&page=1', bad);
  assert.equal(loadRecoverySearch({ status: 'X', search: ['a', 'b'] }).query, 'status=OPEN&page=1');
  assert.equal(loadRecoverySearch({ search: 'a'.repeat(150) }).filters.search.length, 100);
});
