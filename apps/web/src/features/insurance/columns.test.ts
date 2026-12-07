import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CHARGE_COLUMNS, CLAIM_COLUMNS, matchColumns } from './columns.ts';

/** Each header with the field it was read as ('-' for none). */
const read = (header: string[], columns: [string, RegExp][]) => { const map = matchColumns(header, columns); return header.map((cell, index) => `${cell}=${map.get(index) ?? '-'}`); };

describe('reading a claims tab header (section 50)', () => {
  it('reads a lone Truck column as the driver column, split as "Sam 112"', () => {
    assert.deepEqual(read(['Date', 'Truck', 'Broker', 'Amount'], CLAIM_COLUMNS), ['Date=occurredOn', 'Truck=driver', 'Broker=broker', 'Amount=amountClaimed']);
  });
  it('reads Unit beside Driver as the truck', () => {
    assert.deepEqual(read(['Date', 'Unit', 'Driver', 'Driver paid'], CLAIM_COLUMNS), ['Date=occurredOn', 'Unit=truck', 'Driver=driver', 'Driver paid=driverPaid']);
  });
  it('reads Truck/Driver as the driver column', () => {
    assert.deepEqual(read(['Date', 'Truck/Driver', 'Truck'], CLAIM_COLUMNS), ['Date=occurredOn', 'Truck/Driver=driver', 'Truck=truck']);
  });
  it('reads Insurance as paid only with payment wording', () => {
    assert.deepEqual(read(['Driver', 'Insurance claim #', 'Insurance company', 'Insurance paid'], CLAIM_COLUMNS), ['Driver=driver', 'Insurance claim #=-', 'Insurance company=-', 'Insurance paid=insurancePaid']);
    assert.deepEqual(read(['Driver', 'Insurance'], CLAIM_COLUMNS), ['Driver=driver', 'Insurance=insurancePaid']);
    for (const header of ['Insurance ($)', 'Insurance amount', 'Insurance payout ($)', 'Paid by insurance']) assert.deepEqual(read(['Driver', header], CLAIM_COLUMNS), ['Driver=driver', `${header}=insurancePaid`]);
    for (const header of ['Insurance adjuster', 'Insurance policy', 'Insurance claim no']) assert.deepEqual(read(['Driver', header], CLAIM_COLUMNS), ['Driver=driver', `${header}=-`]);
  });
  it('leaves an owed amount out of who paid', () => {
    assert.deepEqual(read(['Driver', 'Driver charge', 'Deductible'], CLAIM_COLUMNS), ['Driver=driver', 'Driver charge=-', 'Deductible=-']);
  });
});

describe('reading a driver charge list header (section 50)', () => {
  it('reads Reason for deduction as the note, not the amount', () => {
    assert.deepEqual(read(['Driver', 'Reason for deduction', 'Amount', 'Date'], CHARGE_COLUMNS), ['Driver=driver', 'Reason for deduction=note', 'Amount=amount', 'Date=date']);
  });
  it('reads amount words anywhere, with for or what later in the header', () => {
    assert.deepEqual(read(['Driver', 'Amount charged for damage', 'Date'], CHARGE_COLUMNS), ['Driver=driver', 'Amount charged for damage=amount', 'Date=date']);
    assert.deepEqual(read(['Name', 'What was charged'], CHARGE_COLUMNS), ['Name=driver', 'What was charged=amount']);
    assert.deepEqual(read(['Driver charge', 'Driver'], CHARGE_COLUMNS), ['Driver charge=amount', 'Driver=driver']);
  });
  it('reads Charge date as the date', () => {
    assert.deepEqual(read(['Driver', 'Charge date', 'Amount'], CHARGE_COLUMNS), ['Driver=driver', 'Charge date=date', 'Amount=amount']);
  });
  it('reads a lone Truck column as the driver, and Truck/Driver too', () => {
    assert.deepEqual(read(['Truck', 'Amount'], CHARGE_COLUMNS), ['Truck=driver', 'Amount=amount']);
    assert.deepEqual(read(['Truck/Driver', 'Amount'], CHARGE_COLUMNS), ['Truck/Driver=driver', 'Amount=amount']);
    assert.deepEqual(read(['Date', 'Truck', 'Driver', 'Amount'], CHARGE_COLUMNS), ['Date=date', 'Truck=truck', 'Driver=driver', 'Amount=amount']);
  });
});
