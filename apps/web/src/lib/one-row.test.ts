import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { forOnePerson } from './one-row.ts';

const api = (path: string) => readFileSync(join(process.cwd(), '../api/src/modules', path), 'utf8');

test('a file row’s words become one person’s', () => {
  assert.equal(forOnePerson(['Already in the workspace with this phone (Wade Sample). This row is left out.']), 'Already in the workspace with this phone (Wade Sample). Nobody was added.');
  assert.equal(forOnePerson(['Same name and MC as someone in the workspace. Left out unless you say they’re different people.']), 'Same name and MC as someone in the workspace. They’re added only if you say they’re different people.');
  assert.equal(forOnePerson(['Unknown MC.', 'Something new.']), 'Unknown MC. Something new.');
  assert.equal(forOnePerson(undefined), '');
});

test('the API still says the sentences this looks for', () => {
  const dispatch = api('dispatch/existing.service.ts');
  for (const words of ['This row is left out.', 'Left out unless you say they’re different people.', 'Choose if they came back.']) assert.ok(dispatch.includes(words), words);
  assert.ok(api('safety/existing-drivers.ts').includes('This row is left out.'));
});
