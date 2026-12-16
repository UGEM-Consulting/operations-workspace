import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { settingsStatus, type SettingsInputs } from './status.ts';
import type { GoogleConnectionState } from '../google/types.ts';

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

  it('keeps a page whose settings couldn’t be read, marked, instead of hiding it', () => {
    const { areas } = settingsStatus({ mfaRequiredFor: 'ADMINS', failedPages: ['help', 'help'] }, NOW);
    assert.deepEqual(areas.help?.states, [{ label: 'Couldn’t load', tone: 'danger' }]);
  });

  it('leaves out a page whose settings an older API doesn’t send', () => {
    const { areas } = settingsStatus({ mfaRequiredFor: 'ADMINS' }, NOW);
    assert.deepEqual(Object.keys(areas), ['signin']);
  });
});
