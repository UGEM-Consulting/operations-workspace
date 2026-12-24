import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { settingsStatus, type SettingsInputs } from './status.ts';
import type { GoogleConnectionState } from '../google/types.ts';
import type { RcConnection, RcSettings } from '../ringcentral/types.ts';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const connection = (id: string, name: string, state: GoogleConnectionState, signIn: boolean, replaceBy: string | null = '2027-03-14T00:00:00Z') => ({
  id, domain: `${id}.example.test`, mc: { id, name, mcNumber: null, accountsOnly: false }, state, version: 1, serviceAccount: 'sa', keyId: null, keyAddedAt: '', keyAddedBy: null, replaceBy,
  signInClient: null, parts: { checks: state === 'CONNECTED', actions: state === 'CONNECTED', signIn }, lastTestAt: null, lastTest: null, keyRefusedAt: null, keyRefusedCode: null, createdAt: '', removedAt: null });
const inputs = (over: Partial<SettingsInputs> = {}): SettingsInputs => ({
  mfaRequiredFor: 'ADMINS',
  targets: { setupDays: 2, accountDays: 2, signInDays: 1, seatDays: 2, version: 1, updatedAt: null, updatedBy: null },
  cover: { itPeople: [], itSpecialists: 1, gms: [], emergency: [] },
  help: { settings: { answerHours: 4, privateOn: true, perHour: 5, mentionsOn: true, claudeSorts: true, version: 1, updatedAt: null, keywordsOn: false }, groups: [{ id: 'a', purpose: 'IT', helpOn: true }, { id: 'b', purpose: 'TEAM', helpOn: false }] },
  claude: { on: true, askOnlyClaims: true, monthlyLimit: 300, version: 1, used: 143, fellBack: 0, connected: true, model: null, costPerMessage: null },
  google: null,
  connections: { encryptionReady: true, mainDomain: 'northwind.example.test', main: { connected: true, domain: 'northwind.example.test', serviceAccount: null, parts: { checks: true, actions: true, signIn: true }, lastReadAt: null },
    connections: [connection('cedar', 'Cedar Line', 'NEEDS_KEY', false), connection('blue', 'Bluebird', 'CONNECTED', true), connection('gone', 'Gone', 'REMOVED', true)], mcs: [] },
  ...over,
} as SettingsInputs);

