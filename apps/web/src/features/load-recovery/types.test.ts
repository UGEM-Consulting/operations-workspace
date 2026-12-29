import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { telHref } from '../../lib/phone.ts';
import { agreedProblems, askedProblems, brokerWhy, busyWords, carrierProblems, continueProblems, deliveredProblems, deliveredWords, dueWords, eventDetail, eventTitle, formProblems, isAmount, isMiles, milesWords, money, notDeliveredProblems, phoneTruckProblems, priceMilesProblems, problemWords, sameTruck, statusOf, stopProblems, tickProblems, truckWords, type RecoveryEvent } from './types.ts';

const good = { driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', mcId: 'mc', dispatcherId: '', phone: '', trailerNumber: '', problem: 'TRUCK', problemReason: '', claimNumber: '', stoppedAt: 'Lincoln, NE', loadNumber: '448812', origin: '', deliversTo: '' };
const event = (over: Partial<RecoveryEvent>): RecoveryEvent => ({ id: '1', kind: 'NOTE', body: null, shared: false, metadata: {}, by: 'Riley Stone', createdAt: '2026-12-28T10:00:00Z', clearedAt: null, clearedBy: null, clearReason: null, clearable: false, ...over });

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
  it('tells what was asked, given and how it ended, and no name once it was removed', () => {
    const jo = { driver: 'Jo Kim', safety: 'Morgan Hale' };
    assert.equal(eventTitle(event({ ...jo, kind: 'DRIVER_ASKED', metadata: { answer: 'YES', wantsCents: 300000, emptyMiles: 80 } })), 'Jo Kim wants $3,000.00');
    assert.equal(eventDetail(event({ ...jo, kind: 'DRIVER_ASKED', metadata: { answer: 'YES', emptyMiles: 1 } })), '1 empty mile');
    assert.equal(eventTitle(event({ kind: 'ANSWER_CHANGED', driver: null, metadata: { answer: 'NO' } })), 'Answer changed: A former driver said no');
    const edited = (fields: string[]) => eventTitle(event({ ...jo, kind: 'ANSWER_CHANGED', metadata: { answer: 'YES', wantsCents: 300000, fields } }));
    assert.equal(edited(['wantsCents']), 'Answer changed: Jo Kim wants $3,000.00'); assert.equal(edited(['phone']), 'Jo Kim’s details changed: the phone');
    assert.equal(edited(['driverName', 'answer']), 'Answer changed: Jo Kim wants $3,000.00. Also changed: the driver’s name');
    const given = event({ ...jo, kind: 'LOAD_GIVEN', metadata: { agreedCents: 300000, truckNumber: '207', safetyOk: true } });
    assert.equal(eventTitle(given), 'Load given to Jo Kim, $3,000.00'); assert.equal(eventDetail(given), 'Morgan Hale said Jo can drive Truck 207');
    assert.equal(eventTitle(event({ ...jo, kind: 'DRIVER_CHANGED', metadata: { fields: ['agreedCents', 'expectedAt'], agreedCents: 320000 } })), 'Recovery driver changed: the pay, when they’re expected. The pay is now $3,200.00');
    assert.equal(eventTitle(event({ kind: 'PRICE_MILES_CHANGED', metadata: { fields: ['priceCents', 'milesDriven'] } })), 'Price and miles changed: the price, the miles driven');
    const now = new Date('2026-12-28T12:00:00Z'), row = { status: 'AMOUNTS' as const, deliveredAt: '2026-12-27T07:20', late: true };
    assert.equal(deliveredWords(row, now)?.replace(/\s/g, ' '), 'Delivered late, Dec 27, 7:20 AM'); assert.equal(deliveredWords({ ...row, deliveredAt: null }), 'Not delivered'); assert.equal(deliveredWords({ ...row, status: 'ON_THE_WAY' }), null);
    assert.equal(money(176468), '$1,764.68'); assert.equal(money(null), null); assert.equal(milesWords(1), '1 mile'); assert.equal(milesWords(1137), '1,137 miles');
  });
  it('tells a second stop, a carrier, the first driver going on and a load put back', () => {
    const jo = { driver: 'Jo Kim', safety: 'Morgan Hale' }, title = (kind: string, metadata: Record<string, unknown> = {}, driver = 'Jo Kim') => eventTitle(event({ ...jo, driver, kind, metadata }));
    const stopped = { problem: 'DRIVER', miles: 200, payCents: 120000 };
    assert.equal(title('DRIVER_STOPPED', stopped), 'Jo Kim stopped too: driver can’t continue'); assert.equal(eventDetail(event({ ...jo, kind: 'DRIVER_STOPPED', metadata: stopped })), '200 miles, $1,200.00');
    for (const [fields, words] of [[['stoppedAt'], 'where the first driver stopped'], [['lastStoppedAt'], 'where the last driver stopped']] as const) assert.equal(title('PRICE_MILES_CHANGED', { fields }), `Price and miles changed: ${words}`);
    assert.equal(title('DRIVER_DID_NOT_GO'), 'Jo Kim didn’t go'); assert.equal(title('CARRIER_GIVEN', { agreedCents: 160000 }, 'Granite Haul'), 'The broker gave the load to Granite Haul, $1,600.00');
    assert.equal(eventDetail(event({ kind: 'CARRIER_GIVEN' })), 'Riley Stone ticked that it isn’t one of our drivers or MCs');
    assert.equal(title('CARRIER_CHANGED', { fields: ['agreedCents', 'expectedAt'], agreedCents: 170000 }), 'Carrier changed: its price, when it’s expected. The price is now $1,700.00');
    assert.equal(title('FIRST_CONTINUES', {}, 'Sam Rivera'), 'Sam Rivera is driving again'); assert.equal(title('DRIVER_CHANGED', { first: true, fields: ['expectedAt'] }, 'Sam Rivera'), 'Details of Sam Rivera driving again changed: when they’re expected');
    assert.equal(eventDetail(event({ kind: 'FIRST_STOPPED_AGAIN', metadata: { miles: 700 } })), '700 miles in all'); assert.equal(title('PUT_BACK', { to: 'ON_THE_WAY' }), 'Put back to On the way');
  });
  it('says why the broker is asked: another truck, another MC, or after a carrier', () => {
    const last = { id: '1', name: 'Jo Kim', carrier: false, truckNumber: '207', truckType: 'SEMI', mcId: 'a', mc: 'Lakeside Carriers' };
    assert.equal(brokerWhy('Max', last, { mcId: 'a', mc: 'Lakeside Carriers' }, false), null); assert.equal(brokerWhy('Max', last, { mcId: 'a', mc: 'Lakeside Carriers' }, true), 'Max drives another truck.');
    assert.equal(brokerWhy('Max', last, { mcId: 'b', mc: 'Northwind Freight' }, true), 'Max drives for Northwind Freight, not Lakeside Carriers, and with another truck.');
    assert.equal(brokerWhy('Max', { ...last, carrier: true, name: 'Granite Haul', mcId: null, mc: null }, { mcId: 'a', mc: 'Lakeside Carriers' }, true), 'Granite Haul had the load before Max.');
  });
  it('says why a driver looks busy', () => {
    const busy = { id: '1', numberLabel: 'LR-0013', name: 'Drew Patel', truckNumber: '233', sameName: false, samePhone: false, sameTruck: true };
    assert.equal(busyWords(busy), 'A Truck 233 is already on LR-0013');
    assert.equal(busyWords({ ...busy, sameName: true }), 'Drew Patel is already on LR-0013');
  });
});
describe('load recovery dialogs', () => {
  it('reads dollars and miles as the API does', () => {
    for (const value of ['5000', '$5,000.00', '4.28', '$ 4.5', '0']) assert.equal(isAmount(value), true, value);
    for (const value of ['', '5,00', '1,00,000', '-5', '5k', '1.234']) assert.equal(isAmount(value), false, value);
    assert.equal(isAmount('0', 0), false); assert.equal(isMiles('1,137'), true); assert.equal(isMiles('501', 500), false); assert.equal(isMiles('80.5'), false); assert.equal(isMiles('0', 9999, 1), false);
  });
  // The same table as the API's load-recovery-forms.spec.ts, so the two can't drift apart.
  it('takes and refuses what the API does', () => {
    const { forms } = JSON.parse(readFileSync(new URL('../../../../../docs/load-recovery/form-values.json', import.meta.url), 'utf8')) as { forms: Record<string, { good: Record<string, string>; fields: Record<string, { takes: string[]; refuses: string[] }> }> };
    const blank = { phone: '', trailerNumber: '', problemReason: '', claimNumber: '', origin: '', deliversTo: '', price: '', wholeMiles: '', milesDriven: '', place: '', emptyMiles: '', emptyRate: '', pay: '' };
    const checks: Record<string, (value: Record<string, string>) => Record<string, string>> = { new: value => formProblems(value, true), priceMiles: value => priceMilesProblems(value, false), asked: askedProblems, agreed: agreedProblems,
      change: value => ({ ...phoneTruckProblems(value), ...agreedProblems(value) }), delivered: value => deliveredProblems(value), notDelivered: value => notDeliveredProblems(value, 'Jo', 500),
      stopped: value => stopProblems(value, 'Jo', 0, 499, true), stoppedAgain: value => stopProblems(value, 'Sam', 500, 999, false), continues: value => continueProblems(value, null), carrier: value => carrierProblems(value, true) };
    assert.deepEqual(Object.keys(forms), Object.keys(checks));
    for (const [name, { good, fields }] of Object.entries(forms)) for (const [field, { takes, refuses }] of Object.entries(fields)) {
      const wrong = (value: string) => Object.keys(checks[name]({ ...blank, ...good, [field]: value }));
      for (const value of takes) assert.deepEqual(wrong(value), [], `${name} ${field} ${value}`);
      for (const value of refuses) assert.deepEqual(wrong(value), [field], `${name} ${field} ${value}`);
    }
  });
  it('knows one truck however it is typed, a time that hasn’t come, and what nobody is asked', () => {
    for (const [one, other, same] of [['#A7', 'a7', true], ['Truck 207', '207', true], ['207', '208', false], ['', '207', false]] as const) assert.equal(sameTruck(one, other), same);
    assert.match(deliveredProblems({ deliveredAt: '2027-01-02T09:00' }, new Date('2026-12-29T12:00:00Z')).deliveredAt, /hasn’t come yet/);
    assert.deepEqual(notDeliveredProblems({ reason: 'Lost', miles: '', pay: '' }, null, 0), {}); assert.equal(notDeliveredProblems({ reason: 'Lost', miles: '501', pay: '1' }, 'Jo', 500).miles, 'Type the miles Jo drove with the load, up to 500 miles.');
  });
  it('names each field to fix', () => {
    const trip = { price: '5000', wholeMiles: '1000', milesDriven: '500', stoppedAt: 'Lincoln, NE', origin: '', deliversTo: '' }, empty = { ...trip, price: '', wholeMiles: '', milesDriven: '' };
    assert.deepEqual(priceMilesProblems(trip, true), {}); assert.deepEqual(priceMilesProblems(empty, false), {}); assert.deepEqual(Object.keys(priceMilesProblems(empty, true)), ['price', 'wholeMiles', 'milesDriven']);
    assert.equal(priceMilesProblems({ ...trip, milesDriven: '1,000' }, false).milesDriven, 'The miles driven must be fewer than the whole trip.');
    assert.equal(priceMilesProblems({ ...trip, milesDriven: '800' }, true, 200, 'Sam').milesDriven, 'The miles driven must be fewer than the whole trip. Count the 200 miles driven after Sam too.');
    assert.deepEqual(Object.keys(priceMilesProblems({ ...trip, lastStoppedAt: 'Ames' }, true)), ['lastStoppedAt']);
    const jo = { driverName: 'Jo Kim', truckNumber: '#207', mcId: 'mc', phone: '(202) 555-0127', place: '', emptyMiles: '', pay: '' };
    assert.deepEqual(askedProblems(jo), {});
    for (const [over, field] of [[{ phone: '' }, 'phone'], [{ place: 'Omaha' }, 'place'], [{ pay: 'cash' }, 'pay'], [{ emptyMiles: '80.5' }, 'emptyMiles'], [{ driverName: 'Jo' }, 'driverName'], [{ mcId: '' }, 'mcId'], [{ truckNumber: '' }, 'truckNumber']] as [object, string][]) assert.deepEqual(Object.keys(askedProblems({ ...jo, ...over })), [field]);
    const pay = { pay: '$3,000.00', expectedAt: '2026-12-29T07:00', emptyMiles: '', emptyRate: '' };
    assert.deepEqual(agreedProblems(pay), {}); assert.deepEqual(Object.keys(agreedProblems({ ...pay, emptyMiles: '80' })), ['emptyRate']); assert.deepEqual(agreedProblems({ ...pay, emptyMiles: '80', emptyRate: '0' }), {});
    const ticks = { safetyUserId: 'morgan', safetyOk: 'on', hoursOk: 'on' };
    assert.deepEqual(tickProblems(ticks, 'Jo', false), {}); assert.deepEqual(Object.keys(tickProblems(ticks, 'Jo', true)), ['brokerOk']); assert.deepEqual(tickProblems({ ...ticks, ownersTruck: 'on' }, 'Jo', false), { ownerOk: 'Ask the owner, then tick this.' });
    assert.deepEqual(Object.values(tickProblems({}, 'Jo', false)), ['Choose who in Safety you asked.', 'Ask Safety if Jo can drive this truck, then tick this.', 'Ask Jo about driving hours, then tick this.']);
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
