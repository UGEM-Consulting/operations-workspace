import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allOff, offWords, usedByLabel } from './ringcentral-words.ts';

test('the history says which parts were turned off, in the order they are listed', () => {
  assert.equal(offWords('USER,SMS'), 'User and SMS off');
  assert.equal(offWords('USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING'), 'User, SMS, inbound and outbound call recording off');
  assert.equal(offWords('INBOUND_RECORDING'), 'Inbound call recording off');
  assert.equal(offWords('SMS,OUTBOUND_RECORDING'), 'SMS and outbound call recording off');
  assert.equal(offWords(''), null);
  assert.equal(offWords(undefined), null);
});
test('Completed needs all four', () => {
  assert.equal(allOff(['OUTBOUND_RECORDING', 'USER', 'SMS', 'INBOUND_RECORDING']), true);
  assert.equal(allOff(['USER', 'SMS', 'INBOUND_RECORDING']), false);
});

test('names the company when others use a number or email there, not the main one', () => {
  const profile = { companyEmail: 'casey@example.test', ringCentralNumber: '+12025550124', companyAccounts: [{ company: 'Harbor Line', companyEmail: 'Cody@harbor.example.test', ringCentralNumber: '+1 (202) 555-0119' }] };
  assert.equal(usedByLabel({ kind: 'RINGCENTRAL', value: '202-555-0119' }, profile), 'Harbor Line number also used by');
  assert.equal(usedByLabel({ kind: 'RINGCENTRAL', value: '(202) 555-0124' }, profile), 'Number also used by');
  assert.equal(usedByLabel({ kind: 'EMAIL', value: 'cody@harbor.example.test' }, profile), 'Harbor Line email also used by');
  assert.equal(usedByLabel({ kind: 'EMAIL', value: 'casey@example.test' }, profile), 'Email also used by');
});