describe('Settings status (section 78)', () => {
  it('describes each page from the settings it reads', () => {
    const { areas } = settingsStatus(inputs(), NOW);
    assert.deepEqual(areas.signin?.states.map(state => state.label), ['Two-step: administrators only', 'Google sign-in: 2 of 3 accounts']);
    assert.deepEqual(areas.it?.states.map(state => state.label), ['Setup in 2 business days', 'No emergency administrator']);
    assert.deepEqual(areas.help?.states.map(state => state.label), ['/it in 1 group', 'Group chats not read']);
    // Only the uses this API sends are counted: claims on, help sorting on, group reading off.
    assert.deepEqual(areas.claude?.states.map(state => state.label), ['Connected', '2 of 3 uses on']);
    assert.deepEqual(areas.google?.states.map(state => state.label), ['2 connected', '1 needs a new key']);
  });

  it('puts what is broken first in Needs you and marks its page', () => {
    const { needs, marks } = settingsStatus(inputs(), NOW);
    assert.deepEqual(needs.map(need => need.key), ['key-cedar', 'emergency']);
    assert.equal(needs[0].href, '/settings/google/cedar?replace=1');
    assert.deepEqual(marks, { google: 'danger', it: 'warning' });
  });

  it('says nothing needs you when all is well', () => {
    const fine = inputs({ cover: { itPeople: [], itSpecialists: 1, gms: [], emergency: [{ id: 'e', name: 'Spare', status: 'ACTIVE', lastLoginAt: null }] },
      connections: { ...inputs().connections!, connections: [connection('blue', 'Bluebird', 'CONNECTED', true)] } });
    const { needs, marks } = settingsStatus(fine, NOW);
    assert.deepEqual(needs, []);
    assert.deepEqual(marks, {});
  });

  it('warns about a key to replace within 14 days and a Claude limit nearly used', () => {
    const soon = inputs({ claude: { ...inputs().claude!, used: 280 },
      connections: { ...inputs().connections!, connections: [connection('blue', 'Bluebird', 'CONNECTED', true, '2026-12-20T00:00:00Z')] } });
    assert.deepEqual(settingsStatus(soon, NOW).needs.map(need => need.key).sort(), ['emergency', 'expiry-blue', 'limit-claims']);
  });

  it('asks for Claude to be connected only while a use is on', () => {
    const off = inputs({ claude: { ...inputs().claude!, connected: false } });
    assert.ok(settingsStatus(off, NOW).needs.some(need => need.key === 'claude-connect'));
    const allOff = inputs({ claude: { ...inputs().claude!, connected: false, on: false }, help: { ...inputs().help!, settings: { ...inputs().help!.settings, claudeSorts: false } } });
    assert.ok(!settingsStatus(allOff, NOW).needs.some(need => need.key === 'claude-connect'));
  });

  describe('MCs’ own RingCentral accounts (section 89)', () => {
    const mc = (id: string, name: string, over: Partial<RcConnection> = {}): RcConnection => ({ id, mc: { id, name, mcNumber: null, accountsOnly: false }, version: 1, state: 'CONNECTED', clientId: 'x', jwtExpiresAt: '2027-06-01T00:00:00Z', credentialsAddedAt: '2026-12-01T00:00:00Z', credentialsAddedBy: null,
      onlyTestUsers: 0, checksOn: false, lastTestAt: null, lastTest: null, testPassedAt: null, refusedAt: null, refusedCode: null, createdAt: '2026-12-01T00:00:00Z', ...over });
    const main = (over: Partial<RcSettings> = {}) => ({ state: 'NOT_CONFIGURED', configured: false, checksOn: false, jwtExpiresAt: null, refusedAt: null, ...over }) as RcSettings;
    const status = (connections: RcConnection[], ringcentral = main()) => settingsStatus(inputs({ ringcentral, rcConnections: { encryptionReady: true, needsTestUsers: false, connections, mcs: [] } }), NOW);
    const labels = (result: ReturnType<typeof status>) => result.areas.ringcentral?.states.map(state => state.label);
    const rcNeeds = (result: ReturnType<typeof status>) => result.needs.filter(need => need.page === 'ringcentral');

    it('counts the accounts that work and those that need new credentials, the main one only while it is set up', () => {
      const connections = [mc('a', 'Bluebird'), mc('b', 'Cedar', { state: 'REFUSED', refusedCode: 'RC_TOKEN_400' }), mc('c', 'Ridgeline', { state: 'NOT_TESTED' })];
      assert.deepEqual(labels(status(connections)), ['1 connected', '1 needs new credentials', 'Checks off']);
      assert.deepEqual(labels(status([mc('a', 'Bluebird', { checksOn: true }), mc('b', 'Cedar', { state: 'REFUSED', checksOn: true }), mc('d', 'Harbor')])), ['2 connected', '1 needs new credentials', 'Checks on for 1']);
      assert.deepEqual(labels(status(connections, main({ state: 'CONNECTED', configured: true, checksOn: true }))), ['2 connected', '1 needs new credentials', 'Checks on for 1']);
      assert.deepEqual(labels(status([])), ['Not connected']); assert.deepEqual(labels(status([], main({ state: 'CONNECTED', configured: true }))), ['Connected', 'Checks off']);
    });
    it('puts each refusal and each JWT near its date under Needs you, by name, with a button that says whose', () => {
      const result = status([mc('a', 'Bluebird', { jwtExpiresAt: '2026-12-26T12:00:00Z' }), mc('b', 'Cedar Line Carriers', { checksOn: true, state: 'REFUSED', refusedCode: 'RC_TOKEN_400', refusedAt: '2026-12-15T12:00:00Z', jwtExpiresAt: '2026-12-15T12:00:00Z' }),
        mc('c', 'Lakeside', { state: 'REFUSED', refusedCode: 'RC_TOKEN_401' }), mc('d', 'Ridgeline', { state: 'NOT_TESTED', jwtExpiresAt: '2026-12-01T12:00:00Z' })]);
      assert.deepEqual(rcNeeds(result).map(need => [need.tone, need.title, need.actionLabel ?? need.action, need.href]), [
        ['danger', 'RingCentral refused Cedar Line Carriers’ JWT', 'Replace credentials for Cedar Line Carriers', '/settings/ringcentral/b?replace=1'],
        ['danger', 'RingCentral refused Lakeside’s client ID or secret', 'Replace credentials for Lakeside', '/settings/ringcentral/c?replace=1'],
        ['danger', 'Ridgeline’s RingCentral JWT expired Dec 1, 2026', 'Open Ridgeline’s connection', '/settings/ringcentral/d'],
        ['warning', 'Bluebird’s RingCentral JWT expires Dec 26, 2026', 'Open Bluebird’s connection', '/settings/ringcentral/a']]);
      // What to do differs: a client ID or secret is checked against the app first.
      assert.match(rcNeeds(result)[0].text, /^Cedar Line Carriers’ numbers are checked by hand until new credentials pass/); assert.equal(rcNeeds(result)[1].text, 'Check them against the app in Lakeside’s developer console, then replace them.');
      assert.equal(result.marks.ringcentral, 'danger');
      // The button's full name starts with the words it shows.
      for (const need of rcNeeds(result)) assert.ok((need.actionLabel ?? need.action).startsWith(need.action));
    });
  });

  it('describes RingCentral’s connection, and puts a refused or expiring JWT under Needs you (section 85)', () => {
    const rc = (over: Partial<RcSettings> = {}): RcSettings => ({ version: 2, checksOn: true, state: 'CONNECTED', configured: true, jwtExpiresAt: '2027-03-22T00:00:00Z', onlyTestUsers: 0,
      lastTestAt: null, lastTest: null, testPassedAt: '2026-12-16T09:00:00Z', refusedAt: null, lastFailureCode: null, lastReadAt: null, lastGoodReadAt: null, updatedAt: null, updatedBy: null, ...over });
    const connected = settingsStatus(inputs({ ringcentral: rc() }), NOW);
    assert.deepEqual(connected.areas.ringcentral?.states.map(state => state.label), ['Connected', 'Checks on']);
    assert.ok(!connected.needs.some(need => need.page === 'ringcentral'));
    assert.deepEqual(settingsStatus(inputs({ ringcentral: rc({ state: 'NOT_CONFIGURED', checksOn: false }) }), NOW).areas.ringcentral?.states.map(state => state.label), ['Not connected']);
    const refused = settingsStatus(inputs({ ringcentral: rc({ state: 'REFUSED', refusedAt: '2026-12-16T12:00:00Z' }) }), NOW);
    assert.deepEqual(refused.areas.ringcentral?.states.map(state => state.label), ['JWT refused', 'Checks paused']);
    const need = refused.needs.find(item => item.key === 'rc-refused');
    assert.equal(need?.title, 'RingCentral refused the JWT');
    assert.equal(need?.tone, 'danger');
    assert.equal(refused.marks.ringcentral, 'danger');
    // A wrong client ID or secret is worded apart from a refused JWT, from the refusal's own code.
    const secret = settingsStatus(inputs({ ringcentral: rc({ state: 'REFUSED', refusedAt: '2026-12-16T12:00:00Z', refusedCode: 'RC_TOKEN_401', lastFailureCode: 'TIMEOUT' }) }), NOW);
    assert.equal(secret.needs.find(item => item.key === 'rc-refused')?.title, 'RingCentral refused the app’s client ID or secret');
    assert.deepEqual(secret.areas.ringcentral?.states.map(state => state.label), ['Client ID refused', 'Checks paused']);
    // 14 days before the JWT expires, Overview reminds; after it, it says so.
    const soon = settingsStatus(inputs({ ringcentral: rc({ jwtExpiresAt: '2026-12-26T00:00:00Z' }) }), NOW).needs.find(item => item.key === 'rc-expiry');
    assert.equal(soon?.tone, 'warning');
    assert.match(soon?.text ?? '', /expires Dec 25, 2026/);
    assert.equal(settingsStatus(inputs({ ringcentral: rc({ jwtExpiresAt: '2026-12-01T00:00:00Z' }) }), NOW).needs.find(item => item.key === 'rc-expiry')?.tone, 'danger');
  });

  it('keeps a page whose settings couldn’t be read, marked, instead of hiding it', () => {
    const { areas } = settingsStatus({ mfaRequiredFor: 'ADMINS', failedPages: ['help', 'help'] }, NOW);
    assert.deepEqual(areas.help?.states, [{ label: 'Couldn’t load', tone: 'danger' }]);
  });

  it('leaves out a page whose settings an older API doesn’t send', () => {
    const { areas } = settingsStatus({ mfaRequiredFor: 'ADMINS' }, NOW);
    assert.deepEqual(Object.keys(areas), ['signin']);
  });
});
