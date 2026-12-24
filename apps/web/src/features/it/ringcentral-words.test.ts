import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allOff, handedWords, offWords, ringCentralStep, usedByLabel } from './ringcentral-words.ts';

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

test('names what is handed over by where it is, so another company’s email never reads as the main one', () => {
  const profile = { companyEmail: 'casey@example.test', ringCentralNumber: '+12025550124', companyAccounts: [{ company: 'Harbor Line', companyEmail: 'cody@harbor.example.test', ringCentralNumber: '+12025550119' }] };
  assert.deepEqual(handedWords([{ kind: 'EMAIL', value: 'cody@harbor.example.test' }, { kind: 'RINGCENTRAL', value: '202-555-0119' }], profile), ['email at Harbor Line', 'RingCentral number at Harbor Line']);
  assert.deepEqual(handedWords([{ kind: 'EMAIL', value: 'casey@example.test' }, { kind: 'RINGCENTRAL', value: '(202) 555-0124' }], profile), ['company email', 'RingCentral number']);
  assert.deepEqual(handedWords([{ kind: 'RINGCENTRAL', value: '(202) 555-0199' }], profile), []);
});

test('the RingCentral step never says "the same" after a number to keep, and closes nothing that isn’t to be closed', () => {
  const description = 'Disable the user and turn off SMS and call recording.', base = { name: 'Casey Hart', description, borrowed: null, handOver: 'Jordan Lee' }, main = { number: '+12025550124', kept: false };
  const harbor = { company: 'Harbor Line', number: '+12025550119', kept: false }, close = 'At Harbor Line, disable their user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.';
  const keep = 'Keep the number at Harbor Line for Jordan Lee: remove Casey Hart’s user there and give the number to Jordan Lee’s.';
  assert.equal(ringCentralStep({ ...base, main, others: [harbor] }), `${description} Do the same for their user at Harbor Line.`);
  assert.equal(ringCentralStep({ ...base, main, others: [{ ...harbor, kept: true }] }), `${description} ${keep}`);
  assert.equal(ringCentralStep({ ...base, main: { ...main, kept: true }, others: [harbor] }), `Keep (202) 555-0124 for Jordan Lee: remove Casey Hart’s user and give the number to Jordan Lee’s. ${close}`);
  assert.equal(ringCentralStep({ ...base, main: null, others: [{ ...harbor, kept: true }] }), keep);
  assert.equal(ringCentralStep({ ...base, main: null, others: [harbor] }), close);
  assert.equal(ringCentralStep({ ...base, main: null, borrowed: { owner: 'Sam Reed', value: '+12025550130' }, handOver: null, others: [harbor] }), `Casey Hart used Sam Reed’s number (202) 555-0130. Remove their access to it; don’t release the number. ${close}`);
  assert.equal(ringCentralStep({ ...base, main: null, others: [] }), description);
  // Two numbers at one company are told apart.
  assert.match(ringCentralStep({ ...base, main, others: [harbor, { company: 'Harbor Line', number: '+12025550120', kept: true }] }), /same for their user at Harbor Line \(\(202\) 555-0119\)\. Keep the number at Harbor Line \(\(202\) 555-0120\) for Jordan Lee/);
});
