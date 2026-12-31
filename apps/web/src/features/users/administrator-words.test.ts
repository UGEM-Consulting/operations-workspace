import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { administratorChange, type AccountNext, type AccountNow } from './administrator-words.ts';

const sam: AccountNow = { id: '1', firstName: 'Sam', lastName: 'Reed', email: 'sam.reed@example.test', role: 'SYSTEM_ADMIN', status: 'ACTIVE', emergency: false };
const label = (role: string) => ({ SYSTEM_ADMIN: 'System administrator', DISPATCHER_MANAGER: 'Dispatch manager' })[role] ?? role;
const change = (next: Partial<AccountNext>, now: AccountNow | null = sam, yours = false) => administratorChange(now, { firstName: 'Sam', lastName: 'Reed', email: 'sam.reed@example.test', role: 'SYSTEM_ADMIN', status: 'ACTIVE', ...next }, yours, label);

describe('the dialog before an administrator changes', () => {
  it('asks nothing for a name, an email typed the same, or someone who is no administrator', () => {
    assert.equal(change({ firstName: 'Samuel', email: ' Sam.Reed@example.test ', emergency: false }), null);
    assert.equal(change({ role: 'IT_SPECIALIST' }, { ...sam, role: 'DISPATCHER_MANAGER' }), null);
    assert.equal(change({ role: 'IT_SPECIALIST' }, null), null);
  });
  it('says who is added', () => {
    assert.deepEqual(change({ firstName: 'Drew', lastName: 'Palmer ', email: 'Drew.Palmer@example.test' }, null), { title: 'Add Drew Palmer as an administrator?', description: 'Administrators can change every account and setting.',
      lines: ['New account: drew.palmer@example.test', 'Role: System administrator'], action: 'Add administrator', busy: 'Adding…', leaves: false, joins: false, refused: 'Drew Palmer wasn’t added.' });
  });
  it('lists every change, with who takes over their open records', () => {
    assert.deepEqual(change({ role: 'DISPATCHER_MANAGER', email: 's.reed@example.test', status: 'INACTIVE', handOver: 'Casey Nguyen' }), { title: 'Change Sam Reed’s administrator account?', description: 'Sam is signed out everywhere.',
      lines: ['Role: from System administrator to Dispatch manager', 'Status: from Active to Inactive', 'Email: from sam.reed@example.test to s.reed@example.test', 'Open records go to Casey Nguyen'],
      action: 'Save changes', busy: 'Saving…', leaves: true, joins: false, refused: 'Nothing was changed for Sam Reed.' });
  });
  it('lists what else the same button saves', () => {
    assert.deepEqual(change({ role: 'TEAM_LEAD', firstName: 'Samuel', record: 'Riley Stone', views: 'Safety, Company documents', runs: true })!.lines,
      ['Role: from System administrator to TEAM_LEAD', 'Name: from Sam Reed to Samuel Reed', 'Dispatcher record: Riley Stone', 'Can also view: Safety, Company documents', 'Can also run load recoveries']);
  });
  it('knows who stops getting the administrators’ message', () => {
    const leaves = (next: Partial<AccountNext>, now = sam) => change(next, now)!.leaves;
    assert.deepEqual([leaves({ role: 'DISPATCHER_MANAGER' }), leaves({ status: 'INACTIVE' }), leaves({ emergency: true }), leaves({ email: 's.reed@example.test' }), leaves({}, { ...sam, role: 'DISPATCHER_MANAGER' }), leaves({ status: 'INACTIVE' }, { ...sam, emergency: true })],
      [true, true, true, false, false, false]);
    assert.deepEqual([change({}, { ...sam, role: 'DISPATCHER_MANAGER' })!.joins, change({ emergency: false }, { ...sam, emergency: true })!.joins, change({ email: 's.reed@example.test' })!.joins], [true, true, false]);
  });
  it('says who becomes one, and your own email', () => {
    assert.deepEqual([change({}, { ...sam, role: 'DISPATCHER_MANAGER' })!].map(({ title, description, action }) => [title, description, action]),
      [['Make Sam Reed an administrator?', 'Administrators can change every account and setting. Sam is signed out everywhere.', 'Make administrator']]);
    const own = change({ email: 's.reed@example.test' }, sam, true)!;
    assert.deepEqual([own.title, own.description, own.refused], ['Change your own administrator account?', 'You are signed out everywhere.', 'Nothing was changed.']);
  });
  it('knows the emergency mark signs nobody out, and ends with the role', () => {
    assert.deepEqual([change({ emergency: true })!.lines, change({ emergency: true })!.description], [['Becomes the emergency administrator'], undefined]);
    assert.deepEqual(change({ role: 'DISPATCHER_MANAGER' }, { ...sam, emergency: true })!.lines.at(-1), 'No longer the emergency administrator');
    assert.equal(change({ status: 'ACTIVE' }, { ...sam, status: 'INACTIVE' })!.description, undefined);
  });
});
