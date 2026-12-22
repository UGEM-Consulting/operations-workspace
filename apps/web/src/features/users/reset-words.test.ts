import assert from 'node:assert/strict';
import test from 'node:test';
import { resetWords } from './reset-words.ts';

test('says a reset asks for two-step again only when it is required for that person', () => {
  const required = resetWords({ required: true, status: 'ACTIVE' }, 'Casey Example');
  assert.match(required.dialog, /set it up again at their next sign-in/); assert.match(required.toast, /sets it up again at their next sign-in/);
  const optional = resetWords({ required: false, status: 'ACTIVE' }, 'Casey Example');
  for (const words of Object.values(optional)) { assert.match(words, /without a code/); assert.doesNotMatch(words, /next sign-in/); }
  for (const words of Object.values(resetWords({ required: false, status: 'INACTIVE' }, 'Casey Example'))) { assert.match(words, /can’t sign in/); assert.doesNotMatch(words, /without a code|next sign-in/); }
});
