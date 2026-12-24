import assert from 'node:assert/strict';
import test from 'node:test';
import { backInWords, doneLine, keepOf, mayGetBackIn, resetDoneLine, resetFor } from './secure-words.ts';

test('the Done line names only what was done', () => {
  assert.equal(doneLine({ devices: 2, google: true, telegram: true, twoStep: false, signature: true }), 'Done: signed out everywhere, 2 trusted devices forgotten, Google unlinked, Telegram disconnected, saved signature deleted.');
  assert.equal(doneLine({ devices: 1, google: false, telegram: false, twoStep: true, signature: false }), 'Done: signed out everywhere, 1 trusted device forgotten, two-step verification reset.');
  assert.equal(doneLine({ devices: 0, google: false, telegram: false, twoStep: false, signature: false }), 'Done: signed out everywhere.');
});
test('the Done line after a reset leaves out what an earlier try had already done', () => {
  assert.equal(resetDoneLine({ devices: 2, twoStep: true, signature: true }), 'Done: new password, signed out everywhere, 2 trusted devices forgotten, two-step verification reset, saved signature deleted.');
  assert.equal(resetDoneLine({ devices: 0, twoStep: false, signature: false }), 'Done: new password, signed out everywhere.');
});
test('says a phone or an email, by how they get codes', () => {
  assert.match(resetFor('TOTP', true), /lost the phone they get codes on, and their recovery codes\.$/);
  assert.match(resetFor('EMAIL', false), /can’t get into the email they get codes on\.$/);
});
test('the sign-out warning gives the reason that applies', () => {
  assert.match(backInWords({ method: null, google: false }).title, /saved their password/);
  assert.doesNotMatch(backInWords({ method: null, google: false }).text, /Google/);
  assert.match(backInWords({ method: null, google: true }).text, /Google/);
  assert.match(backInWords({ method: 'EMAIL', google: false }).title, /signed in to their Google or email/);
});
test('keeps what was shown and not ticked, with its time, and never names what wasn’t there', () => {
  const ways = { google: '2026-12-20T20:12:00.000Z', telegram: null, twoStep: '2026-10-01T09:00:00.000Z' };
  assert.deepEqual(keepOf(ways, { google: true, telegram: true, twoStep: false }), { twoStep: ways.twoStep });
  assert.deepEqual(keepOf(ways, { google: false, telegram: false, twoStep: false }), { google: ways.google, twoStep: ways.twoStep });
});
test('a signed-out computer may get back in unless only an authenticator app and no Google', () => {
  assert.equal(mayGetBackIn({ method: 'TOTP', google: false }), false);
  for (const person of [{ method: 'TOTP', google: true }, { method: 'TOTP', google: null }, { method: 'EMAIL', google: false }, { method: null, google: false }]) assert.equal(mayGetBackIn(person), true);
});
