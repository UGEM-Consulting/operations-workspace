import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { waitingLabel } from './waiting.ts';

describe('waitingLabel', () => {
  it('says how many whole days IT has been asked', () => {
    assert.equal(waitingLabel(0), 'Waiting since today');
    assert.equal(waitingLabel(1), 'Waiting 1 day');
    assert.equal(waitingLabel(7), 'Waiting 7 days');
  });
  it('never says a negative number', () => assert.equal(waitingLabel(-1), 'Waiting since today'));
});
