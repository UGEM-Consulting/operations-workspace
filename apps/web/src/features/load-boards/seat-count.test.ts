import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { seatChangeWords, seatState, seatWords } from './seat-count.ts';

describe('seat numbers (section 86)', () => {
  it('says Full, free or over, and never "paid"', () => {
    assert.deepEqual(seatState({ used: 7, seats: 7 }), { label: 'Full', tone: 'neutral' });
    assert.deepEqual(seatState({ used: 9, seats: 11 }), { label: '2 free', tone: 'info' });
    assert.deepEqual(seatState({ used: 12, seats: 11 }), { label: 'Over by 1', tone: 'danger' });
    assert.deepEqual(seatState({ used: 0, seats: 0 }), { label: 'Full', tone: 'neutral' });
    assert.equal(seatWords({ used: 3, seats: 2 }), '3 of 2 seats used · Over by 1');
  });
  it('words each change, a cleared number apart from one saved without numbers', () => {
    assert.equal(seatChangeWords({ known: true, from: 7, to: 8 }), 'Seats 7 → 8');
    assert.equal(seatChangeWords({ known: true, from: null, to: 7 }), 'Seats set to 7');
    assert.equal(seatChangeWords({ known: true, from: 7, to: null }), 'Number of seats cleared');
    assert.equal(seatChangeWords({ known: false, from: null, to: null }), 'Number of seats changed');
  });
});
