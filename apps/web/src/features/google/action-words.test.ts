import assert from 'node:assert/strict';
import test from 'node:test';
import { googleActionTitle } from './action-words.ts';

test('a checklist names Google’s code; the security history, which isn’t sent it, leaves the brackets out', () => {
  assert.equal(googleActionTitle({ action: 'ARCHIVE', result: 'FAILED', code: '403', reason: 'forbidden' }), 'Archive in Google didn’t work (403, forbidden), nothing changed');
  assert.equal(googleActionTitle({ action: 'ARCHIVE', result: 'FAILED' }), 'Archive in Google didn’t work, nothing changed');
});
