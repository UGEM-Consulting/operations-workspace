import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { itNotAsked, lastWorked, nothingToRestore, recordChangeItems } from './left-record.ts';

const period = (mc: string | null) => ({ id: 'p', mcId: mc ? 'm' : null, mc, teamId: null, team: null, startedAt: '2024-03-04T12:00:00.000Z', endedAt: '2025-06-30T12:00:00.000Z' });
describe('the page of someone who left', () => {
  it('says where they last worked, from the newest period', () => {
    assert.equal(lastWorked({ jobTitle: { id: 't', name: 'Senior dispatcher' }, history: [period('Lakeside Carriers'), period('Northwind Freight')] as never }), 'Senior dispatcher at Lakeside Carriers');
    assert.equal(lastWorked({ jobTitle: null, history: [period('Ozon')] as never }), 'Dispatcher at Ozon');
    // No MC recorded: never "No MC yet" for someone who left.
    assert.equal(lastWorked({ jobTitle: null, history: [period(null)] as never }), 'Dispatcher');
    assert.equal(lastWorked({ jobTitle: null, history: [] }), 'Dispatcher');
  });
  it('tells IT access apart when nothing was recorded', () => {
    assert.match(itNotAsked(true), /Ask only if their accounts might still be open/);
    assert.match(itNotAsked(false), /nothing for IT to close/);
  });
});
describe('Undo leaving with no step to restore', () => {
  it('never says nothing was removed while an account at another company is closed', () => {
    for (const open of [true, false]) for (const closed of [1, 2]) {
      const { title, text } = nothingToRestore(open, closed);
      assert.doesNotMatch(`${title} ${text}`, /hadn’t removed anything|nothing to restore|Nothing/);
      assert.match(`${title} ${text}`, /no restore checklist/);
      assert.match(text, closed === 1 ? /another company/ : /other companies/);
    }
  });
  it('nor while a number there is off in part (section 95)', () => {
    for (const open of [true, false]) for (const closed of [0, 1]) assert.match(nothingToRestore(open, closed, 1).text, /only what is named above\. IT gets no restore checklist/);
  });
  it('says so when IT really did nothing that needs restoring', () => {
    assert.match(nothingToRestore(true, 0).text, /hadn’t removed anything yet/);
    assert.equal(nothingToRestore(false, 0).title, 'Nothing for IT to restore');
  });
});
describe('changes to the record in History', () => {
  const change = (event: string, metadata: object) => ({ id: event, event, createdAt: '2026-11-20T15:00:00.000Z', by: 'Avery Quinn', metadata });
  it('names the file details were added from and what was added, never values', () => {
    const [item] = recordChangeItems([change('EXISTING_UPDATED', { fields: ['lastDay', 'leftReason', 'ringCentralNumber', 'otherNames'], from: 'file', source: 'lakeside-history-2.csv', otherNames: 1 })]);
    assert.equal(item.title, 'Details added from lakeside-history-2.csv');
    assert.equal(item.body, 'Last day, reason for leaving, RingCentral number, 1 other name.');
  });
  it('tells edits by hand and name changes apart', () => {
    const [edited, names] = recordChangeItems([change('EXISTING_UPDATED', { fields: ['companyEmail'] }), change('NAMES_CHANGED', { fields: ['legalName', 'otherNames'] })]);
    assert.equal(edited.title, 'Recorded details changed');
    assert.equal(edited.body, 'Company email.');
    assert.equal(names.title, 'Names changed');
    assert.equal(names.body, 'Legal name, other names.');
  });
});
