import assert from 'node:assert/strict';
import test from 'node:test';
import { historyFilters } from './history-address.ts';
import { readHistory } from './read-history.ts';

const id = '00000000-0000-4000-8000-000300000013', one = historyFilters({ person: id, kind: 'SETTINGS' });
const page = { events: [], total: 0, page: 1, pageCount: 1, pageSize: 50, person: null };
/** Answers in turn, and keeps what was asked. */
const api = (...answers: [number, unknown][]) => { const asked: string[] = []; return { asked, request: (path: string) => { asked.push(path); const [status, body] = answers.shift()!; return Promise.resolve(new Response(JSON.stringify(body), { status })); } }; };

test('a person who isn’t there any more shows everyone, on the same tab from the first page', async () => {
  const { asked, request } = api([400, { reason: 'NO_PERSON' }], [200, page]);
  const read = await readHistory(request, one, '3');
  assert.equal(read.state, 'ready');
  assert.deepEqual([read.filters.person, read.filters.kind], ['', 'SETTINGS']);
  assert.deepEqual(asked, [`security/history?tab=SETTINGS&person=${id}&devices=true&page=3`, 'security/history?tab=SETTINGS&devices=false&page=1']);
});
test('an API from before section 94 is being updated; anything else that can’t be read failed', async () => {
  const state = async (...answers: [number, unknown][]) => (await readHistory(api(...answers).request, one, '1')).state;
  assert.equal(await state([404, {}]), 'updating');
  assert.equal(await state([500, {}]), 'failed');
  assert.equal(await state([400, {}], [400, {}]), 'failed');
  assert.equal(await state([200, { events: 'none' }]), 'failed');
  assert.equal((await readHistory(() => Promise.reject(new Error('down')), one, '1')).state, 'failed');
});
