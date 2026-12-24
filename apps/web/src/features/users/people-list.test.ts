import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyPeople, type ListPerson, NEEDS_ATTENTION_HREF, peopleFilters, peopleSaid, peopleShown, someNames } from './people-list.ts';

const until = '2099-01-01T00:00:00.000Z', since = '2026-12-24T10:00:00.000Z';
const who = (firstName: string, more: Partial<ListPerson> = {}): ListPerson => ({ id: firstName, firstName, lastName: 'Example', email: `${firstName.toLowerCase()}@example.test`, role: 'TEAM_LEAD', status: 'ACTIVE', required: false, method: 'EMAIL', lastLoginAt: since, lockedUntil: null, passwords: null, ...more });
const tries = (count: number) => ({ count, since, until, locked: count >= 20 });
const PEOPLE = [who('Zoe'), who('adam', { method: null }), who('Mia', { required: true, method: null, lastLoginAt: null }), who('Noor', { passwords: tries(12) }), who('Omar', { passwords: tries(20), lastLoginAt: '2026-11-01T10:00:00.000Z' }),
  who('Pia', { lockedUntil: until, role: 'SYSTEM_ADMIN' }), who('Bea', { status: 'INACTIVE', method: null, required: true, passwords: tries(20) })];
const list = (query: Record<string, string>, people = PEOPLE) => peopleShown(people, peopleFilters(query, people));
const names = (query: Record<string, string>, people = PEOPLE) => list(query, people).shown.map(person => person.firstName);

test('People opens on Active, who needs attention first: wrong codes, wrong passwords, many tries, two-step not set up, then by name', () => {
  assert.deepEqual(names({}), ['Pia', 'Omar', 'Noor', 'Mia', 'adam', 'Zoe']);
});
test('Needs attention: only the four reasons, never optional two-step that is off, nor an account that is off', () => {
  assert.deepEqual(names({ status: 'NEEDS' }), ['Pia', 'Omar', 'Noor', 'Mia']);
  assert.deepEqual(names({ status: 'NEEDS', sort: 'name' }), ['Mia', 'Noor', 'Omar', 'Pia']);
});
test('someone locked out who also has no two-step yet is there once, for the lock', () => {
  assert.deepEqual(names({ status: 'NEEDS' }, [who('Mia', { required: true, method: null }), who('Omar', { required: true, method: null, passwords: tries(20) })]), ['Omar', 'Mia']);
});
test('a lock that ended after the page was read keeps their place until it is read again', () => {
  assert.deepEqual(names({ status: 'NEEDS' }, [who('Omar', { passwords: tries(20) }), who('Pia', { lockedUntil: '2026-01-01T00:00:00.000Z', passwords: tries(12) })]), ['Pia', 'Omar']);
});
test('by name, and longest since the last sign-in with never signed in first', () => {
  assert.deepEqual(names({ sort: 'name' }), ['adam', 'Mia', 'Noor', 'Omar', 'Pia', 'Zoe']);
  assert.deepEqual(names({ sort: 'signin' }).slice(0, 3), ['Mia', 'Omar', 'adam']);
});
test('search reads names and emails, with the role, and each tab counts what it would show', () => {
  assert.deepEqual(names({ search: 'NOOR@example' }), ['Noor']);
  assert.deepEqual(names({ search: 'zoe ex', role: 'SYSTEM_ADMIN' }), []);
  assert.deepEqual(list({}).counts, { NEEDS: 4, ACTIVE: 6, INACTIVE: 1, ALL: 7 });
  assert.deepEqual(list({ role: 'SYSTEM_ADMIN' }).counts, { NEEDS: 1, ACTIVE: 1, INACTIVE: 0, ALL: 1 });
});
test('an address that isn’t a tab, a sort or a role here opens as usual', () => {
  assert.deepEqual(peopleFilters({ status: 'OFF', sort: 'email', direction: 'desc', role: 'NOBODY', search: ['a', 'b'] }, PEOPLE), { status: 'ACTIVE', search: '', role: 'ALL', sort: 'attention', direction: 'asc' });
  assert.equal(peopleFilters({ search: 'x'.repeat(200) }, PEOPLE).search.length, 100);
  assert.equal(peopleFilters(Object.fromEntries(new URL(NEEDS_ATTENTION_HREF, 'https://example.test').searchParams), PEOPLE).status, 'NEEDS');
});
test('the two-step alert names at most 3 people', () => {
  assert.deepEqual([1, 2, 3, 4, 6].map(count => someNames(['A', 'B', 'C', 'D', 'E', 'F'].slice(0, count).map(name => who(name)))),
    ['A Example', 'A Example and B Example', 'A Example, B Example and C Example', 'A Example, B Example, C Example and 1 more', 'A Example, B Example, C Example and 3 more']);
});
test('an empty list says why, and names All only when it would show someone', () => {
  const says = (query: Record<string, string>, people = PEOPLE) => { const { title, description, filtered } = emptyPeople(peopleFilters(query, people), list(query, people).counts); return [title, description, filtered]; };
  assert.deepEqual(says({ status: 'NEEDS' }, [who('Zoe')]).filter((_, index) => index !== 1), ['Nobody needs attention', false]);
  assert.deepEqual(says({ status: 'INACTIVE' }, [who('Zoe')]).filter((_, index) => index !== 1), ['No inactive accounts', false]);
  assert.deepEqual(says({ status: 'NEEDS', search: 'zoe' }), ['No matching people', 'Try another name, email or role, or choose All.', true]);
  assert.deepEqual(says({ search: 'zz' }), ['No matching people', 'Try another name, email or role.', true]);
});
test('what is read out', () => {
  const said = (query: Record<string, string>, people = PEOPLE) => peopleSaid(people, peopleFilters(query, people));
  assert.deepEqual([said({ status: 'NEEDS' }), said({ status: 'INACTIVE' }), said({ status: 'NEEDS' }, [who('Zoe')]), said({ search: 'zz' })], ['4 people, Needs attention', '1 person, Inactive', 'Nobody needs attention', 'No matching people']);
});
