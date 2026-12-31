import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accountWords, eventWords, notInHistory } from './history-words.ts';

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
  assert.equal(accountWords('SIGN_UP_LINK_SHARED', { role: 'A' }, by), 'No account yet');
  assert.deepEqual(words('SIGN_UP_LINK_CANCELLED', { role: 'A' }), { what: 'Sign-up link cancelled', detail: '<A>' });
  assert.equal(accountWords('GOOGLE_LINKED', {}, 'Lee Park'), 'Lee Park');
  assert.equal(accountWords('MFA_LOCKED_OUT', undefined, null), '—');
});
test('every kind of event the API records has words', () => {
  const source = readFileSync(new URL('../../../../api/src/modules/auth/mfa.entity.ts', import.meta.url), 'utf8').match(/export enum SecurityEventType \{([\s\S]*?)\n\}/)![1];
  const kinds = [...source.matchAll(/^ .*$/gm)].filter(([line]) => !line.trim().startsWith('//')).flatMap(([line]) => [...line.matchAll(/(\w+) = '(\w+)'/g)].map(match => match[2]));
  assert.ok(kinds.length > 40);
  for (const kind of kinds) assert.notEqual(words(kind).what, 'Recorded', kind);
});
test('a row says what changed (section 94)', () => {
  assert.deepEqual(words('USER_EMERGENCY_CHANGED', { emergency: true }), { what: 'Made the emergency account', detail: null });
  assert.equal(words('USER_EMERGENCY_CHANGED', { emergency: false }).what, 'No longer the emergency account');
  assert.equal(words('USER_EMERGENCY_CHANGED', {}).what, 'Emergency account changed');
  assert.equal(words('MFA_POLICY_CHANGED', { from: 'ADMINS', to: 'ALL_STAFF' }).detail, 'From administrators to all staff');
  assert.deepEqual([true, false].map(on => words('USER_RECOVERIES_CHANGED', { on }).what), ['Can also run load recoveries: turned on', 'Can also run load recoveries: turned off']);
  assert.equal(words('USER_VIEW_ACCESS_CHANGED', { added: ['SAFETY'], removed: ['DISPATCH'], files: [], withFiles: ['SAFETY'] }).detail, 'Safety added with files, Dispatch removed');
  assert.equal(words('USER_VIEW_ACCESS_CHANGED', { added: ['DISPATCH', 'COMPANY_DOCS'], removed: [], files: [], withFiles: ['COMPANY_DOCS'] }).detail, 'Dispatch added, Company documents added');
  assert.equal(words('USER_VIEW_ACCESS_CHANGED', { added: ['LOAD_RECOVERY'], removed: [], files: [], withFiles: ['LOAD_RECOVERY'] }).detail, 'Load recovery added');
  assert.equal(words('USER_VIEW_ACCESS_CHANGED', { added: [], removed: [], files: ['SAFETY', 'DISPATCH'], withFiles: ['SAFETY'] }).detail, 'Files allowed for Safety, files no longer allowed for Dispatch');
  assert.deepEqual(words('GOOGLE_SIGN_IN_REFUSED', { reason: 'NOT_LINKED' }), { what: 'Google sign-in refused', detail: 'Google isn’t linked to this account' });
  assert.deepEqual(words('GOOGLE_SIGN_IN_REFUSED', { reason: 'LINK_EMAIL_DIFFERS' }), { what: 'Linking Google refused', detail: 'They chose a Google account with a different email' });
  assert.deepEqual([words('GOOGLE_UNLINKED', { reason: 'email-changed' }).detail, words('GOOGLE_UNLINKED', { reason: 'google-email-changed' }).detail, words('GOOGLE_UNLINKED', {}).detail], ['Their workspace email changed', 'Their Google email changed', null]);
  assert.equal(words('GOOGLE_CONNECTION_REMOVED', { links: 3 }).detail, '3 people’s Google links removed');
  assert.equal(accountWords('RC_CONNECTION_ADDED', { mc: 'Bluebird Freight' }, 'Sam Reed'), 'Bluebird Freight');
});
test('a settings row names only what changed, not the state kept beside it', () => {
  assert.equal(words('GOOGLE_SETTINGS_CHANGED', { fields: ['signInOn'], checksOn: true, signInOn: false }).detail, 'Sign in with Google turned off');
  assert.equal(words('GOOGLE_CONNECTION_CHANGED', { fields: ['checksOn', 'dispatchGroup', 'actionsOn'], checksOn: false, actionsOn: false }).detail, 'Read-only checks turned off, one-click actions turned off, Dispatch group’s address changed');
  assert.equal(words('GOOGLE_SETTINGS_CHANGED', { fields: ['licensesConfirmed', 'forwardingOffConfirmed'], checksOn: true, licensesConfirmed: true, forwardingOffConfirmed: false }).detail, 'Confirmed that licenses are automatic, no longer confirmed that forwarding is off');
  assert.equal(words('RC_CONNECTION_CHANGED', { fields: ['checksOn'], checksOn: true }).detail, 'Read-only checks turned on');
  // Before Dec 24, 2026 only "changed" was kept.
  assert.equal(words('RC_CONNECTION_CHANGED', { fields: ['checksOn'] }).detail, null);
});
test('a Dispatch group row uses the checklists’ words', () => {
  const group = (details: object) => words('GOOGLE_GROUP_CHANGED', { action: 'GROUP_ADD', ...details }).detail;
  assert.equal(group({ result: 'DONE', already: false }), 'Added to the Dispatch group in Google');
  assert.equal(group({ result: 'DONE', already: true }), 'Already in the Dispatch group in Google');
  assert.equal(group({ result: 'FAILED' }), 'Adding to the Dispatch group in Google didn’t work, nothing changed');
  assert.match(group({ result: 'UNKNOWN', domain: 'mc.example.test' })!, /mc\.example\.test.*not confirmed/);
  assert.equal(words('GOOGLE_GROUP_CHANGED', {}).detail, null);
});
test('what a history leaves out follows every role someone had, or the role now from an older API', () => {
  const says = (role: string, workedAs?: string | null) => { const words = notInHistory({ role, workedAs }); return words.includes('Claude settings') ? 'administrator' : words.includes('Google actions') ? 'IT' : words; };
  assert.deepEqual([says('VIEWER', 'SYSTEM_ADMIN'), says('IT_SPECIALIST', 'SYSTEM_ADMIN'), says('VIEWER', 'IT_SPECIALIST'), says('VIEWER', null)], ['administrator', 'administrator', 'IT', '']);
  assert.deepEqual([says('SYSTEM_ADMIN'), says('IT_SPECIALIST'), says('VIEWER')], ['administrator', 'IT', '']);
});
