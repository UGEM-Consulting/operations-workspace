import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allOff, handedWords, numberPlaces, offPhrase, offWords, otherNumberTitle, ringCentralStep, unlistedNumbers, usedByLabel, handedOverToo } from './ringcentral-words.ts';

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
  const closed = { kept: false }, kept = { kept: true }, out = 'disable their user and turn off SMS and call recording. Don’t delete it: the number stays with the disabled user.';
  assert.equal(ringCentralStep({ ...base, main, others: [closed] }), `${description} Do the same for each number below.`);
  assert.equal(ringCentralStep({ ...base, main, others: [closed, kept] }), `${description} Do the same for each number below, except one marked Keep open.`);
  assert.equal(ringCentralStep({ ...base, main, others: [kept] }), `${description} Keep the number below open.`);
  assert.equal(ringCentralStep({ ...base, main: { ...main, kept: true }, others: [closed] }), `Keep (202) 555-0124 for Jordan Lee: remove Casey Hart’s user and give the number to Jordan Lee’s. For each number below, ${out}`);
  assert.equal(ringCentralStep({ ...base, main: null, others: [kept, kept] }), 'Keep the numbers below open.');
  assert.equal(ringCentralStep({ ...base, main: null, others: [closed, kept] }), `For each number below, except one marked Keep open, ${out}`);
  assert.equal(ringCentralStep({ ...base, main: null, borrowed: { owner: 'Sam Reed', value: '+12025550130' }, handOver: null, others: [closed] }), `Casey Hart used Sam Reed’s number (202) 555-0130. Remove their access to it; don’t release the number. For each number below, ${out}`);
  assert.equal(ringCentralStep({ ...base, main: null, others: [] }), description);
});

test('an older API sends no rows, so the step still names the companies', () => {
  assert.equal(unlistedNumbers([]), '');
  assert.equal(unlistedNumbers([{ company: 'Harbor Line', kept: false }, { company: 'Ridgeline Freight', kept: true }]), ' Disable their user and turn off SMS and call recording at Harbor Line too. Keep the number at Ridgeline Freight open.');
});

test('names a number at another company by the company, and never by the number in the history', () => {
  assert.equal(otherNumberTitle({ company: 'Harbor Line', ringCentralOff: 'USER,SMS' }), 'Number at Harbor Line: user and SMS off');
  assert.equal(otherNumberTitle({ company: 'Harbor Line', ringCentralOff: 'USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING' }), 'Number at Harbor Line: user, SMS and call recording off');
  assert.equal(otherNumberTitle({ company: 'Harbor Line', ringCentralOff: 'SMS,INBOUND_RECORDING' }), 'Number at Harbor Line: SMS and inbound call recording off');
  assert.equal(otherNumberTitle({ company: 'Harbor Line', ringCentralOff: '' }), 'Number at Harbor Line: still to record');
  assert.equal(otherNumberTitle({ company: 'Harbor Line', ringCentralOff: '', reset: 'true' }), 'Number at Harbor Line: to record again, because the number or who uses it changed');
  assert.equal(offPhrase('USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING', true), 'User, SMS and call recording off');
  // Two at one company are told apart by the number itself, on the page only.
  const all = [{ company: 'Harbor Line', number: '+12025550119' }, { company: 'Harbor Line', number: '+12025550120' }, { company: 'Ridgeline Freight', number: '+12025550121' }];
  assert.deepEqual(numberPlaces(all.slice(1), all), ['Harbor Line ((202) 555-0120)', 'Ridgeline Freight']);
});
test('a handed-over number the step doesn’t list yet is named on it, and one it lists isn’t', () => {
  const uses = [{ kind: 'RINGCENTRAL', value: '+12025550185', handedOver: true }, { kind: 'EMAIL', value: 'Desk@example.test', handedOver: true }, { kind: 'RINGCENTRAL', value: '+12025550186', handedOver: false }];
  assert.match(handedOverToo('RINGCENTRAL', uses, [null]), /\(202\) 555-0185, which was handed over to them/);
  assert.equal(handedOverToo('RINGCENTRAL', uses, ['(202) 555-0185']), '');
  assert.equal(handedOverToo('EMAIL', uses, ['desk@example.test']), '');
  assert.match(handedOverToo('EMAIL', uses, []), /Also close Desk@example\.test/);
  assert.equal(handedOverToo('EMAIL', undefined, []), '');
});
