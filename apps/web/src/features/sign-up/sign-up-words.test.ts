import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { aRole, newCode, shownCode, wrongFields } from './sign-up-words.ts';

test('a role reads as part of a sentence', () => {
  assert.deepEqual(['Dispatch manager', 'Insurance and claims manager', 'Safety Director', 'Safety lead', 'Recovery manager'].map(aRole),
    ['a dispatch manager', 'an insurance and claims manager', 'a Safety Director', 'a Safety lead', 'a recovery manager']);
});
test('a code has 6 letters and digits that don’t look alike, as the API takes them', () => {
  const source = readFileSync(new URL('../../../../api/src/modules/users/sign-ups.dto.ts', import.meta.url), 'utf8');
  const api = new RegExp(/const CODE = \/(.*)\/;/.exec(source)![1]);
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) { const code = newCode(); assert.match(code, api); for (const letter of code) seen.add(letter); }
  assert.equal(seen.size, 31);
  assert.equal(shownCode('K7M4QX'), 'K7M 4QX');
});
test('bytes that would make some letters more likely are thrown away', () => {
  const runs = [[255, 254, 253, 252, 251, 250, 249, 248, 248, 248, 248, 248], [0, 1, 2, 3, 4, 5, 0, 0, 0, 0, 0, 0]];
  assert.equal(newCode(() => Uint8Array.from(runs.shift()!)), '234567');
});
test('what is missing or wrong is said on its field', () => {
  const fine = { firstName: 'Casey', lastName: 'Nguyen', email: 'casey@example.test', password: 'made-up-words' };
  assert.deepEqual(wrongFields(fine, 'made-up-words'), {});
  assert.deepEqual(wrongFields({ ...fine, firstName: '', email: 'casey' }, 'made-up-words'), { firstName: 'Enter your first name.', email: 'Enter a whole email address, like name@example.com.' });
  assert.deepEqual(wrongFields(fine, 'made-up-word'), { confirm: 'The passwords do not match.' });
  assert.deepEqual(Object.keys(wrongFields({ firstName: '', lastName: '', email: '', password: 'short' }, '')), ['firstName', 'lastName', 'email', 'password']);
});
