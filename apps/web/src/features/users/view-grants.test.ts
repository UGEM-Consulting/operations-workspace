import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { andList } from '../../lib/and-list.ts';
import { chosenGrants, departmentName, takenDepartments, viewChoice, viewLabel, type ViewDepartment } from './view-grants.ts';

const off = { on: false, files: false };
describe('view-only departments in the staff account dialog (section 39)', () => {
  it('sends the ticked departments the role doesn’t already include, with files only while the department is ticked', () => {
    const choice = { DISPATCH: { on: true, files: true }, SAFETY: { on: true, files: false }, COMPANY_DOCS: off, LOAD_RECOVERY: off };
    assert.deepEqual(chosenGrants('SAFETY_MANAGER', choice), [{ department: 'DISPATCH', withFiles: true }]);
    assert.deepEqual(chosenGrants('DISPATCHER_MANAGER', choice), [{ department: 'SAFETY', withFiles: false }]);
    assert.deepEqual(chosenGrants('SYSTEM_ADMIN', choice), []);
    assert.deepEqual(chosenGrants('VIEWER', choice), [{ department: 'DISPATCH', withFiles: true }, { department: 'SAFETY', withFiles: false }]);
    assert.deepEqual(chosenGrants('IT_SPECIALIST', { DISPATCH: { on: false, files: true }, SAFETY: off, COMPANY_DOCS: off, LOAD_RECOVERY: off }), []);
  });
  it('reads grants back into the dialog and names them for the table', () => {
    assert.deepEqual(viewChoice([{ department: 'SAFETY', withFiles: true }]), { DISPATCH: off, SAFETY: { on: true, files: true }, COMPANY_DOCS: off, LOAD_RECOVERY: off });
    assert.equal(viewLabel([{ department: 'DISPATCH', withFiles: false }, { department: 'SAFETY', withFiles: true }]), 'Dispatch, Safety');
  });
  it('offers the company documents (section 50) to anyone but the roles that keep them', () => {
    const choice = { DISPATCH: off, SAFETY: off, COMPANY_DOCS: { on: true, files: false }, LOAD_RECOVERY: off };
    assert.deepEqual(chosenGrants('VIEWER', choice), [{ department: 'COMPANY_DOCS', withFiles: false }]);
    assert.deepEqual(chosenGrants('INSURANCE_CLAIMS_MANAGER', choice), []);
    assert.equal(viewLabel([{ department: 'DISPATCH', withFiles: false }, { department: 'COMPANY_DOCS', withFiles: false }]), 'Dispatch, Company documents');
  });
  it('offers Load recovery (section 102 slice 2) only to roles that don’t read it already, without files, and only when the API takes it', () => {
    const choice = { DISPATCH: off, SAFETY: off, COMPANY_DOCS: off, LOAD_RECOVERY: { on: true, files: false } };
    for (const role of ['IT_SPECIALIST', 'INSURANCE_CLAIMS_MANAGER', 'VIEWER']) assert.deepEqual(chosenGrants(role, choice), [{ department: 'LOAD_RECOVERY', withFiles: false }], role);
    for (const role of ['SYSTEM_ADMIN', 'GENERAL_MANAGER', 'RECOVERY_MANAGER', 'DISPATCHER_MANAGER', 'TEAM_LEAD', 'SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF']) assert.deepEqual(chosenGrants(role, choice), [], role);
    assert.deepEqual(viewChoice([{ department: 'LOAD_RECOVERY', withFiles: false }]), choice); assert.equal(departmentName('LOAD_RECOVERY'), 'Load recovery');
    assert.deepEqual(takenDepartments([{}, {}]), ['DISPATCH', 'SAFETY', 'COMPANY_DOCS']);
    assert.deepEqual(takenDepartments([{ viewDepartments: ['DISPATCH', 'SAFETY', 'COMPANY_DOCS', 'LOAD_RECOVERY', 'LATER'] }]), ['DISPATCH', 'SAFETY', 'COMPANY_DOCS', 'LOAD_RECOVERY']);
    assert.equal(departmentName('LATER' as ViewDepartment), 'Another department');
  });
  it('joins what someone can read as a sentence', () => { assert.deepEqual([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map(andList), ['', 'a', 'a and b', 'a, b and c']); });
});
