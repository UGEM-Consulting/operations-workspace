import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requestSeatLines, seatChangeWords, seatLine, seatState, seatWords, type SeatPool } from './seat-count.ts';

const dat = (used: number, seats: number | null, signIns: string[] = []): SeatPool => ({ billing: 'FIXED', seats, used, signIns });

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

describe('what a save does to the seats (section 86, slice 2)', () => {
  const words = (pool: SeatPool | null, change: 'ADD' | 'END', email = 'casey@example.test', account = 'Lakeside DAT') => { const line = seatLine(account, pool, change, email); return line && [line.numbers, line.text, line.warn]; };
  it('uses a free seat, and warns only when none is free', () => {
    assert.deepEqual(words(dat(9, 11), 'ADD'), ['9 of 11 seats used · 2 free', 'Uses 1 of the 2 free seats.', false]);
    assert.deepEqual(words(dat(10, 11), 'ADD'), ['10 of 11 seats used · 1 free', 'Uses the last free seat.', false]);
    const none = 'No free seat. In DAT, remove another user first and record that seat as ended. If the company has more seats now, change the number with Edit in the Accounts register.';
    assert.deepEqual(words(dat(7, 7), 'ADD'), ['7 of 7 seats used · Full', none, true]);
    assert.deepEqual(words(dat(8, 7), 'ADD'), ['8 of 7 seats used · Over by 1', none, true]);
  });
  it('puts an ended seat back in the pool', () => {
    const end = (used: number, seats: number) => words(dat(used, seats, ['casey@example.test']), 'END')?.[1];
    assert.equal(end(7, 7), 'Frees a seat: Lakeside DAT will have 1 free.');
    assert.equal(end(8, 7), 'Frees a seat: Lakeside DAT will be Full.');
    assert.equal(end(9, 7), 'Frees a seat: Lakeside DAT will still be Over by 1.');
  });
  it('changes nothing for a sign-in someone else still uses there, whatever its capitals', () => {
    const already = 'casey@example.test already has a seat on Lakeside DAT. The number of seats used stays the same.';
    assert.equal(words(dat(7, 7, ['casey@example.test']), 'ADD', ' Casey@Example.test ')?.[1], already);
    assert.equal(words(dat(7, 7, ['casey@example.test']), 'ADD', ' Casey@Example.test ')?.[2], false);
    assert.equal(words(dat(7, 7, ['casey@example.test', 'casey@example.test']), 'END')?.[1], 'Another open seat on Lakeside DAT uses casey@example.test. The number of seats used stays the same.');
  });
  it('reminds to ask Truckstop, and asks for a number not recorded', () => {
    const truckstop: SeatPool = { billing: 'PER_SEAT', seats: null, used: 11, signIns: ['casey@example.test'] };
    assert.deepEqual(words(truckstop, 'END'), ['11 used · billed per seat', 'Truckstop bills per seat: ask Truckstop to remove this user.', false]);
    assert.equal(words(truckstop, 'ADD', 'new@example.test')?.[1], 'Truckstop bills per seat: ask Truckstop to add this user.');
    assert.deepEqual(words(dat(3, null), 'ADD'), ['Number of seats not recorded', 'Record the number of seats from the invoice in the Accounts register to see free seats here.', false]);
  });
  it('says nothing without an account’s seats (an older API, an account not recorded), or for a seat already ended', () => {
    assert.equal(words(null, 'ADD'), null);
    assert.equal(words(dat(7, 7), 'END'), null);
  });
});

describe('what a seat request does to the seats', () => {
  const pools = { from: dat(7, 7, ['casey@example.test']), to: dat(5, 7) };
  const lines = (kind: string, left = false, over: Record<string, string | null> = {}, given: Parameters<typeof requestSeatLines>[1] = pools) =>
    requestSeatLines({ kind, account: 'Harbor DAT', seatAccount: 'Lakeside DAT', signInEmail: null, seatSignIn: 'casey@example.test', ...over }, given, left).map(line => [line.account, line.text]);
  const ends = ['Lakeside DAT', 'Frees a seat: Lakeside DAT will have 1 free.'], adds = ['Harbor DAT', 'Uses 1 of the 2 free seats.'];
  it('shows the seat it ends, then the one it adds', () => {
    assert.deepEqual([lines('ADD', false, { signInEmail: 'casey@example.test', seatAccount: null, seatSignIn: null }), lines('END'), lines('MOVE')], [[adds], [ends], [ends, adds]]);
  });
  it('for someone who left, only ending their seat changes anything', () => {
    assert.deepEqual([lines('ADD', true), lines('MOVE', true), lines('END', true)], [[], [], [ends]]);
  });
  it('a move keeps the sign-in unless a new one was asked for', () => {
    const to = dat(5, 7, ['casey@example.test']);
    assert.match(lines('MOVE', false, {}, { from: pools.from, to })[1][1], /already has a seat on Harbor DAT/);
    assert.deepEqual(lines('MOVE', false, { signInEmail: 'new@example.test' }, { from: pools.from, to })[1], adds);
  });
  it('says nothing from an API that sends no seats', () => { assert.deepEqual([lines('MOVE', false, {}, null), lines('MOVE', false, {}, {})], [[], []]); });
});
