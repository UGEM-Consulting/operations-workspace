import assert from 'node:assert/strict';
import test from 'node:test';
import { accountWords, eventWords } from './history-words.ts';

const words = (type: string, details?: Record<string, unknown>) => eventWords(type, details, role => `<${role}>`);
test('says what was done, and only that', () => {
  assert.deepEqual(words('ACCOUNT_SECURED', { devices: 2, google: true, telegram: true, twoStep: false, signature: false }), { what: 'Account secured', detail: 'New password, signed out everywhere, 2 trusted devices forgotten, Google unlinked, Telegram disconnected' });
  assert.equal(words('SIGNED_OUT_EVERYWHERE', { devices: 1 }).detail, '1 trusted device forgotten');
  assert.equal(words('SIGNED_OUT_EVERYWHERE', { devices: 0 }).detail, null);
  assert.equal(words('MFA_RESET_BY_ADMIN', { password: true, devices: 0, twoStep: true, signature: true }).detail, 'New password, signed out everywhere, saved signature deleted');
  assert.equal(words('USER_ROLE_CHANGED', { from: 'A', to: 'B' }).detail, 'From <A> to <B>');
  assert.equal(words('USER_CREATED', { role: 'A' }).detail, '<A>');
  assert.equal(words('USER_STATUS_CHANGED', { status: 'INACTIVE' }).what, 'Account turned off');
  assert.equal(words('USER_STATUS_CHANGED', { status: 'ACTIVE' }).what, 'Account turned on');
});
test('Unlock says which lock it ended', () => {
  assert.equal(words('MFA_UNLOCKED', { codes: true, passwords: false }).detail, 'After wrong codes');
  assert.deepEqual(words('MFA_UNLOCKED', { codes: false, passwords: true }), { what: 'Wrong passwords cleared by an administrator', detail: null });
  assert.equal(words('MFA_UNLOCKED', { codes: true, passwords: true }).detail, 'After wrong codes and wrong passwords');
  assert.equal(words('MANY_WRONG_PASSWORDS', {}).what, 'Many wrong passwords');
});
test('a row from before the details were kept claims nothing', () => {
  assert.deepEqual(words('MFA_RESET_BY_ADMIN', {}), { what: 'Two-step verification reset', detail: null });
  assert.match(words('MFA_RESET_BY_ADMIN', { reason: 'administrator-role', method: 'EMAIL' }).detail!, /authenticator app/);
  assert.deepEqual(words('USER_ROLE_CHANGED', { fields: ['role'] }), { what: 'Role changed', detail: null });
  assert.equal(words('USER_ROLE_CHANGED', { fields: ['role', 'memberId'], from: 'A', to: 'B' }).what, 'Role changed');
  assert.equal(words('USER_ROLE_CHANGED', { fields: ['memberId'] }).what, 'Team lead’s dispatcher record changed');
  assert.deepEqual(words('USER_STATUS_CHANGED', { fields: ['status'] }), { what: 'Turned on or off', detail: null });
  assert.deepEqual(words('USER_CREATED'), { what: 'Account created', detail: null });
  assert.deepEqual(words('MFA_UNLOCKED', {}), { what: 'Unlocked by an administrator', detail: null });
  assert.deepEqual(words('SOMETHING_NEW', { password: 'x' }), { what: 'Recorded', detail: null });
});
test('a setting is never shown as something that happened to the administrator', () => {
  const by = 'Sam Reed';
  assert.equal(accountWords('MFA_POLICY_CHANGED', {}, by), 'Whole workspace');
  for (const type of ['GOOGLE_SETTINGS_CHANGED', 'RC_SETTINGS_CHANGED']) assert.equal(accountWords(type, {}, by), 'Main company');
  assert.equal(accountWords('GOOGLE_CONNECTION_CHANGED', { domain: 'mc.example.test' }, by), 'mc.example.test');
  for (const type of ['RC_CONNECTION_ADDED', 'RC_CONNECTION_CHANGED', 'RC_CONNECTION_REMOVED', 'RC_CREDENTIALS_REPLACED']) assert.equal(accountWords(type, { mcId: 'x' }, by), 'One MC');
  assert.equal(accountWords('GOOGLE_GROUP_CHANGED', { someoneElse: true, domain: 'mc.example.test' }, by), 'Nobody here');
  assert.equal(accountWords('GOOGLE_GROUP_CHANGED', { someoneElse: false }, 'Lee Park'), 'Lee Park');
  assert.equal(accountWords('GOOGLE_LINKED', {}, 'Lee Park'), 'Lee Park');
  assert.equal(accountWords('MFA_LOCKED_OUT', undefined, null), '—');
});
