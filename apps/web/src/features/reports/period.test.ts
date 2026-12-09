import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bucketLabel, compareWords, periodQuery, rangeLabel, readPeriod, reportsHref } from './period.ts';

// Section 62: the period in the address, US Eastern days.
describe('Reports periods', () => {
  const today = '2026-12-08';
  it('opens on This quarter, compared with the same days of the quarter before', () => {
    const p = readPeriod({}, today);
    assert.deepEqual([p.preset, p.from, p.to, p.compareFrom, p.compareTo], ['quarter', '2026-10-01', '2026-12-08', '2026-07-01', '2026-09-08']);
    assert.equal(periodQuery(p), 'from=2026-10-01&to=2026-12-08&compareFrom=2026-07-01&compareTo=2026-09-08');
    assert.equal(compareWords(p), 'the same days of the quarter before');
  });
  it('compares a month and a year with the same days before, kept inside the shorter month', () => {
    const month = readPeriod({ period: 'month' }, '2026-03-31');
    assert.deepEqual([month.from, month.compareFrom, month.compareTo], ['2026-03-01', '2026-02-01', '2026-02-28']);
    const year = readPeriod({ period: 'year' }, today);
    assert.deepEqual([year.from, year.compareFrom, year.compareTo], ['2026-01-01', '2025-01-01', '2025-12-08']);
  });
  it('takes custom dates with the days just before, a year earlier or nothing, and never a future day', () => {
    const before = readPeriod({ period: 'custom', from: '2026-09-01', to: '2026-11-30' }, today);
    assert.deepEqual([before.compareFrom, before.compareTo], ['2026-06-02', '2026-08-31']);
    assert.equal(compareWords(before), 'the 91 days before');
    const year = readPeriod({ period: 'custom', from: '2026-09-01', to: '2026-11-30', compare: 'year' }, today);
    assert.deepEqual([year.compareFrom, year.compareTo], ['2025-09-01', '2025-11-30']);
    const none = readPeriod({ period: 'custom', from: '2026-09-01', to: '2027-01-30', compare: 'none' }, today);
    assert.deepEqual([none.to, none.compareFrom], [today, null]);
    assert.equal(readPeriod({ period: 'custom', from: 'nonsense', to: '2026-11-30' }, today).preset, 'quarter');
    assert.equal(readPeriod({ period: 'custom', from: '2026-02-01', to: '2026-02-31' }, today).preset, 'quarter');
    // Longer than 3 years, or before 2020: This quarter. Early 2020 compares with days in 2019, which the API takes.
    assert.equal(readPeriod({ period: 'custom', from: '2021-01-01', to: '2026-11-30' }, today).preset, 'quarter');
    assert.equal(readPeriod({ period: 'custom', from: '2019-06-01', to: '2019-12-31' }, today).preset, 'quarter');
    assert.equal(readPeriod({ period: 'custom', from: '2020-01-01', to: '2020-03-31' }, today).compareFrom, '2019-10-02');
    // Three years from early 2020 compared with the days before would start in 2017's first days or earlier: no comparison.
    assert.equal(readPeriod({ period: 'custom', from: '2020-01-01', to: '2022-12-31' }, today).compareFrom, null);
    assert.equal(reportsHref('it', none), '/reports?tab=it&period=custom&from=2026-09-01&to=2026-12-08&compare=none');
  });
  it('words dates and the first week from the period’s first day', () => {
    assert.equal(rangeLabel('2026-10-01', '2026-12-08'), 'Oct 1 – Dec 8, 2026');
    assert.equal(rangeLabel('2025-12-01', '2026-01-31'), 'Dec 1, 2025 – Jan 31, 2026');
    assert.equal(bucketLabel('2026-09-28', 'week', '2026-10-01'), 'Oct 1');
    assert.equal(bucketLabel('2026-10-05', 'week', '2026-10-01'), 'Oct 5');
    assert.equal(bucketLabel('2026-10-01', 'month'), 'Oct');
  });
});
