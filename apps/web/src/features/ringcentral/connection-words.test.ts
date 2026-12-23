import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { credentialProblem, emailsOf, jwtOver, lastTestStep, mcStepWords, refusedFix, refusedTitle, showsMain } from './connection-words.ts';
import { guideStepFor, guideSteps } from './connect-guide-steps.ts';

const connection = { mc: { id: 'x', name: 'Ridgeline Freight', mcNumber: '700505', accountsOnly: false }, onlyTestUsers: 0 };
describe('An MC’s RingCentral connection in words (section 89)', () => {
  it('names whose account the credentials are for, and the guide’s step', () => {
    assert.deepEqual(mcStepWords({ key: 'ACCOUNT', ok: false, code: 'MAIN_ACCOUNT' }, connection), { title: 'Another account', line: 'These credentials are for the main company’s account. Make the app in Ridgeline Freight’s own account, then remove this connection and add it again with the new credentials.', step: 'step 1' });
    assert.deepEqual([mcStepWords({ key: 'ACCOUNT', ok: false, code: 'MAIN_UNKNOWN' }, connection).title, mcStepWords({ key: 'ACCOUNT', ok: false, code: 'MAIN_UNKNOWN' }, connection).step], ['Couldn’t check whose account it is', null]);
    assert.match(mcStepWords({ key: 'ACCOUNT', ok: true, code: 'MAIN_NOT_SET_UP' }, connection).line, /^Not another MC’s account\.$/);
    assert.match(mcStepWords({ key: 'ACCOUNT', ok: false, code: 'OTHER_MC', mcName: 'Cedar Line Carriers' }, connection).line, /^These credentials are for Cedar Line Carriers’ account\./);
    assert.deepEqual(mcStepWords({ key: 'ACCOUNT', ok: false, code: 'TIMEOUT' }, connection), { title: 'Couldn’t check whose account it is', line: 'RingCentral didn’t answer within 10 seconds. Try again in a few minutes.', step: null });
    assert.equal(mcStepWords({ key: 'ACCOUNT', ok: true }, connection).title, 'Ridgeline Freight’s own account');
  });
  it('never shows a code, not even one it doesn’t know', () => {
    for (const key of ['SIGN_IN', 'ACCOUNT', 'READ_USERS', 'READ_NUMBERS', 'FIELDS', 'ROLE', 'NEW_STEP']) for (const code of ['RC_TOKEN_400', 'RC_TOKEN_401', 'RC_403', 'KEY_UNREADABLE', 'SOMETHING_NEW']) {
      const words = mcStepWords({ key, ok: false, code, warning: key === 'ROLE' }, connection);
      assert.doesNotMatch(`${words.title} ${words.line}`, /RC_TOKEN|RC_4|UNREADABLE|SOMETHING_NEW|NEW_STEP/); assert.ok(words.title && words.line);
    }
  });
  it('counts, for everyone and for staging’s test users', () => {
    assert.equal(mcStepWords({ key: 'READ_USERS', ok: true, count: 1 }, connection).line, '1 user (call queues and other kinds are skipped).');
    assert.equal(mcStepWords({ key: 'READ_USERS', ok: true, count: 1 }, { ...connection, onlyTestUsers: 2 }).line, '1 of the 2 test users listed for staging.');
    assert.equal(mcStepWords({ key: 'READ_NUMBERS', ok: true, count: 21, companyCount: 1 }, connection).line, '21 numbers on users · 1 company number.');
  });
  it('tells a refused JWT, refused client credentials and unreadable ones apart', () => {
    const of = (refusedCode: string) => ({ refusedCode, mc: connection.mc });
    assert.equal(refusedTitle(of('RC_TOKEN_400')), 'RingCentral refused Ridgeline Freight’s JWT'); assert.match(refusedFix(of('RC_TOKEN_400')), /step 5/);
    assert.equal(refusedTitle(of('RC_TOKEN_401')), 'RingCentral refused Ridgeline Freight’s client ID or secret'); assert.match(refusedFix(of('RC_TOKEN_401')), /step 4/);
    assert.match(refusedTitle(of('KEY_UNREADABLE')), /can’t be opened/);
  });
  it('sends to a guide step that exists, and to none when RingCentral just didn’t answer', () => {
    assert.equal(guideSteps('Ridgeline').length, 6); assert.equal(guideSteps('Ridgeline').at(-1)!.where, 'here');
    assert.match(guideSteps('Cedar Line Carriers')[0].title, /Carriers’ own/); assert.match(guideSteps()[0].title, /the MC’s own/);
    for (const code of ['TIMEOUT', 'NETWORK', 'RC_429', 'RC_TOKEN_5XX', 'KEY_UNREADABLE']) assert.equal(guideStepFor('SIGN_IN', code), null, code);
    assert.equal(guideStepFor('SIGN_IN', 'RC_TOKEN_400'), 'steps 4 and 5'); assert.equal(guideStepFor('READ_USERS', 'RC_403'), 'steps 2 and 4');
    for (const key of ['ACCOUNT', 'READ_USERS']) assert.deepEqual([guideStepFor(key, 'RC_401'), guideStepFor(key, 'RC_403')], ['step 5', 'steps 2 and 4']);
    // The test user is only for staging.
    assert.ok(!JSON.stringify(guideSteps('Ridgeline')).includes('On staging')); assert.ok(JSON.stringify(guideSteps('Ridgeline', true)).includes('On staging'));
  });
  it('keeps on the page what the last test found, and says when a JWT is over', () => {
    const test = (steps: { key: string; ok: boolean; code?: string; warning?: boolean }[], state: 'NOT_TESTED' | 'CONNECTED' | 'REFUSED' = 'CONNECTED') => lastTestStep({ state, lastTest: { at: '2026-12-23T12:00:00Z', passed: false, steps } });
    assert.deepEqual(test([{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: false, code: 'MAIN_ACCOUNT' }], 'NOT_TESTED'), { step: { key: 'ACCOUNT', ok: false, code: 'MAIN_ACCOUNT' }, failed: true });
    assert.equal(test([{ key: 'ROLE', ok: false, code: 'MORE_THAN_READ', warning: true }])?.failed, false);
    assert.equal(test([{ key: 'SIGN_IN', ok: true }]), null); assert.equal(test([{ key: 'SIGN_IN', ok: false, code: 'RC_TOKEN_400' }], 'REFUSED'), null);
    const now = Date.parse('2027-01-02T00:00:00Z'); assert.deepEqual([jwtOver('2027-01-01T00:00:00Z', now), jwtOver('2027-01-03T00:00:00Z', now), jwtOver(null, now)], [true, false, false]);
  });
  it('checks the form in order before asking the API', () => {
    const form = { clientId: 'ridgeline-client', secret: 'fictional-secret-5678', jwt: 'eyJh.eyJi.c2ln', emails: '', code: '123456' };
    assert.equal(credentialProblem(form, false), null);
    for (const [over, field] of [[{ clientId: 'a b' }, 'CLIENT_ID'], [{ secret: '' }, 'CLIENT_SECRET'], [{ jwt: 'nope' }, 'JWT'], [{ code: '' }, 'CODE']] as const) assert.equal(credentialProblem({ ...form, ...over }, false)?.field, field);
    assert.equal(credentialProblem(form, true)?.field, 'EMAILS'); assert.equal(credentialProblem({ ...form, emails: 'workspace.test@example.test' }, true), null);
    assert.deepEqual(emailsOf(' a@example.test, b@example.test;\nc@example.test '), ['a@example.test', 'b@example.test', 'c@example.test']);
  });
});

it('a main company account shows only with credentials, or while its checks are still on', () => {
  assert.equal(showsMain({ configured: false, checksOn: false }), false);
  assert.equal(showsMain({ configured: true, checksOn: false }), true);
  assert.equal(showsMain({ configured: false, checksOn: true }), true);
});
