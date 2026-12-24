import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { credentialProblem, emailsOf, jwtEnding, jwtOver, lastTestStep, mcStepWords, pausesChecks, readFailing, refusedFix, refusedTitle, secretField, wrongAccount } from './connection-words.ts';
import { guideStepFor, guideSteps } from './connect-guide-steps.ts';

const connection = { mc: { id: 'x', name: 'Ridgeline Freight', mcNumber: '700505', accountsOnly: false }, onlyTestUsers: 0 };
describe('An MC’s RingCentral connection in words (section 89)', () => {
  it('names whose account the credentials are for, and the guide’s step', () => {
    assert.deepEqual(mcStepWords({ key: 'ACCOUNT', ok: false, code: 'OTHER_MC', mcName: 'Cedar Line Carriers' }, connection), { title: 'Another account', line: 'These credentials are for Cedar Line Carriers’ account. Make the app in Ridgeline Freight’s own account, then replace the credentials with the new app’s.', step: 'step 1' });
    // A test kept from before the main company's account was removed names it in its code: the words don't.
    for (const code of [undefined, 'MAIN_NOT_SET_UP']) assert.equal(mcStepWords({ key: 'ACCOUNT', ok: true, code }, connection).line, 'Not another MC’s account.');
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
    assert.match(refusedTitle(of('KEY_UNREADABLE')), /can’t be opened/); assert.match(refusedFix(of('KEY_UNREADABLE')), /If other MCs say the same, put the old key back .* If it’s only this one, replace/);
    // A failing read shows only while the checks run.
    const failing = (over: object) => readFailing({ state: 'CONNECTED', checksOn: true, lastFailureCode: 'RC_403', ...over });
    assert.deepEqual([failing({}), failing({ checksOn: false }), failing({ state: 'NOT_TESTED' }), failing({ lastFailureCode: null })], [true, false, false, false]);
    assert.deepEqual(['RC_TOKEN_400', 'RC_TOKEN_401', 'KEY_UNREADABLE', 'RC_403', null].map(pausesChecks), [true, true, true, false, false]);
  });
  it('asks for the same things wherever a refusal is shown: the page’s advice and the secret’s field', () => {
    const stored = 'ridgeline-client', field = (refusedCode: string | null, clientId = stored) => secretField({ refusedCode, clientId: stored }, clientId), fix = (refusedCode: string) => refusedFix({ refusedCode, mc: connection.mc });
    for (const [code, advice, optional, hint] of [['RC_TOKEN_400', /new JWT \(step 5/, true, /^Leave empty to keep the stored one\.$/], ['RC_TOKEN_401', /step 4 of the guide\) and make a new JWT \(step 5\)/, true, /^Copy it again .*Empty keeps the stored one\.$/], ['KEY_UNREADABLE', /the Client ID, the secret and the JWT/, false, /^From the app’s Credentials tab/]] as const) {
      assert.match(fix(code), advice); assert.equal(field(code).optional, optional, code); assert.match(field(code).hint, hint);
    }
    // Another app's Client ID never works with the stored secret, whatever refused the old one.
    for (const code of [null, 'RC_TOKEN_400', 'RC_TOKEN_401', 'KEY_UNREADABLE']) assert.deepEqual(field(code, 'another-client-12'), { optional: false, hint: 'That app’s own secret, from its Credentials tab (step 4).' });
    assert.equal(field(null, ` ${stored} `).optional, true);
    assert.deepEqual(['OTHER_MC', 'TIMEOUT', undefined].map(wrongAccount), [true, false, false]);
  });
  it('warns about the JWT from 14 days before its date, by one rule, and leaves a refusal to its own words', () => {
    const now = Date.parse('2026-12-23T12:00:00Z'), of = (jwtExpiresAt: string | null, state: 'CONNECTED' | 'NOT_TESTED' | 'REFUSED' = 'CONNECTED') => jwtEnding({ jwtExpiresAt, state }, now);
    assert.deepEqual([of('2027-01-06T12:00:00Z'), of('2027-01-06T11:59:00Z'), of('2026-12-23T12:00:00Z'), of(null)], [null, 'SOON', 'OVER', null]);
    assert.deepEqual([of('2026-12-24T00:00:00Z', 'NOT_TESTED'), of('2026-12-01T00:00:00Z', 'REFUSED')], ['SOON', null]);
  });
  it('replacing: an empty secret keeps the stored one, only for the same app', () => {
    const form = { clientId: 'lakeside-client-1', secret: '', jwt: 'a.b.c', emails: '', code: '123456' };
    assert.equal(credentialProblem(form, false, 'lakeside-client-1'), null);
    assert.deepEqual(credentialProblem({ ...form, clientId: 'lakeside-client-2' }, false, 'lakeside-client-1'), { field: 'CLIENT_SECRET', text: 'A new Client ID has its own secret. Enter it too.' });
    assert.equal(credentialProblem({ ...form, secret: 'short' }, false, 'lakeside-client-1')?.field, 'CLIENT_SECRET');
    // Without a stored secret that opens, as when adding: it is needed.
    assert.equal(credentialProblem(form, false)?.field, 'CLIENT_SECRET');
  });
  it('sends to a guide step that exists, and to none when RingCentral just didn’t answer', () => {
    assert.equal(guideSteps('Ridgeline').length, 6); assert.equal(guideSteps('Ridgeline').at(-1)!.where, 'here');
    assert.match(guideSteps('Cedar Line Carriers')[0].title, /Carriers’ own/); assert.match(guideSteps()[0].title, /the MC’s own/);
    for (const code of ['TIMEOUT', 'NETWORK', 'RC_429', 'RC_TOKEN_5XX', 'KEY_UNREADABLE']) assert.equal(guideStepFor('SIGN_IN', code), null, code);
    assert.equal(guideStepFor('SIGN_IN', 'RC_TOKEN_400'), 'steps 4 and 5'); assert.equal(guideStepFor('READ_USERS', 'RC_403'), 'steps 2 to 4');
    for (const key of ['ACCOUNT', 'READ_USERS']) assert.deepEqual([guideStepFor(key, 'RC_401'), guideStepFor(key, 'RC_403')], ['step 5', 'steps 2 to 4']);
    // The test user is only for staging.
    assert.ok(!JSON.stringify(guideSteps('Ridgeline')).includes('On staging')); assert.ok(JSON.stringify(guideSteps('Ridgeline', true)).includes('On staging'));
  });
  it('names the role’s four permissions, the free user type and who makes what, as they worked on a real account', () => {
    const [, role, user, app, jwt, here] = guideSteps('Ridgeline').map(step => [step.line, ...step.clicks].join('\n'));
    // These four and no other: the role is the real limit.
    const ticks = guideSteps('Ridgeline')[1].clicks.find(click => click.startsWith('Keep these four ticked'))!;
    assert.deepEqual([...ticks.matchAll(/\*\*([^*]+)\*\*/g)].map(match => match[1]), ['Features › Developer Portal Access', 'Apps Access › Third Party Apps', 'User Settings › User Info', 'User Settings › Phones & Numbers']);
    assert.match(role, /Leave \*\*User Management › Users\*\* unticked/); assert.match(role, /never \*\*Standard\*\*/);
    assert.match(user, /Video Pro User/); assert.match(app, /sign in as yourself/); assert.match(app, /\*\*Credentials\*\* tab/); assert.match(jwt, /as UGEM Workspace.*\n.*Create JWT/); assert.match(jwt, /\*\*Add app\*\*/);
    assert.match(here, /turn on \*\*Read-only checks\*\*/);
  });
  it('a refused read never sends someone to give the role more rights, and a role warning also points at who made the JWT', () => {
    assert.match(mcStepWords({ key: 'READ_NUMBERS', ok: false, code: 'RC_403' }, connection).line, /don’t give the role more rights: tell the workspace’s developer/);
    const role = mcStepWords({ key: 'ROLE', ok: false, code: 'MORE_THAN_READ', warning: true }, connection);
    assert.equal(role.step, 'steps 2 and 5'); assert.match(role.line, /make a new one and replace the credentials/);
  });
  it('explains each marked line of the test in step 6, by the same title and step', () => {
    const notes = guideSteps('Ridgeline')[5].clicks;
    for (const [key, code] of [['SIGN_IN', 'RC_TOKEN_400'], ['ACCOUNT', 'OTHER_MC'], ['READ_USERS', 'RC_403'], ['READ_NUMBERS', 'RC_403'], ['ROLE', 'MORE_THAN_READ']] as const) {
      const { title, step } = mcStepWords({ key, ok: false, code, warning: key === 'ROLE' }, connection), note = notes.find(click => click.includes(`**${title}**`));
      assert.ok(note, title);
      // The role's two causes each name their own step.
      for (const part of key === 'ROLE' ? ['(step 2)', '(step 5)'] : [`(${step})`]) assert.ok(note.includes(part), title);
    }
  });
  it('keeps on the page what the last test found, and says when a JWT is over', () => {
    const test = (steps: { key: string; ok: boolean; code?: string; warning?: boolean }[], state: 'NOT_TESTED' | 'CONNECTED' | 'REFUSED' = 'CONNECTED') => lastTestStep({ state, lastTest: { at: '2026-12-23T12:00:00Z', passed: false, steps } });
    assert.deepEqual(test([{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: false, code: 'OTHER_MC' }], 'NOT_TESTED'), { step: { key: 'ACCOUNT', ok: false, code: 'OTHER_MC' }, failed: true });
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
