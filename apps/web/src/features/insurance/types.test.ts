import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chargeDecisions, chargeWords, claimEvidence, evidenceNames, claimKinds, claimStatuses, expiryWords, policiesForClaim, readAmount, videoLength, type PolicyKind } from './types.ts';

describe('policiesForClaim', () => {
  const policy = (id: string, kind: PolicyKind, mcId = 'mc1') => ({ id, kind, mcId });
  const all = [policy('cargo', 'CARGO'), policy('auto', 'AUTO_LIABILITY'), policy('pd', 'PHYSICAL_DAMAGE'), policy('gl', 'GENERAL_LIABILITY'), policy('other', 'OTHER'), policy('cargo2', 'CARGO', 'mc2')];
  const ids = (list: { id: string }[]) => list.map(item => item.id);
  it('offers the MC’s policies of the kind that fits the claim, and Other ones', () => {
    assert.deepEqual(ids(policiesForClaim(all, 'CARGO', 'mc1')), ['cargo', 'other']);
    assert.deepEqual(ids(policiesForClaim(all, 'AUTO_LIABILITY', 'mc1')), ['auto', 'other']);
    assert.deepEqual(ids(policiesForClaim(all, 'OWN_EQUIPMENT', 'mc1')), ['pd', 'other']);
  });
  it('offers every MC’s while none is chosen, and every kind for a claim kind it doesn’t know', () => {
    assert.deepEqual(ids(policiesForClaim(all, 'CARGO', '')), ['cargo', 'other', 'cargo2']);
    assert.deepEqual(ids(policiesForClaim(all, 'BOBTAIL', 'mc1')), ['cargo', 'auto', 'pd', 'gl', 'other']);
  });
  it('always keeps the policy already on the claim', () => {
    assert.deepEqual(ids(policiesForClaim(all, 'CARGO', 'mc1', 'gl')), ['cargo', 'gl', 'other']);
  });
});

describe('videoLength', () => {
  it('drops part seconds, as the player does', () => {
    assert.equal(videoLength(42.7), '0:42');
    assert.equal(videoLength(59.6), '0:59');
    assert.equal(videoLength(725), '12:05');
  });
});

describe('expiryWords', () => {
  it('says how soon within two weeks', () => {
    assert.equal(expiryWords('2026-12-08', '2026-12-08'), 'Expires today');
    assert.equal(expiryWords('2026-12-09', '2026-12-08'), 'Expires tomorrow');
    assert.equal(expiryWords('2026-12-10', '2026-12-08'), 'Expires in 2 days');
  });
  it('names the day further out, once it passed, and without today', () => {
    assert.equal(expiryWords('2027-01-05', '2026-12-08'), 'Expires Jan 5');
    assert.equal(expiryWords('2026-12-01', '2026-12-08'), 'Expired Dec 1');
    assert.equal(expiryWords('2026-12-10'), 'Expires Dec 10');
  });
});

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
    assert.deepEqual(Object.keys(claimStatuses), ['OPEN', 'FILED', 'SETTLED', 'CLOSED', 'DISMISSED', 'DENIED', 'IN_SUIT', 'RECOVERING', 'REOPENED']);
  });
});

describe('claimEvidence and chargeWords', () => {
  it('names every item each kind needs', () => {
    for (const items of Object.values(claimEvidence)) for (const item of items) assert.ok(item in evidenceNames, item);
  });
  it('words the driver charge for a phone card', () => {
    assert.equal(chargeWords({ chargeDecision: 'CHARGE', chargeAmount: 500 }), 'charged $500');
    assert.equal(chargeWords({ chargeDecision: 'UNDECIDED', chargeAmount: null }), 'charge not decided');
    assert.equal(chargeWords({ chargeDecision: 'NO_CHARGE', chargeAmount: null }), 'not charged');
  });
});
