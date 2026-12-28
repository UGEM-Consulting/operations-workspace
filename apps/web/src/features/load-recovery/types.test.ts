import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { busyWords, dueWords, eventTitle, formProblems, problemWords, statusOf, telHref, truckWords, type RecoveryEvent } from './types.ts';

const good = { driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', mcId: 'mc', dispatcherId: '', phone: '', trailerNumber: '', problem: 'TRUCK', problemReason: '', claimNumber: '', stoppedAt: 'Lincoln, NE', loadNumber: '448812', origin: '', deliversTo: '' };
const event = (over: Partial<RecoveryEvent>): RecoveryEvent => ({ id: '1', kind: 'NOTE', body: null, shared: false, metadata: {}, by: 'Riley Stone', createdAt: '2026-12-28T10:00:00Z', clearedAt: null, clearedBy: null, clearReason: null, ...over });

describe('load recovery words', () => {
  it('shows the due time as it was typed, with the year only when it is another one', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    assert.equal(dueWords('2026-12-29T16:00', now)?.replace(/\s/g, ' '), 'Dec 29, 4:00 PM');
    assert.equal(dueWords('2027-01-02T08:30', now)?.replace(/\s/g, ' '), 'Jan 2, 2027, 8:30 AM');
    assert.equal(dueWords(null), null); assert.equal(dueWords('soon'), null);
  });
  it('says the problem, the truck and an unknown status in words', () => {
    assert.equal(problemWords({ problem: 'DRIVER', problemReason: 'HEALTH' }), 'Driver can’t continue: health or family');
    assert.equal(problemWords({ problem: 'POLICE', problemReason: null }), 'Stopped by police or inspection');
    assert.equal(truckWords({ truckNumber: '112', truckType: 'SEMI', trailerNumber: 'T-14' }), '112 (semi truck) · T-14');
    assert.deepEqual(statusOf('LATER'), ['Unknown status', 'neutral']);
    assert.equal(telHref('+1 (202) 555-0119'), 'tel:+12025550119');
  });
  it('names what changed, never a value, and an event it doesn’t know', () => {
    assert.equal(eventTitle(event({ kind: 'DETAILS_CHANGED', metadata: { fields: ['mcId', 'phone', 'later'] } })), 'Details changed: the MC, the phone');
    assert.equal(eventTitle(event({ kind: 'LATER' })), 'Changed');
  });
  it('says why a driver looks busy', () => {
    const busy = { id: '1', numberLabel: 'LR-0013', name: 'Drew Patel', truckNumber: '233', sameName: false, samePhone: false, sameTruck: true };
    assert.equal(busyWords(busy), 'A Truck 233 is already on LR-0013');
    assert.equal(busyWords({ ...busy, sameName: true }), 'Drew Patel is already on LR-0013');
  });
});
describe('load recovery form', () => {
  it('takes what the API takes', () => {
    for (const over of [{}, { stoppedAt: '60601' }, { stoppedAt: 'coeur d’alene ,id' }, { truckNumber: 'Truck #112' }, { phone: '+1 (202) 555-0119' }, { problem: 'DRIVER', problemReason: 'QUIT' }, { problem: 'ACCIDENT', claimNumber: 'c-0013' }]) assert.deepEqual(formProblems({ ...good, ...over }, true), {});
    assert.deepEqual(formProblems({ ...good, loadNumber: '', stoppedAt: '' }, false), {});
  });
  it('names the field to fix', () => {
    for (const [over, field] of [[{ driverName: 'Sam' }, 'driverName'], [{ truckNumber: '112 red' }, 'truckNumber'], [{ mcId: '' }, 'mcId'], [{ phone: '55501' }, 'phone'], [{ trailerNumber: 'T/14' }, 'trailerNumber'], [{ problem: 'DRIVER' }, 'problemReason'],
      [{ problem: 'ACCIDENT', claimNumber: '13' }, 'claimNumber'], [{ stoppedAt: '1200 O Street, Lincoln, NE' }, 'stoppedAt'], [{ stoppedAt: 'Lincoln' }, 'stoppedAt'], [{ loadNumber: '' }, 'loadNumber'], [{ origin: '6850' }, 'origin'], [{ deliversTo: 'Chicago' }, 'deliversTo'],
      [{ stoppedAt: 'Amarillo, XX' }, 'stoppedAt'], [{ driverName: 'John Smith (cell)' }, 'driverName'], [{ driverName: 'John 2nd' }, 'driverName'], [{ driverName: 'One Two Three Four Five Six' }, 'driverName'], [{ truckNumber: '---' }, 'truckNumber']] as [object, string][])
      assert.deepEqual(Object.keys(formProblems({ ...good, ...over }, true)), [field]);
  });
});
