import { addBusinessDays, isBusinessDay, removalDueDay, usFederalHolidays } from '../src/modules/it/due';

// Section 67 (decided Dec 9, 2026): IT work is due in business days, Monday to Friday, skipping US federal holidays.
describe('IT due dates', () => {
  it('knows the US federal holidays as observed', () => {
    expect(usFederalHolidays(2026)).toEqual(['2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25']);
    // New Year's Day 2028 is a Saturday: observed on Friday Dec 31, 2027 (listed under 2028's rule).
    expect(usFederalHolidays(2028)[0]).toBe('2027-12-31');
  });
  it('counts business days from the day after, skipping weekends and holidays', () => {
    expect(addBusinessDays('2026-12-09', 3)).toBe('2026-12-14'); // Wednesday → Monday
    expect(addBusinessDays('2026-12-23', 2)).toBe('2026-12-28'); // Christmas Friday skipped
    expect(addBusinessDays('2026-11-25', 1)).toBe('2026-11-27'); // Thanksgiving skipped
    expect(isBusinessDay('2026-12-12')).toBe(false);
    expect(isBusinessDay('2026-07-03')).toBe(false);
    expect(isBusinessDay('2026-12-09')).toBe(true);
    // New Year's Day 2028 is a Saturday, observed Friday Dec 31, 2027: skipped as SQL's holidaysAround skips it.
    expect(isBusinessDay('2027-12-31')).toBe(false);
    expect(addBusinessDays('2027-12-30', 1)).toBe('2028-01-03');
  });
  it('dues a removal on the remove-now day, else its last day, as Reports › IT does', () => {
    const eastern = (at: Date) => at.toISOString().slice(0, 10), asked = new Date('2026-12-08T15:00:00Z');
    expect(removalDueDay({ dueOn: '2026-12-12', removeNowAt: null, createdAt: asked }, eastern)).toBe('2026-12-12');
    expect(removalDueDay({ dueOn: '2026-12-12', removeNowAt: new Date('2026-12-09T15:00:00Z'), createdAt: asked }, eastern)).toBe('2026-12-09');
  });
  it('never dues a removal before the day IT was asked: a last day recorded after it passed is due that day', () => {
    const eastern = (at: Date) => at.toISOString().slice(0, 10);
    // Left on Friday, recorded on Monday: due Monday, not three days overdue the moment it reaches IT.
    expect(removalDueDay({ dueOn: '2026-12-18', removeNowAt: null, createdAt: new Date('2026-12-21T15:00:00Z') }, eastern)).toBe('2026-12-21');
  });
});
