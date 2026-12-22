import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RcCheck, RcLine } from './types.ts';
import { rcChecks, rcDetail, rcLabel, rcSummary } from './words.ts';

const line = (over: Partial<RcLine> = {}): RcLine => ({ verdict: 'MATCHES', state: 'ENABLED', expected: 'ENABLED', extension: '214', ...over });
const check = (over: Partial<RcCheck> = {}, says: RcLine | undefined = line()): RcCheck => ({ on: true, refused: false, byHand: false, reachable: true, waiting: false, checkedAt: '2026-12-22T14:12:00Z', number: '(555) 010-0142', lines: says ? { RINGCENTRAL: says } : {}, ...over });

describe('What RingCentral says, in words (section 85, slice 2)', () => {
  it('is red only for a completed step RingCentral disagrees with', () => {
    assert.deepEqual(rcLabel(line()), { tone: 'success', label: 'Confirmed in RingCentral' });
    assert.deepEqual(rcLabel(line({ verdict: 'DIFFERS', expected: 'DISABLED' })), { tone: 'danger', label: 'Still enabled in RingCentral' });
    for (const state of ['ENABLED', 'DISABLED', 'NOT_ACTIVATED', 'OTHER_EXTENSION', 'NOT_FOUND', 'BY_EMAIL', 'UNKNOWN'] as const) assert.notEqual(rcLabel(line({ verdict: 'INFO', state })).tone, 'danger', state);
    assert.equal(rcLabel(line({ verdict: 'INFO', state: 'NOT_FOUND' })).label, 'Not in RingCentral yet');
  });
  it('says whom a leaver’s number is kept for', () => {
    const kept = line({ keptFor: 'Jordan Vale' });
    assert.deepEqual(rcLabel(kept), { tone: 'success', label: 'Enabled in RingCentral' });
    assert.match(rcDetail(check({}, kept), kept), /kept for Jordan Vale/);
  });
  it('words the status line for every outcome', () => {
    assert.equal(rcSummary(check()), 'RingCentral matches.');
    assert.equal(rcSummary(check({}, line({ verdict: 'DIFFERS', expected: 'DISABLED', extension: '231' }))), 'RingCentral says ext. 231 is still enabled.');
    assert.match(rcSummary(check({ reachable: false, waiting: true })), /asked us to wait/);
    assert.equal(rcSummary(check({ reachable: false })), 'Couldn’t reach RingCentral.');
    assert.match(rcSummary(check({ on: false, refused: true })), /paused/);
    assert.match(rcSummary(check({ byHand: true })), /by hand/);
  });
  it('offers the check only when RingCentral has something to check', () => {
    assert.equal(rcChecks(null), false);
    assert.equal(rcChecks(check({ on: false })), false);
    assert.equal(rcChecks(check({ byHand: true })), false);
    assert.equal(rcChecks({ ...check(), lines: {} }), false);
    assert.equal(rcChecks(check()), true);
    // Couldn't be reached: trying again is the way out.
    assert.equal(rcChecks({ ...check({ reachable: false }), lines: {} }), true);
  });
});
