import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { afterOpening, afterSending, aRole, EMAIL_WRONG, newCode, shownCode, wrongFields } from './sign-up-words.ts';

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

const refused = (status: number | undefined, code?: string, message = 'words', kind = 'request') => ({ status, message, kind, ...(code && { reason: { code } }) });
test('a link that can’t be opened gets the page that says why', () => {
  assert.equal(afterOpening(refused(410, 'LINK_ENDED')), 'ended');
  assert.equal(afterOpening(refused(429, 'TOO_MANY')), 'tooMany');
  // An older API has no such route; a stopped one gives nothing at all.
  for (const failure of [refused(404), refused(503, undefined, '', 'unavailable'), refused(undefined, undefined, '', 'network'), null]) assert.equal(afterOpening(failure), 'notReady');
});
test('a send that may have arrived is never called not sent', () => {
  for (const failure of [null, refused(undefined, undefined, '', 'network'), refused(503, undefined, '', 'unavailable'), refused(500), refused(502)]) assert.deepEqual(afterSending(failure, false), { lost: true });
  // Refused before it was read, by the limits, an older API or the browser being offline: it certainly wasn't.
  assert.deepEqual(afterSending(refused(429, 'TOO_MANY', 'Too many tries.'), false), { trouble: { title: 'It wasn’t sent', text: 'Too many tries. What you typed is still here.' } });
  for (const failure of [refused(404), refused(undefined)]) assert.match(JSON.stringify(afterSending(failure, false)), /It wasn’t sent.*What you typed is still here/);
});
test('an answer about the link settles a send, the first or a second', () => {
  for (const again of [false, true]) {
    assert.deepEqual(afterSending(refused(410, 'LINK_ENDED'), again), { answer: 'ended' });
    assert.deepEqual(afterSending(refused(409, 'LINK_USED'), again), { answer: 'used' });
  }
});
test('details the API refuses bring them back to the form, also from "We don’t know if it was sent"', () => {
  for (const again of [false, true]) {
    assert.deepEqual(afterSending(refused(400, undefined, 'email must be an email'), again), { form: { email: EMAIL_WRONG } });
    assert.deepEqual(afterSending(refused(400, undefined, 'firstName is too long'), again), { form: {} });
  }
  assert.match(JSON.stringify(afterSending(refused(503), true)), /That didn’t work.*can’t be reached/);
});
