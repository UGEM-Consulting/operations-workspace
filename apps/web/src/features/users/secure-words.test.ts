import assert from 'node:assert/strict';
import test from 'node:test';
import { changedThisWeek, doneLine, keepOf, mayGetBackIn } from './secure-words.ts';

test('the Done line names only what was done', () => {
  assert.equal(doneLine({ devices: 2, google: true, telegram: true, twoStep: false, signature: true }), 'Done: signed out everywhere, 2 trusted devices forgotten, Google unlinked, Telegram disconnected, saved signature deleted.');
  assert.equal(doneLine({ devices: 1, google: false, telegram: false, twoStep: true, signature: false }), 'Done: signed out everywhere, 1 trusted device forgotten, two-step verification reset.');
  assert.equal(doneLine({ devices: 0, google: false, telegram: false, twoStep: false, signature: false }), 'Done: signed out everywhere.');
});
test('Reset two-step starts ticked only after a change this week', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  assert.equal(changedThisWeek('2026-12-17T12:00:00Z', now), true);
  assert.equal(changedThisWeek('2026-12-15T12:00:00Z', now), false);
  assert.equal(changedThisWeek(null, now), false);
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
