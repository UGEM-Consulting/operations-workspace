import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { RcCheck, RcLine } from './types.ts';
import { byHandWords, rcChecks, rcDetail, rcLabel, rcSummary } from './words.ts';

const line = (over: Partial<RcLine> = {}): RcLine => ({ verdict: 'MATCHES', state: 'ENABLED', expected: 'ENABLED', extension: '214', ...over });
const check = (over: Partial<RcCheck> = {}, says: RcLine | undefined = line()): RcCheck => ({ on: true, refused: false, byHand: false, reachable: true, waiting: false, checkedAt: '2026-12-22T14:12:00Z', number: '(555) 010-0142', lines: says ? { RINGCENTRAL: says } : {}, ...over });

describe('What RingCentral says, in words (section 85, slice 2)', () => {
  it('is red only for a completed step RingCentral disagrees with', () => {
    assert.deepEqual(rcLabel(line()), { tone: 'success', label: 'Confirmed in RingCentral' });
    assert.deepEqual(rcLabel(line({ verdict: 'DIFFERS', expected: 'DISABLED' })), { tone: 'danger', label: 'Still enabled in RingCentral' });
    for (const state of ['ENABLED', 'DISABLED', 'NOT_ACTIVATED', 'OTHER_EXTENSION', 'NOT_FOUND', 'UNKNOWN'] as const) assert.notEqual(rcLabel(line({ verdict: 'INFO', state })).tone, 'danger', state);
    assert.equal(rcLabel(line({ verdict: 'INFO', state: 'NOT_FOUND' })).label, 'Not in RingCentral yet');
  });
  it('says whom a leaver’s number is kept for', () => {
    const kept = line({ keptFor: 'Jordan Vale' });
    assert.deepEqual(rcLabel(kept), { tone: 'success', label: 'Enabled in RingCentral' });
    assert.match(rcDetail(check({}, kept), kept), /kept for Jordan Vale/);
  });
  it('says whether a user found by email is enabled, and when a kept number hasn’t moved', () => {
    const leaver = line({ verdict: 'INFO', expected: 'DISABLED', byEmail: true, extension: '231' }), without = check({ number: null }, leaver);
    assert.equal(rcLabel(leaver).label, 'Enabled in RingCentral');
    assert.equal(rcDetail(without, leaver), 'by the company email, ext. 231, enabled; no number recorded here');
    assert.equal(rcLabel(line({ verdict: 'INFO', byEmail: true })).label, 'Found in RingCentral');
    const theirs = line({ verdict: 'INFO', theirs: true, keptFor: 'Jordan Vale' });
    assert.deepEqual(rcLabel(theirs), { tone: 'warning', label: 'Still on their own user' });
    assert.match(rcDetail(check({}, theirs), theirs), /give the number to Jordan Vale’s user/);
  });
  it('never leaves the status line empty', () => {
    for (const over of [{}, { on: false }, { on: false, refused: true }, { byHand: true }, { reachable: false }, { reachable: false, waiting: true }]) {
      assert.notEqual(rcSummary(check(over)), '', JSON.stringify(over));
      if (Object.keys(over).length) assert.notEqual(rcSummary({ ...check(over), lines: {} }), '', JSON.stringify(over));
    }
    assert.doesNotMatch(rcSummary({ ...check({ reachable: false, waiting: true }), lines: {} }), /last read/);
  });
  it('words the status line for every outcome', () => {
    assert.equal(rcSummary(check()), 'RingCentral matches.');
    assert.equal(rcSummary(check({}, line({ verdict: 'DIFFERS', expected: 'DISABLED', extension: '231' }))), 'RingCentral says ext. 231 is still enabled.');
    assert.match(rcSummary(check({ reachable: false, waiting: true })), /asked us to wait/);
    assert.equal(rcSummary(check({ reachable: false })), 'Couldn’t reach RingCentral, so this shows the last read. Try again in a few minutes.');
    assert.match(rcSummary(check({ on: false, refused: true })), /paused/);
    assert.match(rcSummary(check({ byHand: true })), /by hand/);
  });
  it('names the MC whose own RingCentral it is, everywhere (section 89)', () => {
    const at = { mcName: 'Bluebird' };
    assert.deepEqual(rcLabel(line(), 'Bluebird'), { tone: 'success', label: 'Confirmed in Bluebird’s RingCentral' });
    assert.equal(rcLabel(line({ verdict: 'DIFFERS', expected: 'DISABLED' }), 'Cedar Line Carriers').label, 'Still enabled in Cedar Line Carriers’ RingCentral');
    assert.equal(rcLabel(line({ verdict: 'INFO', byEmail: true }), 'Bluebird').label, 'Found in Bluebird’s RingCentral');
    assert.equal(rcSummary(check(at)), 'Bluebird’s RingCentral matches.');
    assert.equal(rcSummary(check(at, line({ verdict: 'DIFFERS', expected: 'DISABLED', extension: '231' }))), 'Bluebird’s RingCentral says ext. 231 is still enabled.');
    assert.match(rcSummary(check({ ...at, reachable: false })), /^Couldn’t reach Bluebird’s RingCentral/);
    assert.match(rcSummary(check({ ...at, refused: true, byHand: true })), /^RingCentral refused Bluebird’s sign-in\. Its checks are paused/);
  });
  it('says why a number is checked by hand, each in its own words', () => {
    const why = (reason: RcCheck['why'], over: Partial<RcCheck> = {}) => byHandWords(check({ byHand: true, why: reason, mcName: 'Lakeside', ...over }));
    assert.equal(why('NOT_CONNECTED'), 'Lakeside’s RingCentral isn’t connected');
    assert.equal(why('REFUSED', { refusedCode: 'RC_TOKEN_400' }), 'RingCentral refused Lakeside’s JWT');
    assert.equal(why('REFUSED', { refusedCode: 'RC_TOKEN_401', mcName: null }), 'RingCentral refused the main company’s client ID or secret');
    // Every reason the API can send, read from its own types, has words of its own; an older API sends none.
    const api = ['ringcentral-accounts.ts', 'ringcentral-read.ts'].map(file => readFileSync(new URL(`../../../../api/src/modules/ringcentral/${file}`, import.meta.url), 'utf8')).join('\n');
    const reasons = ['RcPaused', 'RcByHand'].flatMap(name => [...new RegExp(`export type ${name} = ([^;]*);`).exec(api)![1].matchAll(/'([A-Z_]+)'/g)].map(match => match[1])) as NonNullable<RcCheck['why']>[];
    assert.equal(reasons.length, 7);
    assert.equal(new Set([...reasons, undefined].map(reason => why(reason))).size, 8);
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
