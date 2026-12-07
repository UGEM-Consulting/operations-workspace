import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chargeDecisions, claimKinds, claimStatuses, readAmount } from './types.ts';

describe('readAmount', () => {
  it('reads dollars, and an empty field as no amount', () => {
    assert.equal(readAmount(' $1,200.50 '), 1200.5);
    assert.equal(readAmount('750'), 750);
    assert.equal(readAmount(''), null);
    assert.equal(readAmount('  '), null);
  });
  it('marks what isn’t a number, instead of sending it as no amount', () => {
    assert.ok(Number.isNaN(readAmount('12k')));
    assert.ok(Number.isNaN(readAmount('-5')));
    assert.ok(Number.isNaN(readAmount('1e5')));
  });
});

describe('claim labels (section 50)', () => {
  it('show a neutral, readable label for a value a newer API sends', () => {
    assert.deepEqual(claimStatuses.OPEN, ['Open', 'info']);
    assert.deepEqual((claimStatuses as Record<string, unknown>).REOPENED_BY_INSURER, ['Reopened by insurer', 'neutral']);
    assert.equal((claimKinds as Record<string, string>).BOBTAIL, 'Bobtail');
    assert.equal((chargeDecisions as Record<string, string>).PAYMENT_PLAN, 'Payment plan');
  });
  it('still list only the known values', () => {
    assert.deepEqual(Object.keys(claimStatuses), ['OPEN', 'FILED', 'SETTLED', 'CLOSED', 'DISMISSED']);
  });
});
