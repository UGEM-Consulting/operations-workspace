import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lockOf, lockRows, lockedPeople, nextEnd, unlockLabel, type LockPerson } from './lock-words.ts';

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 22, 15, minutes)).toISOString();
const person = (firstName: string, lockedUntil: string | null, passwords?: [number, number]): LockPerson => ({ id: firstName, firstName, lastName: 'Example', lockedUntil,
  passwords: passwords ? { count: passwords[0], since: at(passwords[1] - 15), until: at(passwords[1]), locked: passwords[0] >= 20 } : null });
const casey = person('Casey', at(42), [14, 30]), lee = person('Lee', null, [20, 51]), avery = person('Avery', null, [12, 35]), riley = person('Riley', null);

describe('locks on Security (section 92 slice 3)', () => {
  it('puts the most serious first and leaves out who has none', () => {
    assert.deepEqual(lockedPeople([riley, avery, lee, casey]).map(item => item.firstName), ['Casey', 'Lee', 'Avery']);
  });
  it('names the button for what it does', () => {
    assert.deepEqual([lockOf(casey, 0), lockOf(lee, 0), lockOf(avery, 0)].map(lock => unlockLabel(lock!.kind)), ['Unlock', 'Unlock', 'Clear wrong passwords']);
  });
  it('gives one lock for each person, wrong passwords beside wrong codes', () => {
    assert.deepEqual(lockOf(casey, 0), { kind: 'codes', until: at(42), ended: false, passwords: casey.passwords });
    assert.equal(lockOf(lee, 0)?.kind, 'passwords');
    assert.equal(lockOf(avery, 0)?.kind, 'many');
    assert.equal(lockOf(riley, 0), null);
    // An older API sends no passwords at all.
    assert.equal(lockOf({ id: 'a', firstName: 'A', lastName: 'B', lockedUntil: null }, 0), null);
  });
  it('keeps a lock that has ended in its place, as ended', () => {
    const now = Date.parse(at(42));
    assert.deepEqual(lockOf(casey, now), { kind: 'codes', until: at(42), ended: true, passwords: null });
    assert.equal(lockOf(avery, now)?.ended, true);
    assert.equal(lockOf(lee, now)?.ended, false);
    // Wrong passwords that outlast the lock after wrong codes can still be unlocked.
    // The wrong codes stay with them.
    const both = person('Sam', at(10), [20, 20]);
    assert.deepEqual(lockOf(both, Date.parse(at(15))), { kind: 'passwords', until: at(20), ended: false, passwords: both.passwords, codesToo: true });
    // Once those have ended too, the wrong codes are what is left.
    assert.deepEqual(lockOf(both, Date.parse(at(20))), { kind: 'codes', until: at(10), ended: true, passwords: null });
    assert.equal(lockOf(lee, now)?.codesToo, undefined);
  });
  it('waits for the next end, and for nothing after the last', () => {
    assert.equal(nextEnd([casey, lee], 0), Date.parse(at(30)));
    assert.equal(nextEnd([casey, lee], Date.parse(at(30))), Date.parse(at(42)));
    assert.equal(nextEnd([casey, lee], Date.parse(at(51))), null);
  });
  it('shows locks on the home page, not 10 to 19 wrong passwords, and keeps passwords out of the plan’s keys', () => {
    assert.deepEqual(lockRows([avery, lee, casey]).map(row => [row.key, row.title]), [['lock-Casey', 'Locked out after wrong codes: Casey Example'], ['passwords-Lee', 'Locked out after wrong passwords: Lee Example']]);
  });
});
