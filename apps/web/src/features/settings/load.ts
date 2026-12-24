import 'server-only';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { apiRequest, getIdentity } from '@/lib/auth';
import { claudeSettingsSchema, googleConnectionsSchema, googleSettingsSchema, helpSettingsSchema, itCoverSchema, itTargetsSchema, rcConnectionsSchema, rcSettingsSchema, readResponse, type HelpSettings, type ItCover, type ItTargets } from '@/lib/api-schemas';
import type { ClaudeSettings } from '@/features/insurance/types';
import type { GoogleConnections, GoogleSettings } from '@/features/google/types';
import type { RcConnections, RcSettings } from '@/features/ringcentral/types';
import { settingsStatus, type SettingsInputs } from './status';

/**
 * Section 78: each setting Settings reads, fetched once per request and shared by the layout's list, the Overview and the page
 * itself. 'missing' is an older API (404) or no access (403); 'failed' is anything else (a 500, an answer that doesn't match).
 */
type Read<T> = { state: 'ok'; data: T } | { state: 'missing' } | { state: 'failed' };
const SETTINGS = {
  security: { path: 'settings/security', label: 'security settings', schema: undefined },
  targets: { path: 'settings/it-targets', label: 'IT targets', schema: itTargetsSchema },
  cover: { path: 'settings/it-cover', label: 'Cover when IT is away', schema: itCoverSchema },
  help: { path: 'settings/help', label: 'Help requests', schema: helpSettingsSchema },
  claude: { path: 'claude-settings', label: 'Claude settings', schema: claudeSettingsSchema },
  google: { path: 'google/settings', label: 'Google settings', schema: googleSettingsSchema },
  connections: { path: 'google/connections', label: 'Google connections', schema: googleConnectionsSchema },
  // Section 85: RingCentral (an older API answers 404, and the page is left out of the list).
  ringcentral: { path: 'ringcentral/settings', label: 'RingCentral settings', schema: rcSettingsSchema },
  // Section 89: MCs' own RingCentral accounts (an older API, and the emergency administrator, get 404: the page then shows the main one only).
  rcConnections: { path: 'ringcentral/connections', label: 'RingCentral connections', schema: rcConnectionsSchema },
} as const;
interface Shapes { security: { mfaRequiredFor: string }; targets: ItTargets; cover: ItCover; help: HelpSettings; claude: ClaudeSettings; google: GoogleSettings; connections: GoogleConnections; ringcentral: RcSettings; rcConnections: RcConnections }
type Key = keyof Shapes;

export const readSetting = cache(async <K extends Key>(key: K): Promise<Read<Shapes[K]>> => {
  const { path, label, schema } = SETTINGS[key];
  try {
    const response = await apiRequest(path);
    if (response.status === 404 || response.status === 403) return { state: 'missing' };
    if (!response.ok) return { state: 'failed' };
    return { state: 'ok', data: await readResponse<Shapes[K]>(response, label, schema) };
  } catch { return { state: 'failed' }; }
}) as <K extends Key>(key: K) => Promise<Read<Shapes[K]>>;

/** For a page: its setting, or the page's 404 for an older API, or an error for anything else (the error page, as before). */
export async function requireSetting<K extends Key>(key: K): Promise<Shapes[K]> {
  const read = await readSetting(key);
  if (read.state === 'missing') notFound();
  if (read.state === 'failed') throw new Error(`Unable to load ${SETTINGS[key].label}`);
  return read.data;
}
/** For a page with two optional parts: the setting, or null when this API doesn't have it. */
export async function optionalSetting<K extends Key>(key: K): Promise<Shapes[K] | null> {
  const read = await readSetting(key);
  if (read.state === 'failed') throw new Error(`Unable to load ${SETTINGS[key].label}`);
  return read.state === 'ok' ? read.data : null;
}

const value = <T,>(read: Read<T>) => read.state === 'ok' ? read.data : null;
/** What the list and the Overview describe. A failed read leaves that page without a state here; the page itself says it failed. */
export const loadSettingsInputs = cache(async (): Promise<SettingsInputs> => {
  const [security, targets, cover, help, claude, google, connections, ringcentral, rcConnections] = await Promise.all([readSetting('security'), readSetting('targets'), readSetting('cover'),
    readSetting('help'), readSetting('claude'), readSetting('google'), readSetting('connections'), readSetting('ringcentral'), readSetting('rcConnections')]);
  return { mfaRequiredFor: value(security)?.mfaRequiredFor ?? null, targets: value(targets), cover: value(cover), help: value(help), claude: value(claude), google: value(google), connections: value(connections), ringcentral: value(ringcentral), rcConnections: value(rcConnections),
    failedPages: ([[security, 'signin'], [targets, 'it'], [cover, 'it'], [help, 'help'], [claude, 'claude'], [google, 'google'], [connections, 'google'], [ringcentral, 'ringcentral'], [rcConnections, 'ringcentral']] as const)
      .filter(([read]) => read.state === 'failed').map(([, page]) => page) };
});

export const loadSettingsStatus = cache(async () => {
  const [inputs, identity] = await Promise.all([loadSettingsInputs(), getIdentity()]);
  return settingsStatus({ ...inputs, staffAccounts: identity?.navigation.some(item => item.key === 'users') });
});
