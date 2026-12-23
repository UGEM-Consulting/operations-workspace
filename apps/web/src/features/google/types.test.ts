import assert from 'node:assert/strict';
import test from 'node:test';
import { unreachedGoogles, type GoogleOtherCheck } from './types.ts';

const other = (extra: Partial<GoogleOtherCheck>) => ({ accountId: 'a', mcName: 'Lakeside Carriers', main: false, reachable: true, line: null, ...extra }) as GoogleOtherCheck;
const check = { email: 'casey@example.test', otherDomain: false, reachable: true, account: null, others: [] as GoogleOtherCheck[] };

test('names every Google that did not answer, also one whose buttons are off', () => {
  assert.deepEqual(unreachedGoogles(check), []);
  assert.deepEqual(unreachedGoogles({ ...check, others: [other({ reachable: false, why: 'OFF' })] }), ['Lakeside Carriers’ Google']);
  assert.deepEqual(unreachedGoogles({ ...check, reachable: false, others: [other({ reachable: false, main: true, mcName: null })] }), ['our Google']);
  // A main email at an MC's own domain is read from that MC's Google; one nobody reads was never asked.
  assert.deepEqual(unreachedGoogles({ ...check, reachable: false, account: { connectionId: 'c', mcName: 'Ridgeline' } }), ['Ridgeline’s Google']);
  assert.deepEqual(unreachedGoogles({ ...check, reachable: false, otherDomain: true }), []);
});
