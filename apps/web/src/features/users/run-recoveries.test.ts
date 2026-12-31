import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { alsoRuns, CAN_ALSO_RUN, hasRole, recoveryGives, recoveryWords, sentTick, type RecoveryTick } from './run-recoveries.ts';

const LABELS: Record<string, string> = { TEAM_LEAD: 'Team lead', DISPATCHER_MANAGER: 'Dispatch manager', SAFETY_STAFF: 'Safety Manager' }, label = (role: string) => LABELS[role] ?? role;
const taylor = { firstName: 'Taylor', role: 'TEAM_LEAD', status: 'ACTIVE', runs: false, twoStep: false, openRecoveries: 0 }, runs = { ...taylor, runs: true, twoStep: true, openRecoveries: 2 };
const says = (over: Partial<RecoveryTick>) => recoveryWords({ saved: taylor, role: 'TEAM_LEAD', status: 'ACTIVE', on: false, views: false, ...over }, label);
const NAMED = ' Taylor is still named on 2 open recoveries. Another recovery manager, the GM or an administrator can press Become its recovery manager on each.';

describe('Can also run load recoveries, in the staff account window', () => {
  it('is offered to the roles the API takes it for', () => {
    const api = readFileSync(join(import.meta.dirname, '..', '..', '..', '..', 'api', 'src', 'modules', 'users', 'user.entity.ts'), 'utf8');
    assert.deepEqual([...CAN_ALSO_RUN].sort(), [.../LOAD_RECOVERY_READERS = \[(.*)\];/.exec(api)![1].matchAll(/Role\.([A-Z_]+)/g)].map(match => match[1]).sort());
    assert.deepEqual([alsoRuns('TEAM_LEAD', true), alsoRuns('TEAM_LEAD', false), alsoRuns('IT_SPECIALIST', true), alsoRuns('RECOVERY_MANAGER', true)], [true, false, false, false]);
  });
  it('sends the tick only when it was changed here', () => {
    const on = { runsLoadRecoveries: true }, off = { runsLoadRecoveries: false };
    assert.deepEqual([sentTick(on, 'TEAM_LEAD', true), sentTick(off, 'TEAM_LEAD', false), sentTick(off, 'IT_SPECIALIST', true)], [{}, {}, {}]);
    assert.deepEqual([sentTick(off, 'TEAM_LEAD', true), sentTick(on, 'TEAM_LEAD', false), sentTick(on, 'IT_SPECIALIST', true)], [on, off, off]);
    assert.deepEqual([sentTick(null, 'TEAM_LEAD', true), sentTick(null, 'TEAM_LEAD', false)], [on, off]);
  });
  it('lists only what the role doesn’t have already', () => {
    assert.deepEqual([recoveryGives('TEAM_LEAD').length, recoveryGives('DISPATCHER_MANAGER').length, recoveryGives('SAFETY_STAFF').length], [4, 3, 2]);
    assert.ok(!recoveryGives('SAFETY_LEAD').some(line => line.includes('health')));
  });
  it('says nothing until ticked, then what two-step verification asks of them', () => {
    assert.equal(says({}), '');
    assert.equal(says({ on: true }), 'Two-step verification is required for this. After you save, Taylor is asked to sign in again and set it up.');
    assert.equal(says({ on: true, saved: { ...taylor, twoStep: true } }), 'Two-step verification is required for this. Taylor already uses it.');
    assert.equal(says({ on: true, saved: null }), 'Two-step verification is required for this. They set it up when they first sign in.');
    assert.equal(says({ on: true, status: 'INACTIVE' }), 'Two-step verification is required for this. Taylor sets it up at the next sign-in, once the account is active.');
    // Also view says it.
    assert.equal(says({ on: true, views: true }), '');
  });
  it('says what taking it away does, with the recoveries they are still named on', () => {
    assert.equal(says({ saved: runs }), 'When you save, Load recovery shows Taylor only what a team lead sees.' + NAMED);
    assert.equal(says({ saved: { ...runs, openRecoveries: 1 } }), 'When you save, Load recovery shows Taylor only what a team lead sees. Taylor is still named on 1 open recovery. Another recovery manager, the GM or an administrator can press Become its recovery manager on it.');
    assert.equal(says({ saved: { ...runs, role: 'SAFETY_STAFF', openRecoveries: 0 }, role: 'SAFETY_STAFF' }), 'When you save, Load recovery shows Taylor only what a Safety Manager sees.');
    assert.equal(says({ saved: runs, on: true, status: 'INACTIVE' }), 'When you save, Taylor can’t sign in.' + NAMED);
  });
  it('says what another role does to it', () => {
    assert.equal(says({ saved: runs, on: true, role: 'IT_SPECIALIST' }), 'Taylor will no longer run load recoveries.' + NAMED);
    assert.equal(says({ role: 'IT_SPECIALIST' }), '');
    for (const role of ['RECOVERY_MANAGER', 'GENERAL_MANAGER', 'SYSTEM_ADMIN']) assert.equal(says({ saved: runs, on: true, role }), 'Load recovery is included in this role.');
    assert.equal(says({ saved: { ...taylor, role: 'RECOVERY_MANAGER' }, role: 'RECOVERY_MANAGER' }), '');
  });
  it('says the same for a recovery manager by role who loses it', () => {
    const riley = { ...runs, runs: false, role: 'RECOVERY_MANAGER' };
    assert.equal(says({ saved: riley }), 'When you save, Load recovery shows Taylor only what a team lead sees.' + NAMED);
    assert.equal(says({ saved: riley, on: true }), 'Two-step verification is required for this. Taylor already uses it.');
    assert.equal(says({ saved: riley, role: 'IT_SPECIALIST' }), 'Taylor will no longer run load recoveries.' + NAMED);
    assert.equal(says({ saved: riley, role: 'RECOVERY_MANAGER', status: 'INACTIVE' }), 'When you save, Taylor can’t sign in.' + NAMED);
  });
  it('offers Reload for the reason the API gives when the tick is gone', () => {
    const root = join(import.meta.dirname, '..', '..', '..', '..');
    const reason = /'(NO_LONGER_RUNS[A-Z_]*)'/.exec(readFileSync(join(root, 'api', 'src', 'modules', 'users', 'run-recoveries.ts'), 'utf8'))![1];
    assert.ok(readFileSync(join(root, 'web', 'src', 'features', 'load-recovery', 'form.tsx'), 'utf8').includes(`'${reason}'`));
  });
  it('finds them with the Recovery manager filter, and by their own role', () => {
    const lead = { role: 'TEAM_LEAD', runsLoadRecoveries: true };
    assert.deepEqual([hasRole(lead, 'RECOVERY_MANAGER'), hasRole(lead, 'TEAM_LEAD'), hasRole({ role: 'TEAM_LEAD' }, 'RECOVERY_MANAGER'), hasRole(lead, 'SAFETY_STAFF')], [true, true, false, false]);
  });
});
