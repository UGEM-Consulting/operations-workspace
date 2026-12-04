import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chargeDecisions, claimKinds, claimStatuses } from './types.ts';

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
