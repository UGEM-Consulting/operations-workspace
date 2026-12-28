import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sharedNumberName } from './shared-number.ts';

const at = (mc: string | null, ringCentralNumber: string | null, status = 'ACTIVE', companyName: string | null = null) => ({ mc, companyName, ringCentralNumber, status });

test('a shared number at another company is named with the number and the company, however it was typed', () => {
  assert.equal(sharedNumberName('+1 202 555 0185', [at('Bluebird', '(202) 555-0185')]), 'the number (202) 555-0185 at Bluebird');
  assert.equal(sharedNumberName('+12025550185', [at('Bluebird', '+12025550186'), at(null, '+12025550185', 'ACTIVE', 'Harbor Line')]), 'the number (202) 555-0185 at Harbor Line');
});
test('the main number says so only when they have an open number elsewhere', () => {
  assert.equal(sharedNumberName('+12025550184', [at('Bluebird', '+12025550185')]), 'the main number');
  assert.equal(sharedNumberName('+12025550184', [at('Bluebird', null)]), 'the number');
  assert.equal(sharedNumberName('+12025550184', [at('Bluebird', '+12025550184', 'CLOSED')]), 'the number');
  assert.equal(sharedNumberName('+12025550184', undefined), 'the number');
});
