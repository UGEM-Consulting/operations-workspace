import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allOff, offWords } from './ringcentral-words.ts';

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
